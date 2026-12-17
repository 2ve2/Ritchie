import { join } from "node:path";
import { closeDb, createDb } from "@ritchie/db";
import { createApp } from "./app.ts";
import { createGemini } from "./assistant/gemini.ts";
import { Responder } from "./assistant/responder.ts";
import { LocalCalendar } from "./booking/local-calendar.ts";
import { Reminders } from "./booking/reminders.ts";
import { loadEnv } from "./env.ts";
import { SalonEvents } from "./events.ts";
import { WhatsAppManager } from "./whatsapp/manager.ts";

const env = loadEnv();
const db = createDb({
	url: env.DATABASE_URL,
	localProxy: env.NEON_LOCAL_PROXY,
});
// The responder answers customers; the manager tells it about each stored
// message (spec 003). Created in this order because each needs the other.
// Open dashboards hear about stored messages, replies, and handoffs (spec 004).
const events = new SalonEvents();
// Bookings live in Ritchie's own calendar (spec 005, NFR-1).
const bookings = new LocalCalendar(db, { events });
let responder: Responder | undefined;
const whatsapp = new WhatsAppManager({
	db,
	dataDir: env.WHATSAPP_DATA_DIR,
	onMessage: (event) => {
		responder?.onMessage(event);
		events.publish(event.salonId, {
			type: "conversation",
			conversationId: event.conversationId,
		});
	},
});
responder = new Responder({
	db,
	whatsapp,
	events,
	bookings,
	generate: env.GEMINI_API_KEY
		? createGemini({ apiKey: env.GEMINI_API_KEY, model: env.GEMINI_MODEL })
		: null,
});
// One WhatsApp reminder before each booking (spec 006), planned in memory.
const reminders = new Reminders({ db, whatsapp, events });
console.log(
	env.GEMINI_API_KEY
		? `assistant: replies with ${env.GEMINI_MODEL}`
		: "assistant: off (GEMINI_API_KEY is not set)",
);
const app = createApp({
	db,
	whatsapp,
	events,
	bookings,
	reminders,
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
// Plan reminders still to send (spec 006, FR-7). One query at startup.
reminders.start().catch((error) => {
	console.error("[reminders] startup planning failed", error);
});

async function shutdown(signal: string) {
	console.log(`${signal} received, shutting down`);
	await server.stop();
	responder?.shutdown();
	reminders.shutdown();
	whatsapp.shutdown();
	await closeDb(db);
	process.exit(0);
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
