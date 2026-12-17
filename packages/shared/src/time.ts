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

/** The instant of `time` (`HH:MM`) on Riyadh calendar `date`. */
export function platformInstant(date: string, time: string): Date {
	return new Date(`${date}T${time}:00${OFFSET}`);
}

/** The Riyadh wall-clock time (`HH:MM`) of `instant`. */
export function toPlatformTime(instant: Date): string {
	return new Date(instant.getTime() + OFFSET_MS).toISOString().slice(11, 16);
}

/** `date` moved by `days` calendar days. */
export function addDays(date: string, days: number): string {
	const d = new Date(`${date}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + days);
	return d.toISOString().slice(0, 10);
}

/** 0 for Sunday through 6 for Saturday, as `weekdays` is ordered. */
export function weekdayIndex(date: string): number {
	return new Date(`${date}T00:00:00Z`).getUTCDay();
}
