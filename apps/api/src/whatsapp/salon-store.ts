import { Database } from "bun:sqlite";
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import {
	type AuthenticationCreds,
	type AuthenticationState,
	BufferJSON,
	initAuthCreds,
	proto,
	type SignalDataSet,
	type SignalDataTypeMap,
} from "baileys";

/**
 * One SQLite file per salon (spec 002, NFR-1/NFR-3) holding the WhatsApp
 * session (Baileys creds and signal keys) and the recent-send log used by the
 * per-minute cap. Kept off Neon because it changes constantly.
 */
export class SalonStore {
	readonly #db: Database;

	private constructor(path: string) {
		this.#db = new Database(path, { create: true });
		this.#db.exec(`
			PRAGMA journal_mode = WAL;
			PRAGMA synchronous = NORMAL;
			CREATE TABLE IF NOT EXISTS creds (key TEXT PRIMARY KEY, value TEXT NOT NULL);
			CREATE TABLE IF NOT EXISTS signal_keys (
				type TEXT NOT NULL, id TEXT NOT NULL, value TEXT NOT NULL,
				PRIMARY KEY (type, id)
			);
			CREATE TABLE IF NOT EXISTS send_log (sent_at INTEGER NOT NULL);
			CREATE INDEX IF NOT EXISTS send_log_sent_at ON send_log (sent_at);
		`);
	}

	static path(dir: string, salonId: string): string {
		return join(dir, `${salonId}.db`);
	}

	static open(dir: string, salonId: string): SalonStore {
		mkdirSync(dir, { recursive: true });
		return new SalonStore(SalonStore.path(dir, salonId));
	}

	/**
	 * Deletes the salon's file, its WAL companions, and any logged-out mark.
	 * Close the store first.
	 */
	static remove(dir: string, salonId: string): void {
		const base = SalonStore.path(dir, salonId);
		const mark = SalonStore.#loggedOutPath(dir, salonId);
		for (const file of [base, `${base}-wal`, `${base}-shm`, mark]) {
			rmSync(file, { force: true });
		}
	}

	/**
	 * Remembers that WhatsApp ended this salon's session (logged out from the
	 * phone), so it still shows as disconnected after a restart (spec 002,
	 * FR-5). `remove` clears it.
	 */
	static markLoggedOut(dir: string, salonId: string): void {
		mkdirSync(dir, { recursive: true });
		writeFileSync(SalonStore.#loggedOutPath(dir, salonId), "");
	}

	static wasLoggedOut(dir: string, salonId: string): boolean {
		return existsSync(SalonStore.#loggedOutPath(dir, salonId));
	}

	static #loggedOutPath(dir: string, salonId: string): string {
		return join(dir, `${salonId}.logged-out`);
	}

	/**
	 * Whether this salon has finished linking at least once. Baileys sets
	 * `creds.me` when a QR pairing succeeds; `creds.registered` is only set
	 * by the pairing-code flow, so it stays false for our salons.
	 */
	hasCreds(): boolean {
		return Boolean(this.#readCreds()?.me?.id);
	}

	/** Baileys auth state backed by this file. */
	authState(): { state: AuthenticationState; saveCreds: () => void } {
		const creds = this.#readCreds() ?? initAuthCreds();
		const db = this.#db;
		const select = db.query<{ value: string }, [string, string]>(
			"SELECT value FROM signal_keys WHERE type = ? AND id = ?",
		);
		const upsert = db.query(
			"INSERT INTO signal_keys (type, id, value) VALUES (?, ?, ?) ON CONFLICT (type, id) DO UPDATE SET value = excluded.value",
		);
		const remove = db.query(
			"DELETE FROM signal_keys WHERE type = ? AND id = ?",
		);

		// One transaction per set() call, so a multi-type update is all or nothing.
		const applySet = db.transaction((data: SignalDataSet) => {
			for (const type of Object.keys(data) as (keyof SignalDataTypeMap)[]) {
				for (const [id, value] of Object.entries(data[type] ?? {})) {
					if (value) upsert.run(type, id, encode(value));
					else remove.run(type, id);
				}
			}
		});

		return {
			state: {
				creds,
				keys: {
					get: (type, ids) => {
						const found: { [id: string]: SignalDataTypeMap[typeof type] } = {};
						for (const id of ids) {
							const row = select.get(type, id);
							if (!row) continue;
							let value = decode(row.value);
							if (type === "app-state-sync-key") {
								value = proto.Message.AppStateSyncKeyData.fromObject(
									value as Record<string, unknown>,
								);
							}
							found[id] = value as SignalDataTypeMap[typeof type];
						}
						return found;
					},
					set: (data) => applySet(data),
					clear: () => {
						db.exec("DELETE FROM signal_keys");
					},
				},
			},
			saveCreds: () => {
				db.query(
					"INSERT INTO creds (key, value) VALUES ('creds', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value",
				).run(encode(creds));
			},
		};
	}

	/** Records one sent message and forgets sends older than a minute. */
	recordSend(at: Date): void {
		const ms = at.getTime();
		this.#db.query("DELETE FROM send_log WHERE sent_at < ?").run(ms - 60_000);
		this.#db.query("INSERT INTO send_log (sent_at) VALUES (?)").run(ms);
	}

	/** Send times (ms) at or after `since`, oldest first. */
	sendsSince(since: Date): number[] {
		return this.#db
			.query<{ sent_at: number }, [number]>(
				"SELECT sent_at FROM send_log WHERE sent_at >= ? ORDER BY sent_at",
			)
			.all(since.getTime())
			.map((r) => r.sent_at);
	}

	close(): void {
		this.#db.close();
	}

	#readCreds(): AuthenticationCreds | null {
		const row = this.#db
			.query<{ value: string }, []>(
				"SELECT value FROM creds WHERE key = 'creds'",
			)
			.get();
		return row ? (decode(row.value) as AuthenticationCreds) : null;
	}
}

function encode(value: unknown): string {
	return JSON.stringify(value, BufferJSON.replacer);
}

function decode(text: string): unknown {
	return JSON.parse(text, BufferJSON.reviver);
}
