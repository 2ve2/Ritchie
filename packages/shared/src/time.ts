import { z } from "zod";

/**
 * The platform's one time zone (spec 001, FR-11). Asia/Riyadh is UTC+3 all
 * year (no daylight saving), so a fixed offset is exact.
 */
export const PLATFORM_TIME_ZONE = "Asia/Riyadh";
const OFFSET = "+03:00";
const OFFSET_MS = 3 * 60 * 60 * 1000;

/** A calendar date, `YYYY-MM-DD`, that exists. */
export const dateOnlySchema = z.iso.date();

/** The last millisecond of `date` in Riyadh, as an exact instant. */
export function endOfDayInPlatformZone(date: string): Date {
	dateOnlySchema.parse(date);
	return new Date(`${date}T23:59:59.999${OFFSET}`);
}

/** The Riyadh calendar date (`YYYY-MM-DD`) that `instant` falls on. */
export function toPlatformDate(instant: Date): string {
	return new Date(instant.getTime() + OFFSET_MS).toISOString().slice(0, 10);
}

/** The first instant of the Riyadh calendar month that `instant` falls in. */
export function startOfMonthInPlatformZone(instant: Date): Date {
	const month = toPlatformDate(instant).slice(0, 7);
	return new Date(`${month}-01T00:00:00${OFFSET}`);
}
