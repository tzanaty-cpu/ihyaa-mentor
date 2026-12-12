import { describe, expect, it } from "vitest";
import { randomBytes } from "node:crypto";
import { decrypt, encrypt, hashToken, parseKeyring, randomToken } from "@/server/security/crypto";
import { resetEnvCache } from "@/server/env";

describe("field encryption", () => {
  it("round-trips Arabic text", () => {
    const text = "السلام عليكم، حاسس بثقل النهارده";
    expect(decrypt(encrypt(text, "message:u1"), "message:u1")).toBe(text);
  });

  it("produces a different ciphertext each time", () => {
    expect(encrypt("x", "a")).not.toBe(encrypt("x", "a"));
  });

  it("refuses ciphertext bound to another owner", () => {
    const ct = encrypt("secret", "message:alice");
    expect(() => decrypt(ct, "message:bob")).toThrow();
  });

  it("detects tampering", () => {
    const ct = encrypt("secret", "a");
    const parts = ct.split(".");
    const data = Buffer.from(parts[4]!, "base64url");
    data[0] = data[0]! ^ 1;
    parts[4] = data.toString("base64url");
    expect(() => decrypt(parts.join("."), "a")).toThrow();
  });

  it("decrypts with a retired key after rotation", () => {
    const original = process.env.DATA_ENCRYPTION_KEYS!;
    const ct = encrypt("before rotation", "a");
    const newKey = `k3:${randomBytes(32).toString("base64")}`;
    process.env.DATA_ENCRYPTION_KEYS = `${newKey},${original}`;
    resetEnvCache();
    try {
      expect(decrypt(ct, "a")).toBe("before rotation");
      expect(encrypt("after", "a").split(".")[1]).toBe("k3");
    } finally {
      process.env.DATA_ENCRYPTION_KEYS = original;
      resetEnvCache();
    }
  });

  it("validates the keyring", () => {
    expect(() => parseKeyring("nokey")).toThrow();
    expect(() => parseKeyring(`a:${Buffer.alloc(16).toString("base64")}`)).toThrow(/32 bytes/);
    const k = Buffer.alloc(32).toString("base64");
    expect(() => parseKeyring(`a:${k},a:${k}`)).toThrow(/Duplicate/);
    expect(parseKeyring(`b:${k},a:${k}`).activeId).toBe("b");
  });

  it("hashes tokens deterministically and generates long random tokens", () => {
    const t = randomToken();
    expect(t.length).toBeGreaterThanOrEqual(43);
    expect(hashToken(t)).toBe(hashToken(t));
    expect(hashToken(t)).not.toBe(t);
  });
});
