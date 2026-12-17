import { describe, expect, test } from "bun:test";
import { platformInstant } from "@ritchie/shared";
import { bookingNotice, bookingWhen, reminderMessage } from "./messages.ts";
import type { Booking } from "./provider.ts";

const booking = (time: string, date = "2026-12-19"): Booking => ({
	id: "b",
	conversationId: null,
	customerJid: "966500000001@s.whatsapp.net",
	customerName: null,
	serviceName: "قص",
	durationMinutes: 45,
	priceSar: 80,
	startsAt: platformInstant(date, time),
	endsAt: platformInstant(date, time),
	status: "confirmed",
	cancelledBy: null,
	reminder: null,
	createdAt: new Date(),
});

describe("bookingWhen", () => {
	test("weekday, day, month, and a 12-hour clock in Riyadh, with Latin digits", () => {
		expect(bookingWhen(platformInstant("2026-12-19", "16:00"))).toBe(
			"السبت 19 ديسمبر، الساعة 4:00 م",
		);
		expect(bookingWhen(platformInstant("2027-01-03", "00:15"))).toBe(
			"الأحد 3 يناير، الساعة 12:15 ص",
		);
		expect(bookingWhen(platformInstant("2027-01-03", "12:30"))).toBe(
			"الأحد 3 يناير، الساعة 12:30 م",
		);
	});
});

describe("bookingNotice", () => {
	test("one line per change", () => {
		expect(
			bookingNotice([
				{ action: "booked", booking: booking("16:00") },
				{ action: "cancelled", booking: booking("10:45", "2026-12-20") },
			]),
		).toBe(
			"تم حجز موعدك: قص، السبت 19 ديسمبر، الساعة 4:00 م.\nتم إلغاء موعدك: قص، الأحد 20 ديسمبر، الساعة 10:45 ص.",
		);
		expect(
			bookingNotice([{ action: "moved", booking: booking("18:00") }]),
		).toBe("تم تغيير موعدك، وصار: قص، السبت 19 ديسمبر، الساعة 6:00 م.");
	});
});

describe("reminderMessage", () => {
	test("names the salon, service, weekday, date, and time, and how to change it (spec 006, FR-5)", () => {
		expect(reminderMessage("صالون لمسة", booking("16:00", "2026-12-17"))).toBe(
			"تذكير بموعدك في صالون لمسة: قص، الخميس 17 ديسمبر، الساعة 4:00 م. للتغيير أو الإلغاء راسلنا هنا.",
		);
	});
});
