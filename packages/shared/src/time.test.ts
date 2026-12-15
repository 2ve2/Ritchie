import { describe, expect, test } from "bun:test";
import { endOfDayInPlatformZone, toPlatformDate } from "./time.ts";

describe("endOfDayInPlatformZone", () => {
	test("ends at 23:59:59.999 Riyadh, which is 20:59:59.999 UTC", () => {
		expect(endOfDayInPlatformZone("2027-01-31").toISOString()).toBe(
			"2027-01-31T20:59:59.999Z",
		);
	});

	test("rejects dates that do not exist", () => {
		expect(() => endOfDayInPlatformZone("2027-02-30")).toThrow();
		expect(() => endOfDayInPlatformZone("31/01/2027")).toThrow();
	});
});

describe("toPlatformDate", () => {
	test("21:00 UTC is already the next day in Riyadh", () => {
		expect(toPlatformDate(new Date("2027-01-31T21:00:00Z"))).toBe("2027-02-01");
	});

	test("20:59 UTC is still the same day in Riyadh", () => {
		expect(toPlatformDate(new Date("2027-01-31T20:59:59Z"))).toBe("2027-01-31");
	});

	test("round-trips with endOfDayInPlatformZone", () => {
		expect(toPlatformDate(endOfDayInPlatformZone("2027-12-31"))).toBe(
			"2027-12-31",
		);
	});
});
