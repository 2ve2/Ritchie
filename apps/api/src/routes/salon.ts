import type { Db } from "@ritchie/db";
import { apiError, assistantSettingsSchema } from "@ritchie/shared";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { getSalon } from "../accounts/salons.ts";
import {
	getAssistantSettings,
	monthlyUsage,
	saveAssistantSettings,
} from "../assistant/settings.ts";
import { type AuthEnv, requireAuth } from "../auth/middleware.ts";
import type { BookingProvider } from "../booking/provider.ts";
import type { ReminderPort } from "../booking/reminders.ts";
import { bookingsToday } from "../booking/stats.ts";
import type { SalonEvents } from "../events.ts";
import { jsonBody } from "../validate.ts";
import type { WhatsAppPort } from "../whatsapp/port.ts";
import { bookingRoutes } from "./bookings.ts";
import { conversationRoutes } from "./conversations.ts";

/** Keeps proxies from closing a quiet event stream. Not a database query. */
const KEEPALIVE_MS = 20_000;

/** Salon owner only; always their own salon (FR-4). */
export function salonRoutes({
	db,
	now,
	whatsapp,
	assistantAvailable,
	events,
	bookings,
	reminders,
}: {
	db: Db;
	now: () => Date;
	whatsapp: WhatsAppPort;
	/** Live dashboard events (spec 004, FR-8). */
	events: SalonEvents;
	/** Whether a Gemini key is configured (spec 003, FR-13). */
	assistantAvailable: boolean;
	/** Where bookings live (spec 005). */
	bookings: BookingProvider;
	/** Replans reminders when their settings change (spec 006, FR-4). */
	reminders: ReminderPort;
}) {
	return new Hono<AuthEnv>()
		.use(requireAuth(db, now, "salon"))
		.get("/", async (c) => {
			const salonId = salonIdOf(c.get("auth"));
			const [salon, usage, today] = await Promise.all([
				getSalon(db, salonId, now()),
				monthlyUsage(db, salonId, now()),
				bookingsToday(db, salonId, now()),
			]);
			if (!salon) {
				return c.json(apiError("not_found", "Salon not found."), 404);
			}
			return c.json({ salon, usage, bookingsToday: today }, 200);
		})
		.get("/assistant", async (c) => {
			const assistant = await getAssistantSettings(
				db,
				salonIdOf(c.get("auth")),
			);
			return c.json({ assistant, available: assistantAvailable }, 200);
		})
		.put("/assistant", jsonBody(assistantSettingsSchema), async (c) => {
			const assistant = c.req.valid("json");
			const salonId = salonIdOf(c.get("auth"));
			await saveAssistantSettings(db, salonId, assistant);
			reminders.salonChanged(salonId);
			return c.json({ assistant }, 200);
		})
		.route("/conversations", conversationRoutes({ db, now, events }))
		.route("/bookings", bookingRoutes({ db, now, bookings, whatsapp, events }))
		.get("/events", (c) => {
			// Conversation changes and handoffs pushed while the dashboard is
			// open (spec 004, FR-8). No database query on a timer (NFR-1).
			const salonId = salonIdOf(c.get("auth"));
			return streamSSE(c, async (stream) => {
				let open = true;
				const unsubscribe = events.subscribe(salonId, (event) => {
					void stream.writeSSE({
						event: event.type,
						data: JSON.stringify(event),
					});
				});
				stream.onAbort(() => {
					open = false;
					unsubscribe();
				});
				while (open) {
					await stream.sleep(KEEPALIVE_MS);
					if (open) await stream.write(": keepalive\n\n");
				}
			});
		})
		.get("/whatsapp", (c) => {
			return c.json(whatsapp.state(salonIdOf(c.get("auth"))), 200);
		})
		.get("/whatsapp/events", (c) => {
			// Status and QR codes pushed while the page is open (spec 002, NFR-2).
			const salonId = salonIdOf(c.get("auth"));
			return streamSSE(c, async (stream) => {
				let open = true;
				const unsubscribe = whatsapp.subscribe(salonId, (event) => {
					void stream.writeSSE({
						event: event.type,
						data: JSON.stringify(event),
					});
				});
				stream.onAbort(() => {
					open = false;
					unsubscribe();
				});
				while (open) {
					await stream.sleep(KEEPALIVE_MS);
					if (open) await stream.write(": keepalive\n\n");
				}
			});
		})
		.post("/whatsapp/link", (c) => {
			whatsapp.link(salonIdOf(c.get("auth")));
			return c.body(null, 202);
		})
		.post("/whatsapp/unlink", async (c) => {
			await whatsapp.unlink(salonIdOf(c.get("auth")));
			return c.body(null, 204);
		});
}

function salonIdOf(auth: { salon: { id: string } | null }): string {
	if (!auth.salon) throw new Error("salon route without a salon");
	return auth.salon.id;
}
