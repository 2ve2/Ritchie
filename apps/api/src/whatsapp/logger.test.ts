import { afterEach, expect, spyOn, test } from "bun:test";
import { baileysLogger } from "./logger.ts";

const spies: { mockRestore(): void }[] = [];
afterEach(() => {
	for (const s of spies.splice(0)) s.mockRestore();
});

function captureErrors() {
	const lines: string[] = [];
	const spy = spyOn(console, "error").mockImplementation((...args) => {
		lines.push(args.map((a) => JSON.stringify(a)).join(" "));
	});
	spies.push(spy);
	return lines;
}

test("customer numbers never reach the server log", () => {
	const lines = captureErrors();
	const logger = baileysLogger({ salonId: "salon-1" });

	logger.error(
		{
			key: { remoteJid: "966500000001@s.whatsapp.net" },
			sender: "966500000001@s.whatsapp.net",
			author: "123456789012345@lid",
			err: new Error("Bad MAC for 966500000001:3@s.whatsapp.net"),
		},
		"failed to decrypt message",
	);

	const out = lines.join("\n");
	expect(out).toContain("salon-1");
	expect(out).toContain("failed to decrypt message");
	expect(out).toContain("Bad MAC");
	expect(out).not.toContain("966500000001");
	expect(out).not.toContain("123456789012345");
});

test("levels below the threshold are dropped", () => {
	const lines = captureErrors();
	const debug = spyOn(console, "debug").mockImplementation(() => {});
	spies.push(debug);
	const logger = baileysLogger();
	logger.debug({}, "frame");
	logger.error({}, "boom");
	expect(debug).not.toHaveBeenCalled();
	expect(lines).toHaveLength(1);
});
