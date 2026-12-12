import "server-only";
import { cache } from "react";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, gt } from "drizzle-orm";
import { db } from "@/server/db/client";
import { authSessions, users, type User } from "@/server/db/schema";
import { env } from "@/server/env";
import { hashToken } from "@/server/security/crypto";
import { SESSION_COOKIE, SESSION_TTL_DAYS } from "./constants";

/** Looks up the user for a raw session token. Exported for route handlers and tests. */
export async function userForSessionToken(token: string | undefined): Promise<User | null> {
  if (!token) return null;
  const now = new Date();
  const [row] = await db()
    .select({ user: users, lastSeenAt: authSessions.lastSeenAt })
    .from(authSessions)
    .innerJoin(users, eq(users.id, authSessions.userId))
    .where(and(eq(authSessions.tokenHash, hashToken(token)), gt(authSessions.expiresAt, now)))
    .limit(1);
  if (!row) return null;
  // Sliding expiry, written at most once an hour.
  if (now.getTime() - row.lastSeenAt.getTime() > 3_600_000) {
    await db()
      .update(authSessions)
      .set({ lastSeenAt: now, expiresAt: new Date(now.getTime() + SESSION_TTL_DAYS * 86_400_000) })
      .where(eq(authSessions.tokenHash, hashToken(token)));
    await db().update(users).set({ lastActiveAt: now }).where(eq(users.id, row.user.id));
  }
  return row.user;
}

/** Current user for this request (memoised per render). */
export const currentUser = cache(async (): Promise<User | null> => {
  const store = await cookies();
  return userForSessionToken(store.get(SESSION_COOKIE)?.value);
});

/** For pages that need a signed-in, onboarded person. */
export async function requireUser(opts: { allowNotOnboarded?: boolean } = {}): Promise<User> {
  const user = await currentUser();
  if (!user) redirect("/login");
  if (!opts.allowNotOnboarded && !user.onboardedAt) redirect("/onboarding");
  return user;
}

export async function requireReviewer(): Promise<User> {
  const user = await requireUser();
  if (user.role !== "reviewer" && user.role !== "admin") redirect("/home");
  return user;
}

export async function setSessionCookie(token: string): Promise<void> {
  const store = await cookies();
  store.set(SESSION_COOKIE, token, {
    httpOnly: true,
    secure: env().APP_URL.startsWith("https://"),
    sameSite: "lax",
    path: "/",
    maxAge: SESSION_TTL_DAYS * 86_400,
  });
}

export async function endSession(): Promise<void> {
  const store = await cookies();
  const token = store.get(SESSION_COOKIE)?.value;
  if (token) await db().delete(authSessions).where(eq(authSessions.tokenHash, hashToken(token)));
  store.delete(SESSION_COOKIE);
}
