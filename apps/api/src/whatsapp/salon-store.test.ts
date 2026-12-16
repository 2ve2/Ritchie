import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { proto } from "baileys";
import { SalonStore } from "./salon-store.ts";

let dir: string;
const salonId = "11111111-1111-4111-8111-111111111111";

beforeEach(() => {
	dir = mkdtempSync(join(tmpdir(), "ritchie-wa-"));
});
afterEach(() => rmSync(dir, { recursive: true, force: true }));

describe("auth state", () => {
	test("creds survive closing and reopening, Buffers included", () => {
		const store = SalonStore.open(dir, salonId);
		const { state, saveCreds } = store.authState();
		expect(store.hasCreds()).toBe(false);
		state.creds.me = { id: "966500000001:3@s.whatsapp.net", name: "" };
		saveCreds();
		const identity = Buffer.from(state.creds.signedIdentityKey.public);
		store.close();

		const again = SalonStore.open(dir, salonId);
		expect(again.hasCreds()).toBe(true);
		const reloaded = again.authState().state.creds;
		expect(Buffer.isBuffer(reloaded.signedIdentityKey.public)).toBe(true);
		expect(
			Buffer.from(reloaded.signedIdentityKey.public).equals(identity),
		).toBe(true);
		again.close();
	});

	test("keys are set, read, and deleted per type and id", async () => {
		const store = SalonStore.open(dir, salonId);
		const { keys } = store.authState().state;
		await keys.set({
			session: { a: Buffer.from([1, 2, 3]), b: Buffer.from([4]) },
			"sender-key-memory": { group: { someone: true } },
		});

		const sessions = await keys.get("session", ["a", "b", "missing"]);
		expect(Object.keys(sessions).sort()).toEqual(["a", "b"]);
		expect(Buffer.from(sessions.a ?? []).equals(Buffer.from([1, 2, 3]))).toBe(
			true,
		);

		await keys.set({ session: { a: null } });
		expect(Object.keys(await keys.get("session", ["a", "b"]))).toEqual(["b"]);
		expect(await keys.get("sender-key-memory", ["group"])).toEqual({
			group: { someone: true },
		});
		store.close();
	});

	test("app state sync keys come back as protobuf messages", async () => {
		const store = SalonStore.open(dir, salonId);
		const { keys } = store.authState().state;
		await keys.set({
			"app-state-sync-key": {
				k1: proto.Message.AppStateSyncKeyData.fromObject({
					keyData: Buffer.from([9, 9]),
				}),
			},
		});
		const { k1 } = await keys.get("app-state-sync-key", ["k1"]);
		expect(k1).toBeInstanceOf(proto.Message.AppStateSyncKeyData);
		store.close();
	});
});

describe("send log", () => {
	test("counts sends inside the window and prunes older ones", () => {
		const store = SalonStore.open(dir, salonId);
		const t0 = new Date("2027-01-01T00:00:00Z").getTime();
		store.recordSend(new Date(t0));
		store.recordSend(new Date(t0 + 30_000));
		store.recordSend(new Date(t0 + 70_000)); // prunes t0
		expect(store.sendsSince(new Date(t0))).toEqual([t0 + 30_000, t0 + 70_000]);
		expect(store.sendsSince(new Date(t0 + 40_000))).toEqual([t0 + 70_000]);
		store.close();
	});
});

test("remove deletes the salon's files", () => {
	const store = SalonStore.open(dir, salonId);
	store.authState().saveCreds();
	store.close();
	expect(existsSync(SalonStore.path(dir, salonId))).toBe(true);
	SalonStore.remove(dir, salonId);
	expect(existsSync(SalonStore.path(dir, salonId))).toBe(false);
});
