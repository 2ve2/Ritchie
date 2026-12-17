import type { BookingAction, BookingActor } from "./bookings.ts";

/** Who wrote a message (spec 003): the customer, the assistant, or the salon from its own phone. */
export const messageAuthors = ["customer", "assistant", "salon"] as const;
export type MessageAuthor = (typeof messageAuthors)[number];

export const messageKinds = [
	"text",
	"image",
	"audio",
	"video",
	"document",
	"sticker",
	"other",
] as const;
export type MessageKind = (typeof messageKinds)[number];

/** Why the assistant handed a conversation to the salon (spec 004, FR-1). */
export const handoffReasons = [
	"unknown_answer",
	"human_requested",
	"booking",
	"complaint",
] as const;
export type HandoffReason = (typeof handoffReasons)[number];

/** Who answers a conversation right now (spec 004). */
export const conversationStates = [
	"assistant",
	"salon",
	"needs_reply",
] as const;
export type ConversationState = (typeof conversationStates)[number];

/**
 * Derived when read, so a handoff ends by itself once `pausedUntil` passes
 * (spec 004, FR-4) without anything running on a timer.
 */
export function conversationState(
	conversation: { pausedUntil: Date | null; needsReplySince: Date | null },
	now: Date,
): ConversationState {
	const paused =
		conversation.pausedUntil !== null &&
		conversation.pausedUntil.getTime() > now.getTime();
	if (!paused) return "assistant";
	return conversation.needsReplySince ? "needs_reply" : "salon";
}

/** Pushed to the salon's open dashboard (spec 004, FR-8, FR-9; spec 005, FR-11). */
export type SalonEvent =
	| {
			type: "booking";
			bookingId: string;
			action: BookingAction;
			by: BookingActor;
			/** The customer's name, or number when there is no name. */
			customer: string;
			serviceName: string;
			/** ISO instant of the (new) start. */
			startsAt: string;
	  }
	| { type: "conversation"; conversationId: string }
	| {
			type: "handoff";
			conversationId: string;
			/** The customer's name, or number when there is no name. */
			customer: string;
			reason: HandoffReason;
	  };

export type MessageDto = {
	id: string;
	author: MessageAuthor;
	kind: MessageKind;
	body: string | null;
	sentAt: string;
};

export type ConversationDto = {
	id: string;
	customerJid: string;
	customerName: string | null;
	/** Digits of the phone number, or null when WhatsApp gave only a private id. */
	phone: string | null;
	state: ConversationState;
	handoffReason: HandoffReason | null;
	lastMessageAt: string;
};

export type ConversationSummaryDto = ConversationDto & {
	lastMessage: Omit<MessageDto, "id"> | null;
};
