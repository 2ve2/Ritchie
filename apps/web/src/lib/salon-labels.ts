import type { SalonDto, SalonStatus, Usage } from "@ritchie/shared";

/**
 * Arabic text with Latin digits (owner's choice, 2026-12-17): "3 / 500", not
 * Arabic-Indic digits, whose zero reads like a dot.
 */
export const NUMBER_LOCALE = "ar-SA-u-nu-latn";
/** Gregorian dates in Arabic, Latin digits. */
export const DATE_LOCALE = "ar-SA-u-ca-gregory-nu-latn";

export const statusLabel: Record<SalonStatus, string> = {
	active: "نشط",
	suspended: "موقوف",
	expired: "منتهي",
};

export const featureLabels: Record<keyof SalonDto["features"], string> = {
	booking: "الحجز",
	reminders: "التذكيرات",
	knowledgeFiles: "ملفات المعرفة",
};

export function limitLabel(limit: number | null): string {
	return limit === null ? "غير محدود" : limit.toLocaleString(NUMBER_LOCALE);
}

/** `YYYY-MM-DD` (Riyadh) shown as a readable Arabic date. */
export function dateLabel(date: string): string {
	return new Date(`${date}T12:00:00+03:00`).toLocaleDateString(DATE_LOCALE, {
		timeZone: "Asia/Riyadh",
		year: "numeric",
		month: "long",
		day: "numeric",
	});
}

/** `120 / 500`, or `120 / غير محدود`. */
export function usageLabel(used: number, limit: number | null): string {
	return `${used.toLocaleString(NUMBER_LOCALE)} / ${limitLabel(limit)}`;
}

/** Whether either monthly limit is used up (spec 003, FR-12). */
export function atLimit(usage: Usage, limits: SalonDto["limits"]): boolean {
	const full = (used: number, limit: number | null) =>
		limit !== null && used >= limit;
	return (
		full(usage.messages, limits.monthlyMessages) ||
		full(usage.conversations, limits.monthlyConversations)
	);
}
