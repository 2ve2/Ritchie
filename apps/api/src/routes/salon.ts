import type { Db } from "@ritchie/db";
import { apiError } from "@ritchie/shared";
import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { getSalon } from "../accounts/salons.ts";
import { type AuthEnv, requireAuth } from "../auth/middleware.ts";
import type { WhatsAppPort } from "../whatsapp/port.ts";

/** Keeps proxies from closing a quiet event stream. Not a database query. */
const KEEPALIVE_MS = 20_000;

/** Salon owner only; always their own salon (FR-4). */
export function salonRoutes({
	db,
	now,
	whatsapp,
}: {
	db: Db;
	now: () => Date;
	whatsapp: WhatsAppPort;
}) {
	return new Hono<AuthEnv>()
		.use(requireAuth(db, now, "salon"))
		.get("/", async (c) => {
			const salonId = c.get("auth").salon?.id;
			const salon = salonId ? await getSalon(db, salonId, now()) : null;
			if (!salon) {
				return c.json(apiError("not_found", "Salon not found."), 404);
			}
			return c.json({ salon }, 200);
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
