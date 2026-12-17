/**
 * Which start times are free (spec 005, FR-3). Pure: the caller passes the
 * salon's rules, the bookings around that day, and the clock.
 */

import {
	type AssistantSettings,
	addDays,
	BOOKING_STEP_MINUTES,
	type BookingSettings,
	platformInstant,
	type Service,
	toPlatformDate,
	weekdayIndex,
	weekdays,
} from "@ritchie/shared";

const MINUTE = 60_000;
const STEP = BOOKING_STEP_MINUTES * MINUTE;

export type Rules = Pick<
	BookingSettings,
	"capacity" | "daysAhead" | "noticeHours"
> & { hours: AssistantSettings["hours"] };

/** The service being booked; it must have a duration (FR-2). */
export type Wanted = Pick<Service, "name" | "maxAtOnce"> & {
	durationMinutes: number;
};

/** A confirmed booking that takes a place. */
export type Busy = { startsAt: Date; endsAt: Date; serviceName: string };

/** Service names match ignoring case and repeated spaces. */
export function sameService(a: string, b: string): boolean {
	return normalize(a) === normalize(b);
}

function normalize(name: string): string {
	return name.trim().replace(/\s+/g, " ").toLowerCase();
}

/**
 * When the salon is open on business day `date`, or null when it is closed
 * or has not said. Closing may be past midnight, on the next calendar day.
 */
export function openingOf(
	hours: Rules["hours"],
	date: string,
): { open: Date; close: Date } | null {
	const weekday = weekdays[weekdayIndex(date)];
	const day = weekday && hours[weekday];
	if (!day) return null;
	const closeDate = day.close > day.open ? date : addDays(date, 1);
	return {
		open: platformInstant(date, day.open),
		close: platformInstant(closeDate, day.close),
	};
}

/** Every free start on business day `date`, earliest first. */
export function freeTimes(
	rules: Rules,
	service: Wanted,
	busy: Busy[],
	date: string,
	now: Date,
): Date[] {
	const opening = openingOf(rules.hours, date);
	if (!opening) return [];
	const times: Date[] = [];
	const first = Math.ceil(opening.open.getTime() / STEP) * STEP;
	for (let t = first; t < opening.close.getTime(); t += STEP) {
		const start = new Date(t);
		if (
			allowedOn(rules, service, date, start, now) &&
			fits(rules, service, busy, start)
		) {
			times.push(start);
		}
	}
	return times;
}

/**
 * Whether `start` can be booked now: "free", "taken" when only other
 * bookings stand in the way (FR-5), or "unavailable" when the salon's rules
 * rule it out.
 */
export function checkStart(
	rules: Rules,
	service: Wanted,
	busy: Busy[],
	start: Date,
	now: Date,
): "free" | "taken" | "unavailable" {
	const date = toPlatformDate(start);
	const allowed =
		allowedOn(rules, service, date, start, now) ||
		allowedOn(rules, service, addDays(date, -1), start, now);
	if (!allowed) return "unavailable";
	return fits(rules, service, busy, start) ? "free" : "taken";
}

/** The salon's rules for business day `date`, ignoring other bookings. */
function allowedOn(
	rules: Rules,
	service: Wanted,
	date: string,
	start: Date,
	now: Date,
): boolean {
	const opening = openingOf(rules.hours, date);
	if (!opening) return false;
	const end = start.getTime() + service.durationMinutes * MINUTE;
	const lastDate = addDays(toPlatformDate(now), rules.daysAhead);
	return (
		start.getTime() % STEP === 0 &&
		start >= opening.open &&
		end <= opening.close.getTime() &&
		start.getTime() >= now.getTime() + rules.noticeHours * 60 * MINUTE &&
		date <= lastDate
	);
}

/** Whether one more booking fits the salon's and the service's limits. */
function fits(
	rules: Rules,
	service: Wanted,
	busy: Busy[],
	start: Date,
): boolean {
	const end = new Date(start.getTime() + service.durationMinutes * MINUTE);
	if (peakOverlap(busy, start, end) >= rules.capacity) return false;
	if (service.maxAtOnce === null) return true;
	const same = busy.filter((b) => sameService(b.serviceName, service.name));
	return peakOverlap(same, start, end) < service.maxAtOnce;
}

/** The most bookings running at one moment inside [start, end). */
export function peakOverlap(busy: Busy[], start: Date, end: Date): number {
	const points: [number, number][] = [];
	for (const b of busy) {
		if (b.startsAt >= end || b.endsAt <= start) continue;
		points.push([Math.max(b.startsAt.getTime(), start.getTime()), 1]);
		points.push([Math.min(b.endsAt.getTime(), end.getTime()), -1]);
	}
	// A booking ending when another starts does not overlap it.
	points.sort((a, b) => a[0] - b[0] || a[1] - b[1]);
	let running = 0;
	let peak = 0;
	for (const [, delta] of points) {
		running += delta;
		peak = Math.max(peak, running);
	}
	return peak;
}
