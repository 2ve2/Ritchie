import type { Db } from "@ritchie/db";
import {
	addDays,
	apiError,
	type BookingDto,
	dateOnlySchema,
	platformInstant,
	type SalonEvent,
	toPlatformDate,
} from "@ritchie/shared";
import { Hono } from "hono";
import { validator } from "hono/validator";
import { z } from "zod";
import { holdForSalon } from "../assistant/conversations.ts";
import type { AuthEnv } from "../auth/middleware.ts";
import { salonCancelNotice } from "../booking/messages.ts";
import type { Booking, BookingProvider } from "../booking/provider.ts";
import type { WhatsAppPort } from "../whatsapp/port.ts";

const notFound = apiError("not_found", "Booking not found.");

const idParam = validator("param", (value, c) => {
	const result = z.object({ id: z.uuid() }).safeParse(value);
	if (!result.success) return c.json(notFound, 404);
	return result.data;
});

const MAX_DAYS = 31;

/** `?from=YYYY-MM-DD&days=N`: N days from that Riyadh date. Defaults: today, 7. */
const listQuery = validator("query", (value, c) => {
	const result = z
		.object({
			from: dateOnlySchema.optional(),
			days: z.coerce.number().int().min(1).max(MAX_DAYS).optional(),
		})
		.safeParse(value);
	if (!result.success) {
		return c.json(apiError("invalid_query", "Check the dates."), 400);
	}
	return result.data;
});

/**
 * The salon's bookings (spec 005, FR-9, FR-10). Mounted under the salon
 * routes; every call is limited to the session's salon (NFR-3), and a salon
 * without the booking permission gets 404 everywhere here.
 */
export function bookingRoutes({
	db,
	now,
	bookings,
	whatsapp,
	events,
}: {
	db: Db;
	now: () => Date;
	bookings: BookingProvider;
	whatsapp: WhatsAppPort;
	events: { publish(salonId: string, event: SalonEvent): void };
}) {
	return new Hono<AuthEnv>()
		.use(async (c, next) => {
			if (!c.get("auth").salon?.featureBooking) {
				return c.json(apiError("not_found", "Not found."), 404);
			}
			await next();
		})
		.get("/", listQuery, async (c) => {
			const salonId = salonOf(c.get("auth"));
			const query = c.req.valid("query");
			const from = query.from ?? toPlatformDate(now());
			const list = await bookings.list(
				salonId,
				platformInstant(from, "00:00"),
				platformInstant(addDays(from, query.days ?? 7), "00:00"),
			);
			return c.json({ bookings: list.map(toDto) }, 200);
		})
		.post("/:id/cancel", idParam, async (c) => {
			const salonId = salonOf(c.get("auth"));
			const result = await bookings.cancel(
				salonId,
				c.req.valid("param").id,
				"salon",
			);
			if (!result.ok) return c.json(notFound, 404);
			const booking = result.value;

			// The assistant must not book again on its own: the salon takes the
			// conversation, before the customer can answer the notice (FR-10).
			const held = await holdForSalon(db, salonId, booking.customerJid, now());
			if (held)
				events.publish(salonId, { type: "conversation", conversationId: held });

			// The customer is told on WhatsApp (FR-10). Sending waits in the
			// salon's queue, so it runs after the response; the page only needs
			// to know whether WhatsApp could take it.
			const notified = whatsapp.state(salonId).status === "connected";
			if (notified) {
				void whatsapp
					.send(salonId, booking.customerJid, salonCancelNotice(booking))
					.then(() => {
						if (booking.conversationId) {
							events.publish(salonId, {
								type: "conversation",
								conversationId: booking.conversationId,
							});
						}
					})
					.catch((error: unknown) => {
						console.error(
							"[bookings] could not send the cancellation",
							{ salonId },
							error instanceof Error ? error.name : "error",
						);
					});
			}
			return c.json({ booking: toDto(booking), notified }, 200);
		});
}

function salonOf(auth: AuthEnv["Variables"]["auth"]): string {
	if (!auth.salon) throw new Error("booking route without a salon");
	return auth.salon.id;
}

export function toDto(booking: Booking): BookingDto {
	return {
		id: booking.id,
		conversationId: booking.conversationId,
		customer: booking.customerName ?? `+${booking.customerJid.split("@")[0]}`,
		serviceName: booking.serviceName,
		durationMinutes: booking.durationMinutes,
		priceSar: booking.priceSar,
		startsAt: booking.startsAt.toISOString(),
		endsAt: booking.endsAt.toISOString(),
		status: booking.status,
		cancelledBy: booking.cancelledBy,
		reminder: booking.reminder,
	};
}
