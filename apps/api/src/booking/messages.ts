/**
 * Fixed Arabic messages about a booking, for when Gemini cannot write the
 * reply (spec 005, NFR-4), for the salon's cancellation (FR-10), and for
 * reminders (spec 006, FR-5).
 */

import {
	type BookingAction,
	toPlatformDate,
	toPlatformTime,
	weekdayIndex,
} from "@ritchie/shared";
import type { Booking } from "./provider.ts";

const DAYS = [
	"الأحد",
	"الاثنين",
	"الثلاثاء",
	"الأربعاء",
	"الخميس",
	"الجمعة",
	"السبت",
];
const MONTHS = [
	"يناير",
	"فبراير",
	"مارس",
	"أبريل",
	"مايو",
	"يونيو",
	"يوليو",
	"أغسطس",
	"سبتمبر",
	"أكتوبر",
	"نوفمبر",
	"ديسمبر",
];

/** "السبت 19 ديسمبر، الساعة 4:00 م", in Riyadh, with Latin digits. */
export function bookingWhen(startsAt: Date): string {
	const date = toPlatformDate(startsAt);
	const [, month, day] = date.split("-").map(Number);
	const [hour = 0, minute = 0] = toPlatformTime(startsAt)
		.split(":")
		.map(Number);
	const clock = `${hour % 12 || 12}:${String(minute).padStart(2, "0")} ${hour < 12 ? "ص" : "م"}`;
	return `${DAYS[weekdayIndex(date)]} ${day} ${MONTHS[(month ?? 1) - 1]}، الساعة ${clock}`;
}

const LEAD: Record<BookingAction, string> = {
	booked: "تم حجز موعدك",
	moved: "تم تغيير موعدك، وصار",
	cancelled: "تم إلغاء موعدك",
};

/** One line per change, in the order they happened. */
export function bookingNotice(
	changes: { action: BookingAction; booking: Booking }[],
): string {
	return changes
		.map(
			({ action, booking }) =>
				`${LEAD[action]}: ${booking.serviceName}، ${bookingWhen(booking.startsAt)}.`,
		)
		.join("\n");
}

/** Sent when the salon owner cancels a booking (FR-10). */
export function salonCancelNotice(booking: Booking): string {
	return `نعتذر منك، تم إلغاء موعدك: ${booking.serviceName}، ${bookingWhen(booking.startsAt)}. لحجز وقت آخر راسلنا هنا.`;
}

/** Sent once before each booking (spec 006, FR-5). */
export function reminderMessage(
	salonName: string,
	booking: Pick<Booking, "serviceName" | "startsAt">,
): string {
	return `تذكير بموعدك في ${salonName}: ${booking.serviceName}، ${bookingWhen(booking.startsAt)}. للتغيير أو الإلغاء راسلنا هنا.`;
}
