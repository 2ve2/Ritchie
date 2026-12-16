/** A salon's WhatsApp connection status (spec 002, FR-5). */
export const whatsappStatuses = [
	"not_linked",
	"linking",
	"connected",
	"disconnected",
] as const;
export type WhatsAppStatus = (typeof whatsappStatuses)[number];

export type WhatsAppState = { status: WhatsAppStatus; phone: string | null };

/** Pushed to the salon dashboard over server-sent events. */
export type WhatsAppEvent =
	({ type: "status" } & WhatsAppState) | { type: "qr"; qr: string };
