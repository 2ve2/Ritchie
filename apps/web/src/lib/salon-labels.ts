import type { SalonDto, SalonStatus } from "@ritchie/shared";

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
