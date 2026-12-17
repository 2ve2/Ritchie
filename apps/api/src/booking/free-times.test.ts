import { describe, expect, test } from "bun:test";
import { platformInstant, toPlatformTime } from "@ritchie/shared";
import {
	type Busy,
	checkStart,
	freeTimes,
	peakOverlap,
	type Rules,
	type Wanted,
} from "./free-times.ts";

// 2026-12-20 is a Sunday. "Now" is Saturday 09:00 in Riyadh.
const SUN = "2026-12-20";
const now = platformInstant("2026-12-19", "09:00");
const at = (time: string, date = SUN) => platformInstant(date, time);

const rules: Rules = {
	hours: {
		sun: { open: "16:00", close: "18:00" },
		mon: { open: "20:00", close: "01:00" },
		fri: null,
	},
	capacity: 1,
	daysAhead: 30,
	noticeHours: 2,
};
const cut: Wanted = { name: "قص", durationMinutes: 45, maxAtOnce: null };
const times = (list: Date[]) => list.map(toPlatformTime);
const busy = (
	start: string,
	end: string,
	serviceName = "قص",
	date = SUN,
): Busy => ({ startsAt: at(start, date), endsAt: at(end, date), serviceName });

describe("freeTimes", () => {
	test("offers 15-minute steps whose whole booking fits before closing", () => {
		expect(times(freeTimes(rules, cut, [], SUN, now))).toEqual([
			"16:00",
			"16:15",
			"16:30",
			"16:45",
			"17:00",
			"17:15",
		]);
	});

	test("a closed day, and a day the salon has not set, offer nothing", () => {
		expect(freeTimes(rules, cut, [], "2026-12-25", now)).toEqual([]); // Friday
		expect(freeTimes(rules, cut, [], "2026-12-22", now)).toEqual([]); // Tuesday
	});

	test("hours past midnight belong to the day they open", () => {
		const list = freeTimes(rules, cut, [], "2026-12-21", now);
		expect(times(list).at(0)).toBe("20:00");
		expect(times(list).at(-1)).toBe("00:15");
		expect(list.at(-1)).toEqual(at("00:15", "2026-12-22"));
	});

	test("nothing inside the minimum notice", () => {
		const soon = platformInstant(SUN, "15:00");
		expect(times(freeTimes(rules, cut, [], SUN, soon))).toEqual([
			"17:00",
			"17:15",
		]);
	});

	test("nothing past the days ahead", () => {
		const oneDay = { ...rules, daysAhead: 1 };
		expect(freeTimes(oneDay, cut, [], SUN, now)).toHaveLength(6);
		const friday = platformInstant("2026-12-18", "09:00");
		expect(freeTimes(oneDay, cut, [], SUN, friday)).toEqual([]);
	});

	test("a booked place is not offered, and the edges touch without overlapping", () => {
		const list = times(
			freeTimes(rules, cut, [busy("16:45", "17:30")], SUN, now),
		);
		expect(list).toEqual(["16:00"]);
	});

	test("with capacity 2, one booking leaves the time free", () => {
		const two = { ...rules, capacity: 2 };
		expect(
			times(freeTimes(two, cut, [busy("16:00", "16:45")], SUN, now)),
		).toContain("16:00");
		expect(
			times(
				freeTimes(
					two,
					cut,
					[busy("16:00", "16:45"), busy("16:00", "16:45")],
					SUN,
					now,
				),
			),
		).not.toContain("16:00");
	});

	test("a service limit applies to that service only (AC-3)", () => {
		const three = { ...rules, capacity: 3 };
		const laser: Wanted = { name: "ليزر", durationMinutes: 30, maxAtOnce: 1 };
		const taken = [busy("16:00", "16:30", "  ليزر ")];
		expect(times(freeTimes(three, laser, taken, SUN, now))).not.toContain(
			"16:00",
		);
		expect(times(freeTimes(three, cut, taken, SUN, now))).toContain("16:00");
	});
});

describe("checkStart", () => {
	test("free, taken, and unavailable", () => {
		const taken = [busy("16:00", "16:45")];
		expect(checkStart(rules, cut, [], at("16:00"), now)).toBe("free");
		expect(checkStart(rules, cut, taken, at("16:00"), now)).toBe("taken");
		expect(checkStart(rules, cut, [], at("17:30"), now)).toBe("unavailable");
		expect(checkStart(rules, cut, [], at("16:10"), now)).toBe("unavailable");
		expect(checkStart(rules, cut, [], at("12:00"), now)).toBe("unavailable");
	});

	test("a start after midnight is checked against the day before", () => {
		expect(checkStart(rules, cut, [], at("00:15", "2026-12-22"), now)).toBe(
			"free",
		);
		expect(checkStart(rules, cut, [], at("00:30", "2026-12-22"), now)).toBe(
			"unavailable",
		);
	});
});

describe("peakOverlap", () => {
	test("counts the most bookings at one moment, not all that touch the window", () => {
		const list = [
			busy("16:00", "16:30"),
			busy("16:30", "17:00"),
			busy("16:15", "16:45"),
		];
		expect(peakOverlap(list, at("16:00"), at("17:00"))).toBe(2);
	});
});
