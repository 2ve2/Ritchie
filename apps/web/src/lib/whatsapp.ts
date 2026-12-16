import type {
	WhatsAppEvent,
	WhatsAppState,
	WhatsAppStatus,
} from "@ritchie/shared";
import { useEffect, useState } from "react";

export const whatsappStatusLabel: Record<WhatsAppStatus, string> = {
	not_linked: "غير مربوط",
	linking: "بانتظار الربط",
	connected: "متصل",
	disconnected: "مفصول",
};

/** `966500000000` → `+966 50 000 0000`, readable left to right. */
export function formatPhone(phone: string | null): string {
	if (!phone) return "";
	const m = /^966(\d{2})(\d{3})(\d{4})$/.exec(phone);
	return m ? `+966 ${m[1]} ${m[2]} ${m[3]}` : `+${phone}`;
}

/**
 * Live WhatsApp status and QR code for the logged-in salon, pushed by the
 * server while the page is open (spec 002, NFR-2). No polling.
 */
export function useWhatsAppEvents(initial: WhatsAppState) {
	const [state, setState] = useState<WhatsAppState>(initial);
	const [qr, setQr] = useState<string | null>(null);

	useEffect(() => {
		const source = new EventSource("/api/salon/whatsapp/events");
		const onEvent = (message: MessageEvent<string>) => {
			const event = JSON.parse(message.data) as WhatsAppEvent;
			if (event.type === "qr") {
				setQr(event.qr);
			} else {
				setState({ status: event.status, phone: event.phone });
				if (event.status !== "linking") setQr(null);
			}
		};
		source.addEventListener("status", onEvent);
		source.addEventListener("qr", onEvent);
		return () => source.close();
	}, []);

	return { state, qr };
}
