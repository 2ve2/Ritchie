import { describe, expect, test } from "bun:test";
import type { WAMessage } from "baileys";
import { toInbound } from "./inbound.ts";

const now = new Date("2027-01-01T00:00:00Z");
const customer = "966500000001@s.whatsapp.net";

function msg(
	overrides: Partial<WAMessage> & { message?: WAMessage["message"] },
) {
	return {
		key: { remoteJid: customer, fromMe: false, id: "MSG1" },
		pushName: "نورة",
		messageTimestamp: 1_798_761_600,
		message: { conversation: "السلام عليكم" },
		...overrides,
	} as WAMessage;
}

describe("toInbound keeps customers' private messages", () => {
	test("plain text", () => {
		expect(toInbound(msg({}), now)).toEqual({
			waMessageId: "MSG1",
			customerJid: customer,
			customerName: "نورة",
			kind: "text",
			body: "السلام عليكم",
			sentAt: new Date(1_798_761_600 * 1000),
			author: "customer",
		});
	});

	test("the salon's own message from its phone is kept as the salon's", () => {
		const own = toInbound(
			msg({ key: { remoteJid: customer, fromMe: true, id: "O" } }),
			now,
		);
		expect(own).toMatchObject({
			waMessageId: "O",
			customerJid: customer,
			customerName: null,
			author: "salon",
		});
	});

	test("extended text and image captions", () => {
		expect(
			toInbound(
				msg({ message: { extendedTextMessage: { text: "كم السعر؟" } } }),
				now,
			)?.body,
		).toBe("كم السعر؟");
		expect(
			toInbound(
				msg({ message: { imageMessage: { caption: "مثل هذا" } } }),
				now,
			),
		).toMatchObject({ kind: "image", body: "مثل هذا" });
	});

	test("voice notes and stickers keep only their kind", () => {
		expect(
			toInbound(msg({ message: { audioMessage: {} } }), now),
		).toMatchObject({
			kind: "audio",
			body: null,
		});
		expect(toInbound(msg({ message: { stickerMessage: {} } }), now)?.kind).toBe(
			"sticker",
		);
	});

	test("disappearing messages are unwrapped", () => {
		const wrapped = msg({
			message: { ephemeralMessage: { message: { conversation: "مرحبا" } } },
		});
		expect(toInbound(wrapped, now)?.body).toBe("مرحبا");
	});

	test("a LID sender is stored by phone number when WhatsApp gives it", () => {
		const lid = msg({
			key: {
				remoteJid: "123456789@lid",
				remoteJidAlt: customer,
				fromMe: false,
				id: "MSG2",
			},
		});
		expect(toInbound(lid, now)?.customerJid).toBe(customer);
		const lidOnly = msg({
			key: { remoteJid: "123456789@lid", fromMe: false, id: "MSG3" },
		});
		expect(toInbound(lidOnly, now)?.customerJid).toBe("123456789@lid");
	});

	test("a device suffix is dropped from the JID", () => {
		const fromDevice = msg({
			key: {
				remoteJid: "966500000001:12@s.whatsapp.net",
				fromMe: false,
				id: "X",
			},
		});
		expect(toInbound(fromDevice, now)?.customerJid).toBe(customer);
	});
});

describe("toInbound ignores everything else", () => {
	test.each([
		["group", { remoteJid: "1203630@g.us", fromMe: false, id: "G" }],
		["status", { remoteJid: "status@broadcast", fromMe: false, id: "S" }],
		[
			"broadcast list",
			{ remoteJid: "12345@broadcast", fromMe: false, id: "B" },
		],
		["channel", { remoteJid: "1203@newsletter", fromMe: false, id: "N" }],
		[
			"salon's own message in a group",
			{ remoteJid: "1203630@g.us", fromMe: true, id: "OG" },
		],
	])("%s", (_, key) => {
		expect(toInbound(msg({ key }), now)).toBeNull();
	});

	test("reactions and protocol messages", () => {
		expect(
			toInbound(msg({ message: { reactionMessage: { text: "👍" } } }), now),
		).toBeNull();
		expect(
			toInbound(msg({ message: { protocolMessage: {} } }), now),
		).toBeNull();
	});

	test("empty messages", () => {
		expect(toInbound(msg({ message: null }), now)).toBeNull();
	});
});
