import { PGlite } from "@electric-sql/pglite";
import { drizzle } from "drizzle-orm/pglite";
import { migrate } from "drizzle-orm/pglite/migrator";
import * as schema from "@/server/db/schema";
import { setDbForTests, type Db } from "@/server/db/client";

/** Fresh in-memory Postgres with all migrations applied, installed as the app's database. */
export async function createTestDb(): Promise<{ db: Db; close: () => Promise<void> }> {
  const client = new PGlite();
  const instance = drizzle(client, { schema });
  await migrate(instance, { migrationsFolder: "./drizzle" });
  const db = instance as unknown as Db;
  setDbForTests(db);
  return {
    db,
    close: async () => {
      setDbForTests(undefined);
      await client.close();
    },
  };
}

export async function createUser(db: Db, overrides: Partial<typeof schema.users.$inferInsert> = {}) {
  const [user] = await db
    .insert(schema.users)
    .values({
      email: `student${Math.random().toString(36).slice(2, 8)}@example.com`,
      nickname: "أحمد",
      onboardedAt: new Date(),
      ...overrides,
    })
    .returning();
  return user!;
}
