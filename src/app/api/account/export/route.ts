import { cookies } from "next/headers";
import { SESSION_COOKIE } from "@/server/auth/constants";
import { userForSessionToken } from "@/server/auth/session";
import { exportAccount } from "@/server/services/account";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/** Downloads everything held about the signed-in person as JSON. */
export async function GET() {
  const user = await userForSessionToken((await cookies()).get(SESSION_COOKIE)?.value);
  if (!user) return Response.json({ error: "unauthorized" }, { status: 401 });
  const data = await exportAccount(user);
  return new Response(JSON.stringify(data, null, 2), {
    headers: {
      "Content-Type": "application/json; charset=utf-8",
      "Content-Disposition": `attachment; filename="my-data-${new Date().toISOString().slice(0, 10)}.json"`,
      "Cache-Control": "no-store",
    },
  });
}
