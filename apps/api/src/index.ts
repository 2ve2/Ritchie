import { closeDb, createDb, ping } from "@ritchie/db";
import { createApp } from "./app.ts";
import { loadEnv } from "./env.ts";

const env = loadEnv();
const db = createDb({
	url: env.DATABASE_URL,
	localProxy: env.NEON_LOCAL_PROXY,
});
const app = createApp({ checkDatabase: () => ping(db), logRequests: true });

const server = Bun.serve({ port: env.PORT, fetch: app.fetch });
console.log(`api listening on http://localhost:${server.port}`);

async function shutdown(signal: string) {
	console.log(`${signal} received, shutting down`);
	await server.stop();
	await closeDb(db);
	process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
