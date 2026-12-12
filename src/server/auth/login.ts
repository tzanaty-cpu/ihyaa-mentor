import "server-only";
import { and, eq, gt, isNull } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/server/db/client";
import { authSessions, loginTokens, users, type User } from "@/server/db/schema";
import { env } from "@/server/env";
import { hashToken, randomToken } from "@/server/security/crypto";
import { consumeRateLimit } from "@/server/security/rate-limit";
import { sendMail } from "@/server/mail";
import { logger } from "@/server/logger";
import { LOGIN_TOKEN_TTL_MINUTES, SESSION_TTL_DAYS } from "./constants";

export const emailSchema = z
  .string()
  .trim()
  .toLowerCase()
  .pipe(z.email().max(254));

export type RequestLoginResult = { ok: true } | { ok: false; reason: "invalid_email" | "rate_limited" | "region" };

/**
 * Sends a one-time sign-in link. The response is the same whether or not an
 * account exists, so the form cannot be used to discover who is a student.
 */
export async function requestLoginLink(rawEmail: string, ctx: { ipHash: string; country?: string | null }): Promise<RequestLoginResult> {
  const parsed = emailSchema.safeParse(rawEmail);
  if (!parsed.success) return { ok: false, reason: "invalid_email" };
  const email = parsed.data;
  const e = env();

  const [perEmail, perIp] = await Promise.all([
    consumeRateLimit(`login:email:${hashToken(email)}`, 5, 3600),
    consumeRateLimit(`login:ip:${ctx.ipHash}`, 20, 3600),
  ]);
  if (!perEmail || !perIp) return { ok: false, reason: "rate_limited" };

  if (e.SIGNUP_COUNTRIES.length > 0 && ctx.country && !e.SIGNUP_COUNTRIES.includes(ctx.country.toUpperCase())) {
    const [existing] = await db().select({ id: users.id }).from(users).where(eq(users.email, email)).limit(1);
    if (!existing) return { ok: false, reason: "region" };
  }

  const token = randomToken();
  await db()
    .insert(loginTokens)
    .values({ email, tokenHash: hashToken(token), expiresAt: new Date(Date.now() + LOGIN_TOKEN_TTL_MINUTES * 60_000) });

  const link = `${e.APP_URL}/auth/verify?token=${encodeURIComponent(token)}`;
  await sendMail({
    to: email,
    subject: `رابط الدخول إلى ${e.APP_NAME}`,
    text: `السلام عليكم،\n\nلدخول ${e.APP_NAME} افتح الرابط ده خلال ${LOGIN_TOKEN_TTL_MINUTES} دقيقة:\n${link}\n\nلو مش انت اللي طلبت الرابط، تجاهل الرسالة دي.`,
    html: `<div dir="rtl" style="font-family:sans-serif;line-height:1.8"><p>السلام عليكم،</p><p>لدخول ${escapeHtml(e.APP_NAME)} اضغط الزر خلال ${LOGIN_TOKEN_TTL_MINUTES} دقيقة:</p><p><a href="${escapeHtml(link)}" style="display:inline-block;padding:10px 18px;background:#1f5f5b;color:#fff;border-radius:8px;text-decoration:none">الدخول</a></p><p style="color:#666">لو مش انت اللي طلبت الرابط، تجاهل الرسالة دي.</p></div>`,
  });
  logger.info({ event: "auth.link_sent" }, "login link sent");
  return { ok: true };
}

export type VerifyResult = { ok: true; sessionToken: string; user: User; isNew: boolean } | { ok: false };

/** Consumes a sign-in token (single use) and opens a session. */
export async function verifyLoginToken(token: string): Promise<VerifyResult> {
  if (!token || token.length > 200) return { ok: false };
  const now = new Date();
  const e = env();

  return db().transaction(async (tx) => {
    const [row] = await tx
      .update(loginTokens)
      .set({ usedAt: now })
      .where(and(eq(loginTokens.tokenHash, hashToken(token)), isNull(loginTokens.usedAt), gt(loginTokens.expiresAt, now)))
      .returning({ email: loginTokens.email });
    if (!row) return { ok: false } as const;

    const role = e.ADMIN_EMAILS.includes(row.email) ? "admin" : e.REVIEWER_EMAILS.includes(row.email) ? "reviewer" : undefined;
    const [existing] = await tx.select().from(users).where(eq(users.email, row.email)).limit(1);
    let user: User;
    let isNew = false;
    if (existing) {
      user = existing;
      if (role && existing.role !== role) {
        [user] = (await tx.update(users).set({ role }).where(eq(users.id, existing.id)).returning()) as [User];
      }
    } else {
      [user] = (await tx.insert(users).values({ email: row.email, role: role ?? "user" }).returning()) as [User];
      isNew = true;
    }

    const sessionToken = randomToken();
    await tx.insert(authSessions).values({
      tokenHash: hashToken(sessionToken),
      userId: user.id,
      expiresAt: new Date(now.getTime() + SESSION_TTL_DAYS * 86_400_000),
    });
    return { ok: true, sessionToken, user, isNew } as const;
  });
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}
