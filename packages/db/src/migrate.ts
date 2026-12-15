/**
 * Applies SQL migrations from packages/db/migrations with the runtime driver,
 * so migrations travel the same path as the app (local proxy or Neon).
 *
 *   bun run db:migrate        # from the repo root; reads .env
 */
import { existsSync } from "node:fs";
import { join } from "node:path";
import { migrate } from "drizzle-orm/neon-serverless/migrator";
import { closeDb, createDb } from "./client.ts";

const migrationsFolder = join(import.meta.dir, "..", "migrations");

const url = process.env.DATABASE_URL;
if (!url) {
	console.error("✗ DATABASE_URL is not set. Copy .env.example to .env.");
	process.exit(1);
}

if (!existsSync(join(migrationsFolder, "meta", "_journal.json"))) {
	console.log("✓ no migrations yet; nothing to apply");
	process.exit(0);
}

const db = createDb({ url, localProxy: process.env.NEON_LOCAL_PROXY });
try {
	await migrate(db, { migrationsFolder });
	console.log("✓ migrations applied");
} finally {
	await closeDb(db);
}
