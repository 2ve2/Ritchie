import type {
	ConversationDto,
	ConversationState,
	HandoffReason,
	MessageKind,
	SalonEvent,
} from "@ritchie/shared";
import { useRouter } from "@tanstack/react-router";
import { useEffect } from "react";
import {
	bookingActionTitle,
	bookingWhenLabel,
	riyadhDate,
} from "@/lib/bookings";
import { DATE_LOCALE, NUMBER_LOCALE } from "@/lib/salon-labels";
import { formatPhone } from "@/lib/whatsapp";

export const stateLabel: Record<ConversationState, string> = {
	assistant: "مع المساعد",
	salon: "معك",
	needs_reply: "تحتاج رد",
};

export const reasonLabel: Record<HandoffReason, string> = {
	unknown_answer: "سؤال ما يعرف جوابه",
	human_requested: "طلب يكلم موظف",
	booking: "يبي يحجز",
	complaint: "شكوى أو زعلان",
};

export const kindLabel: Record<MessageKind, string> = {
	text: "رسالة",
	image: "صورة",
	audio: "رسالة صوتية",
	video: "فيديو",
	document: "ملف",
	sticker: "ملصق",
	other: "رسالة",
};

/** The customer's name, else their number, else a generic label. */
export function customerLabel(
	c: Pick<ConversationDto, "customerName" | "phone">,
): string {
	return c.customerName ?? (c.phone ? formatPhone(c.phone) : "عميل");
}

/** "قبل 5 دقائق", "أمس", or a date for older times. */
export function timeLabel(iso: string, now = new Date()): string {
	const then = new Date(iso);
	const minutes = Math.round((now.getTime() - then.getTime()) / 60_000);
	const relative = new Intl.RelativeTimeFormat(NUMBER_LOCALE, {
		numeric: "auto",
	});
	if (minutes < 1) return "الآن";
	if (minutes < 60) return relative.format(-minutes, "minute");
	const hours = Math.round(minutes / 60);
	if (hours < 24) return relative.format(-hours, "hour");
	const days = Math.round(hours / 24);
	if (days < 7) return relative.format(-days, "day");
	return then.toLocaleDateString(DATE_LOCALE, {
		timeZone: "Asia/Riyadh",
		day: "numeric",
		month: "long",
	});
}

/** "اليوم", "أمس", or the date, for separating a conversation's days. */
export function dayLabel(iso: string, now = new Date()): string {
	const day = (d: Date) =>
		d.toLocaleDateString("en-CA", { timeZone: "Asia/Riyadh" });
	const then = new Date(iso);
	if (day(then) === day(now)) return "اليوم";
	if (day(then) === day(new Date(now.getTime() - 86_400_000))) return "أمس";
	return then.toLocaleDateString(DATE_LOCALE, {
		timeZone: "Asia/Riyadh",
		weekday: "long",
		day: "numeric",
		month: "long",
	});
}

/** Clock time in Riyadh, e.g. "3:05 م". */
export function clockLabel(iso: string): string {
	return new Date(iso).toLocaleTimeString(DATE_LOCALE, {
		timeZone: "Asia/Riyadh",
		hour: "numeric",
		minute: "2-digit",
	});
}

/**
 * Keeps the salon dashboard live (spec 004, FR-8, FR-9; spec 005, FR-11):
 * every event from the server reloads the open page's data (batched), and a
 * handoff or a customer's booking change shows a browser notification when
 * the salon owner allowed them. No polling.
 */
export function useSalonEvents() {
	const router = useRouter();
	useEffect(() => {
		const source = new EventSource("/api/salon/events");
		let pending: ReturnType<typeof setTimeout> | undefined;
		const reload = () => {
			clearTimeout(pending);
			pending = setTimeout(() => void router.invalidate(), 300);
		};
		source.addEventListener("conversation", reload);
		source.addEventListener("handoff", (message: MessageEvent<string>) => {
			reload();
			const event = JSON.parse(message.data) as Extract<
				SalonEvent,
				{ type: "handoff" }
			>;
			notify(
				"محادثة تحتاج رد",
				`${event.customer}: ${reasonLabel[event.reason]}`,
				event.conversationId,
				() =>
					router.navigate({
						to: "/salon/conversations/$id",
						params: { id: event.conversationId },
					}),
			);
		});
		source.addEventListener("booking", (message: MessageEvent<string>) => {
			reload();
			const event = JSON.parse(message.data) as Extract<
				SalonEvent,
				{ type: "booking" }
			>;
			// The salon owner's own cancellations need no alert.
			if (event.by !== "customer") return;
			notify(
				bookingActionTitle[event.action],
				`${event.customer}: ${event.serviceName}، ${bookingWhenLabel(event.startsAt)}`,
				`${event.bookingId}-${event.action}`,
				() =>
					router.navigate({
						to: "/salon/bookings",
						search: { from: riyadhDate(event.startsAt) },
					}),
			);
		});
		return () => {
			clearTimeout(pending);
			source.close();
		};
	}, [router]);
}

function notify(title: string, body: string, tag: string, open: () => void) {
	if (typeof Notification === "undefined") return;
	if (Notification.permission !== "granted") return;
	const notification = new Notification(title, {
		body,
		tag,
		lang: "ar",
		dir: "rtl",
	});
	notification.onclick = () => {
		window.focus();
		open();
		notification.close();
	};
}
