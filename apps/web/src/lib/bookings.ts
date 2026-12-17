import type { BookingAction, BookingActor } from "@ritchie/shared";
import { DATE_LOCALE } from "@/lib/salon-labels";

/** The Riyadh calendar date of an instant, `YYYY-MM-DD`. */
export function riyadhDate(at: Date | string = new Date()): string {
	return new Date(at).toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" });
}

/** `date` moved by `days` calendar days. */
export function shiftDate(date: string, days: number): string {
	const d = new Date(`${date}T00:00:00Z`);
	d.setUTCDate(d.getUTCDate() + days);
	return d.toISOString().slice(0, 10);
}

/** "الأحد 20 ديسمبر" for a `YYYY-MM-DD` date. */
export function weekdayDateLabel(date: string): string {
	return new Date(`${date}T12:00:00+03:00`).toLocaleDateString(DATE_LOCALE, {
		timeZone: "Asia/Riyadh",
		weekday: "long",
		day: "numeric",
		month: "long",
	});
}

/** "اليوم", "بكرة", or nothing, for a `YYYY-MM-DD` date. */
export function relativeDayLabel(
	date: string,
	today = riyadhDate(),
): string | null {
	if (date === today) return "اليوم";
	if (date === shiftDate(today, 1)) return "بكرة";
	return null;
}

/** "4:00 م" in Riyadh. */
export function bookingClock(iso: string): string {
	return new Date(iso).toLocaleTimeString(DATE_LOCALE, {
		timeZone: "Asia/Riyadh",
		hour: "numeric",
		minute: "2-digit",
	});
}

/** "الأحد 20 ديسمبر، 4:00 م". */
export function bookingWhenLabel(iso: string): string {
	return `${weekdayDateLabel(riyadhDate(iso))}، ${bookingClock(iso)}`;
}

export const cancelledByLabel: Record<BookingActor, string> = {
	customer: "ألغاه العميل",
	salon: "ألغيته أنت",
};

/** Browser notification titles for changes a customer made (spec 005, FR-11). */
export const bookingActionTitle: Record<BookingAction, string> = {
	booked: "حجز جديد",
	moved: "تغيير موعد",
	cancelled: "إلغاء موعد",
};
