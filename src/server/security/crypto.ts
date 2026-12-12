import "server-only";
import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";
import { env } from "@/server/env";

/**
 * Field-level encryption for conversation content (AES-256-GCM).
 *
 * Ciphertext format: "v1.<keyId>.<iv>.<tag>.<data>" (base64url parts).
 * The associated data binds a ciphertext to its owner and purpose, so a row
 * copied into another user's record fails to decrypt instead of leaking.
 */
const VERSION = "v1";

type Keyring = { activeId: string; keys: Map<string, Buffer> };

let keyringCache: { raw: string; ring: Keyring } | undefined;

export function parseKeyring(raw: string): Keyring {
  const keys = new Map<string, Buffer>();
  let activeId: string | undefined;
  for (const entry of raw.split(",").map((s) => s.trim()).filter(Boolean)) {
    const idx = entry.indexOf(":");
    if (idx <= 0) throw new Error("DATA_ENCRYPTION_KEYS entries must look like keyId:base64Key");
    const id = entry.slice(0, idx);
    if (!/^[A-Za-z0-9_-]{1,16}$/.test(id)) throw new Error(`Invalid encryption key id "${id}"`);
    const key = Buffer.from(entry.slice(idx + 1), "base64");
    if (key.length !== 32) throw new Error(`Encryption key "${id}" must be 32 bytes (base64-encoded)`);
    if (keys.has(id)) throw new Error(`Duplicate encryption key id "${id}"`);
    keys.set(id, key);
    activeId ??= id;
  }
  if (!activeId) throw new Error("DATA_ENCRYPTION_KEYS is empty");
  return { activeId, keys };
}

function keyring(): Keyring {
  const raw = env().DATA_ENCRYPTION_KEYS;
  if (keyringCache?.raw !== raw) keyringCache = { raw, ring: parseKeyring(raw) };
  return keyringCache.ring;
}

export function encrypt(plaintext: string, aad: string): string {
  const { activeId, keys } = keyring();
  const key = keys.get(activeId)!;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(aad, "utf8"));
  const data = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return [VERSION, activeId, iv.toString("base64url"), tag.toString("base64url"), data.toString("base64url")].join(".");
}

export function decrypt(ciphertext: string, aad: string): string {
  const parts = ciphertext.split(".");
  if (parts.length !== 5 || parts[0] !== VERSION) throw new Error("Unrecognised ciphertext format");
  const [, keyId, ivB64, tagB64, dataB64] = parts as [string, string, string, string, string];
  const key = keyring().keys.get(keyId);
  if (!key) throw new Error(`Unknown encryption key id "${keyId}"`);
  const decipher = createDecipheriv("aes-256-gcm", key, Buffer.from(ivB64, "base64url"));
  decipher.setAAD(Buffer.from(aad, "utf8"));
  decipher.setAuthTag(Buffer.from(tagB64, "base64url"));
  return Buffer.concat([decipher.update(Buffer.from(dataB64, "base64url")), decipher.final()]).toString("utf8");
}

export function encryptJson(value: unknown, aad: string): string {
  return encrypt(JSON.stringify(value), aad);
}

export function decryptJson<T>(ciphertext: string, aad: string): T {
  return JSON.parse(decrypt(ciphertext, aad)) as T;
}

/** Opaque random token for links and cookies (256 bits). */
export function randomToken(): string {
  return randomBytes(32).toString("base64url");
}

/** Tokens are stored only as hashes, so a database leak does not leak live sessions. */
export function hashToken(token: string): string {
  return createHash("sha256").update(token, "utf8").digest("hex");
}

export function safeEqual(a: string, b: string): boolean {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && timingSafeEqual(ab, bb);
}

/** Associated-data helpers, so every call site uses the same binding. */
export const aad = {
  message: (userId: string) => `message:${userId}`,
  card: (userId: string) => `card:${userId}`,
  commitment: (userId: string) => `commitment:${userId}`,
  reminder: (userId: string) => `reminder:${userId}`,
  review: (userId: string) => `review:${userId}`,
  report: (reportId: string) => `report:${reportId}`,
};
