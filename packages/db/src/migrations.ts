import { join } from "node:path";
import { migrate } from "drizzle-orm/neon-serverless/migrator";
import type { Db } from "./client.ts";

export const migrationsFolder = join(import.meta.dir, "..", "migrations");

/** Applies pending migrations with the runtime driver. Idempotent. */
export async function runMigrations(db: Db): Promise<void> {
	await migrate(db, { migrationsFolder });
}
