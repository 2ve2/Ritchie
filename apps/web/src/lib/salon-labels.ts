import type { SalonDto, SalonStatus, Usage } from "@ritchie/shared";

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
	return limit === null ? "غير محدود" : limit.toLocaleString("ar-SA");
}

/** `YYYY-MM-DD` (Riyadh) shown as a readable Arabic date. */
export function dateLabel(date: string): string {
	return new Date(`${date}T12:00:00+03:00`).toLocaleDateString(
		"ar-SA-u-ca-gregory",
		{
			timeZone: "Asia/Riyadh",
			year: "numeric",
			month: "long",
			day: "numeric",
		},
	);
}

/** `120 / 500`, or `120 / غير محدود`. */
export function usageLabel(used: number, limit: number | null): string {
	return `${used.toLocaleString("ar-SA")} / ${limitLabel(limit)}`;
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
