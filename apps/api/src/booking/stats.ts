import { bookings, type Db } from "@ritchie/db";
import {
	addDays,
	platformInstant,
	startOfMonthInPlatformZone,
	toPlatformDate,
} from "@ritchie/shared";
import { and, count, eq, gte, lt } from "drizzle-orm";

/** Confirmed bookings starting today in Riyadh (FR-12). */
export async function bookingsToday(
	db: Db,
	salonId: string,
	now: Date,
): Promise<number> {
	const today = toPlatformDate(now);
	const [row] = await db
		.select({ n: count() })
		.from(bookings)
		.where(
			and(
				eq(bookings.salonId, salonId),
				eq(bookings.status, "confirmed"),
				gte(bookings.startsAt, platformInstant(today, "00:00")),
				lt(bookings.startsAt, platformInstant(addDays(today, 1), "00:00")),
			),
		);
	return row?.n ?? 0;
}

/**
 * Bookings made this Riyadh month and still confirmed, per salon, in one
 * query (FR-13). Counts only: the platform owner never sees details.
 */
export async function monthlyBookingsBySalon(
	db: Db,
	now: Date,
): Promise<Map<string, number>> {
	const rows = await db
		.select({ salonId: bookings.salonId, n: count() })
		.from(bookings)
		.where(
			and(
				eq(bookings.status, "confirmed"),
				gte(bookings.createdAt, startOfMonthInPlatformZone(now)),
			),
		)
		.groupBy(bookings.salonId);
	return new Map(rows.map((r) => [r.salonId, r.n]));
}
