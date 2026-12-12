import "server-only";
import postgres from "postgres";
import { drizzle, type PostgresJsDatabase } from "drizzle-orm/postgres-js";
import * as schema from "./schema";
import { env } from "@/server/env";

export type Db = PostgresJsDatabase<typeof schema>;

const globalForDb = globalThis as unknown as { __mentorDb?: Db; __mentorSql?: postgres.Sql };

/**
 * One connection pool per process (reused across hot reloads in dev).
 * Tests swap in an in-memory database with setDbForTests().
 */
export function db(): Db {
  if (!globalForDb.__mentorDb) {
    const sql = postgres(env().DATABASE_URL, {
      max: 10,
      idle_timeout: 30,
      connect_timeout: 10,
      prepare: false, // compatible with transaction-mode poolers (e.g. Supabase, PgBouncer)
    });
    globalForDb.__mentorSql = sql;
    globalForDb.__mentorDb = drizzle(sql, { schema });
  }
  return globalForDb.__mentorDb;
}

export function setDbForTests(instance: Db | undefined): void {
  globalForDb.__mentorDb = instance;
}

export { schema };
