import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import { afterEach, describe, expect, it } from "vitest";
import * as schema from "@/server/db/schema";

let client: PGlite | undefined;
afterEach(async () => {
  await client?.close();
  client = undefined;
});

/** A database set up like Supabase's: API roles that get every new table by default. */
async function supabaseLike() {
  client = new PGlite();
  await client.exec(`
    CREATE ROLE anon NOLOGIN;
    CREATE ROLE authenticated NOLOGIN;
    GRANT USAGE ON SCHEMA public TO anon, authenticated;
    ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO anon, authenticated;
  `);
  await migrate(drizzle(client, { schema }), { migrationsFolder: "./drizzle" });
  return client;
}

async function publicTables(db: PGlite) {
  const { rows } = await db.query<{ tablename: string; rowsecurity: boolean }>(
    "select tablename, rowsecurity from pg_tables where schemaname = 'public' order by tablename",
  );
  return rows;
}

describe("database access", () => {
  it("every table has row level security", async () => {
    const db = await supabaseLike();
    const tables = await publicTables(db);
    expect(tables.length).toBeGreaterThan(15);
    expect(tables.filter((t) => !t.rowsecurity).map((t) => t.tablename)).toEqual([]);
  });

  it("the Data API roles can neither read nor write any table", async () => {
    const db = await supabaseLike();
    for (const { tablename } of await publicTables(db)) {
      for (const role of ["anon", "authenticated"]) {
        await db.exec(`SET ROLE ${role}`);
        await expect(db.query(`select count(*) from public."${tablename}"`), `${role} reading ${tablename}`).rejects.toThrow(
          /permission denied/,
        );
        await db.exec("RESET ROLE");
      }
    }
    await db.exec("SET ROLE anon");
    await expect(db.query("insert into public.users (email) values ('x@example.com')")).rejects.toThrow(/permission denied/);
    await db.exec("RESET ROLE");
  });

  it("the app's own role still reads and writes", async () => {
    const db = await supabaseLike();
    const app = drizzle(db, { schema });
    const [user] = await app.insert(schema.users).values({ email: "student@example.com" }).returning();
    await app.insert(schema.conversations).values({ userId: user!.id });
    expect(await app.select().from(schema.conversations)).toHaveLength(1);
  });

  it("the row level security migration runs on a database without Supabase's roles", async () => {
    client = new PGlite();
    await migrate(drizzle(client, { schema }), { migrationsFolder: "./drizzle" });
    expect((await publicTables(client)).every((t) => t.rowsecurity)).toBe(true);
  });
});
