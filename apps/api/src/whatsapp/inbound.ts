import {
	getContentType,
	isJidBroadcast,
	isJidGroup,
	isJidNewsletter,
	isLidUser,
	isPnUser,
	jidNormalizedUser,
	normalizeMessageContent,
	type proto,
	type WAMessage,
} from "baileys";

export type InboundKind =
	"text" | "image" | "audio" | "video" | "document" | "sticker" | "other";

export type Inbound = {
	waMessageId: string;
	/** The customer's phone JID when known, else their private (LID) JID. */
	customerJid: string;
	customerName: string | null;
	kind: InboundKind;
	body: string | null;
	sentAt: Date;
	/** The customer, or the salon writing from its own phone (spec 003, FR-7). */
	author: "customer" | "salon";
};

/** Message types that are not something a customer said. */
const IGNORED_TYPES = new Set<keyof proto.IMessage>([
	"protocolMessage",
	"reactionMessage",
	"senderKeyDistributionMessage",
	"pollUpdateMessage",
	"messageContextInfo",
]);

/**
 * Turns a Baileys message in a private chat into what we store, or null for
 * anything else (spec 002, FR-7): groups, status, broadcasts, and channels
 * are ignored. A message the salon sent from its own phone is kept with
 * author "salon" (spec 003, FR-7).
 */
export function toInbound(message: WAMessage, now: Date): Inbound | null {
	const { key } = message;
	if (!key.id) return null;

	const jid = customerJid(key.remoteJid, key.remoteJidAlt);
	if (!jid) return null;

	const content = normalizeMessageContent(message.message);
	const type = getContentType(content ?? undefined);
	if (!content || !type || IGNORED_TYPES.has(type)) return null;

	const { kind, body } = describe(type, content);
	return {
		waMessageId: key.id,
		customerJid: jid,
		// On the salon's own messages the push name is the salon's.
		customerName: key.fromMe ? null : message.pushName?.trim() || null,
		kind,
		body,
		sentAt: timestamp(message.messageTimestamp, now),
		author: key.fromMe ? "salon" : "customer",
	};
}

function customerJid(
	remoteJid: string | null | undefined,
	alt: string | null | undefined,
): string | null {
	if (!remoteJid) return null;
	if (
		isJidGroup(remoteJid) ||
		isJidBroadcast(remoteJid) ||
		isJidNewsletter(remoteJid)
	) {
		return null;
	}
	if (isPnUser(remoteJid)) return jidNormalizedUser(remoteJid);
	if (isLidUser(remoteJid)) {
		return jidNormalizedUser(alt && isPnUser(alt) ? alt : remoteJid);
	}
	return null;
}

function describe(
	type: keyof proto.IMessage,
	content: proto.IMessage,
): { kind: InboundKind; body: string | null } {
	switch (type) {
		case "conversation":
			return { kind: "text", body: content.conversation ?? null };
		case "extendedTextMessage":
			return { kind: "text", body: content.extendedTextMessage?.text ?? null };
		case "imageMessage":
			return { kind: "image", body: content.imageMessage?.caption ?? null };
		case "videoMessage":
			return { kind: "video", body: content.videoMessage?.caption ?? null };
		case "audioMessage":
			return { kind: "audio", body: null };
		case "documentMessage":
			return {
				kind: "document",
				body: content.documentMessage?.caption ?? null,
			};
		case "documentWithCaptionMessage":
			return {
				kind: "document",
				body:
					content.documentWithCaptionMessage?.message?.documentMessage
						?.caption ?? null,
			};
		case "stickerMessage":
			return { kind: "sticker", body: null };
		default:
			return { kind: "other", body: null };
	}
}

function timestamp(value: WAMessage["messageTimestamp"], fallback: Date): Date {
	if (value === null || value === undefined) return fallback;
	const seconds = typeof value === "number" ? value : Number(value.toString());
	return Number.isFinite(seconds) && seconds > 0
		? new Date(seconds * 1000)
		: fallback;
}
