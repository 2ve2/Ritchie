/**
 * Applies SQL migrations from packages/db/migrations with the runtime driver,
 * so migrations travel the same path as the app (local proxy or Neon).
 *
 *   bun run db:migrate        # from the repo root; reads .env
 */
import { closeDb, createDb } from "./client.ts";
import { runMigrations } from "./migrations.ts";

const url = process.env.DATABASE_URL;
if (!url) {
	console.error("✗ DATABASE_URL is not set. Copy .env.example to .env.");
	process.exit(1);
}

const db = createDb({ url, localProxy: process.env.NEON_LOCAL_PROXY });
try {
	await runMigrations(db);
	console.log("✓ migrations applied");
} finally {
	await closeDb(db);
}
