import "server-only";
import { headers } from "next/headers";
import { createHash } from "node:crypto";

/** Client IP (first hop of x-forwarded-for), hashed: we never store raw IPs. */
export async function clientIpHash(): Promise<string> {
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip") || "unknown";
  return createHash("sha256").update(`ip:${ip}`).digest("hex").slice(0, 32);
}

/** Country from common CDN geo headers, when the host provides one. */
export async function clientCountry(): Promise<string | null> {
  const h = await headers();
  return h.get("x-vercel-ip-country") ?? h.get("cf-ipcountry") ?? null;
}
