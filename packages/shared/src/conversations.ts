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
