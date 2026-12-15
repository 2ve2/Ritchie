import type { Db } from "@ritchie/db";
import { apiError } from "@ritchie/shared";
import { Hono } from "hono";
import { getSalon } from "../accounts/salons.ts";
import { type AuthEnv, requireAuth } from "../auth/middleware.ts";

/** Salon owner only; always their own salon (FR-4). */
export function salonRoutes({ db, now }: { db: Db; now: () => Date }) {
	return new Hono<AuthEnv>()
		.use(requireAuth(db, now, "salon"))
		.get("/", async (c) => {
			const salonId = c.get("auth").salon?.id;
			const salon = salonId ? await getSalon(db, salonId, now()) : null;
			if (!salon) {
				return c.json(apiError("not_found", "Salon not found."), 404);
			}
			return c.json({ salon }, 200);
		});
}
