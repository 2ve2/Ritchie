import type { WhatsAppEvent, WhatsAppState } from "@ritchie/shared";
import type { SendLimits } from "./send-queue.ts";

/** What the HTTP routes need from the WhatsApp layer. `WhatsAppManager` implements it. */
export type WhatsAppPort = {
	state(salonId: string): WhatsAppState;
	subscribe(
		salonId: string,
		listener: (event: WhatsAppEvent) => void,
	): () => void;
	link(salonId: string): void;
	unlink(salonId: string): Promise<void>;
	stop(salonId: string): void;
	resume(salonId: string): void;
	setLimits(salonId: string, limits: SendLimits): void;
	/** Sends a text through the salon's queue and stores it (spec 002, FR-8). */
	send(salonId: string, jid: string, text: string): Promise<string>;
};

/** Used when the app runs without WhatsApp (most tests): nothing is linked. */
export const noWhatsApp: WhatsAppPort = {
	state: () => ({ status: "not_linked", phone: null }),
	subscribe: (_salonId, listener) => {
		listener({ type: "status", status: "not_linked", phone: null });
		return () => {};
	},
	link: () => {},
	unlink: async () => {},
	stop: () => {},
	resume: () => {},
	setLimits: () => {},
	send: async () => {
		throw new Error("WhatsApp is not linked");
	},
};
