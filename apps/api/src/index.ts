import { join } from "node:path";
import { closeDb, createDb } from "@ritchie/db";
import { createApp } from "./app.ts";
import { loadEnv } from "./env.ts";
import { WhatsAppManager } from "./whatsapp/manager.ts";

const env = loadEnv();
const db = createDb({
	url: env.DATABASE_URL,
	localProxy: env.NEON_LOCAL_PROXY,
});
const whatsapp = new WhatsAppManager({ db, dataDir: env.WHATSAPP_DATA_DIR });
const app = createApp({
	db,
	whatsapp,
	assistantAvailable: Boolean(env.GEMINI_API_KEY),
	logRequests: true,
	secureCookies: env.NODE_ENV === "production",
	// In development Vite serves the web app on :5173 and proxies /api here.
	webDistDir:
		env.NODE_ENV === "production"
			? join(import.meta.dir, "../../web/dist")
			: undefined,
});

// Event streams (WhatsApp QR and status) send a keepalive every 20 s.
const server = Bun.serve({ port: env.PORT, fetch: app.fetch, idleTimeout: 60 });
console.log(`api listening on http://localhost:${server.port}`);

// Reconnect every linked, active salon (spec 002, AC-2). One query at startup.
whatsapp.startAll().catch((error) => {
	console.error("[whatsapp] startup reconnect failed", error);
});

async function shutdown(signal: string) {
	console.log(`${signal} received, shutting down`);
	await server.stop();
	whatsapp.shutdown();
	await closeDb(db);
	process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
