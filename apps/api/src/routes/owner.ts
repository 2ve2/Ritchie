import type { Db } from "@ritchie/db";
import {
	apiError,
	createSalonSchema,
	resetPasswordSchema,
	updateSalonSchema,
} from "@ritchie/shared";
import { Hono } from "hono";
import { validator } from "hono/validator";
import { z } from "zod";
import {
	createSalon,
	getSalon,
	listSalons,
	resetSalonPassword,
	updateSalon,
} from "../accounts/salons.ts";
import { monthlyHandoffsBySalon } from "../assistant/conversations.ts";
import { monthlyUsageBySalon } from "../assistant/settings.ts";
import { type AuthEnv, requireAuth } from "../auth/middleware.ts";
import type { ReminderPort } from "../booking/reminders.ts";
import { monthlyBookingsBySalon } from "../booking/stats.ts";
import { jsonBody } from "../validate.ts";
import type { WhatsAppPort } from "../whatsapp/port.ts";

const idParam = validator("param", (value, c) => {
	const result = z.object({ id: z.uuid() }).safeParse(value);
	if (!result.success) {
		return c.json(apiError("not_found", "Salon not found."), 404);
	}
	return result.data;
});

const notFound = apiError("not_found", "Salon not found.");

/** Platform owner only (FR-4). */
export function ownerRoutes({
	db,
	now,
	whatsapp,
	reminders,
}: {
	db: Db;
	now: () => Date;
	whatsapp: WhatsAppPort;
	/** Permissions and subscription decide which reminders go out (spec 006, FR-2). */
	reminders: ReminderPort;
}) {
	return new Hono<AuthEnv>()
		.use(requireAuth(db, now, "owner"))
		.get("/salons", async (c) => {
			const [salons, usage, handoffs, bookings] = await Promise.all([
				listSalons(db, now()),
				monthlyUsageBySalon(db, now()),
				monthlyHandoffsBySalon(db, now()),
				monthlyBookingsBySalon(db, now()),
			]);
			return c.json(
				{
					salons: salons.map((salon) => ({
						...salon,
						whatsapp: whatsapp.state(salon.id).status,
						usage: usage.get(salon.id) ?? { messages: 0, conversations: 0 },
						handoffs: handoffs.get(salon.id) ?? 0,
						bookings: bookings.get(salon.id) ?? 0,
					})),
				},
				200,
			);
		})
		.post("/salons", jsonBody(createSalonSchema), async (c) => {
			const result = await createSalon(db, c.req.valid("json"), now());
			if (!result.ok) {
				return c.json(
					apiError("username_taken", "That username is taken."),
					409,
				);
			}
			return c.json({ salon: result.salon }, 201);
		})
		.get("/salons/:id", idParam, async (c) => {
			const salon = await getSalon(db, c.req.valid("param").id, now());
			if (!salon) return c.json(notFound, 404);
			return c.json({ salon, whatsapp: whatsapp.state(salon.id) }, 200);
		})
		.patch("/salons/:id", idParam, jsonBody(updateSalonSchema), async (c) => {
			const salon = await updateSalon(
				db,
				c.req.valid("param").id,
				c.req.valid("json"),
				now(),
			);
			if (!salon) return c.json(notFound, 404);
			const { sendLimits } = salon;
			whatsapp.setLimits(salon.id, {
				minDelayMs: sendLimits.minDelaySeconds * 1000,
				maxDelayMs: sendLimits.maxDelaySeconds * 1000,
				maxPerMinute: sendLimits.maxPerMinute,
			});
			// Suspending or expiring closes WhatsApp; reactivating reconnects it.
			if (salon.status === "active") whatsapp.resume(salon.id);
			else whatsapp.stop(salon.id);
			reminders.salonChanged(salon.id);
			return c.json({ salon }, 200);
		})
		.post("/salons/:id/whatsapp/unlink", idParam, async (c) => {
			await whatsapp.unlink(c.req.valid("param").id);
			return c.body(null, 204);
		})
		.post(
			"/salons/:id/password",
			idParam,
			jsonBody(resetPasswordSchema),
			async (c) => {
				const ok = await resetSalonPassword(
					db,
					c.req.valid("param").id,
					c.req.valid("json").newPassword,
				);
				return ok ? c.body(null, 204) : c.json(notFound, 404);
			},
		);
}
