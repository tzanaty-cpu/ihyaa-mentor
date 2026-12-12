/**
 * Prints fresh secrets for a new environment. Store the output in your
 * secret manager (e.g. Vercel project env vars), never in git.
 *   npm run keys:generate
 */
import { randomBytes } from "node:crypto";
import * as webpush from "web-push";

const vapid = webpush.generateVAPIDKeys();
const keyId = `k${new Date().toISOString().slice(0, 10).replace(/-/g, "")}`;
console.warn(
  [
    `DATA_ENCRYPTION_KEYS=${keyId}:${randomBytes(32).toString("base64")}`,
    `VAPID_PUBLIC_KEY=${vapid.publicKey}`,
    `VAPID_PRIVATE_KEY=${vapid.privateKey}`,
    `CRON_SECRET=${randomBytes(24).toString("base64url")}`,
  ].join("\n"),
);
