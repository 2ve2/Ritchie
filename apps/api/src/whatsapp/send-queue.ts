export type SendLimits = {
	minDelayMs: number;
	maxDelayMs: number;
	maxPerMinute: number;
};

export type SendQueueDeps = {
	now: () => Date;
	sleep: (ms: number) => Promise<void>;
	/** Returns a number in [0, 1). */
	random: () => number;
	limits: () => Promise<SendLimits>;
	/** Times (ms) of sends in the last minute, oldest first. */
	recentSends: (since: Date) => number[];
	recordSend: (at: Date) => void;
	typing: (jid: string, on: boolean) => Promise<void>;
	/** Sends the text and returns WhatsApp's message id. */
	sendText: (jid: string, text: string) => Promise<string>;
};

type Job = {
	jid: string;
	text: string;
	resolve: (id: string) => void;
	reject: (error: unknown) => void;
};

const MINUTE = 60_000;

/**
 * Sends one salon's messages one at a time, the way a person would
 * (spec 002, FR-8): wait while the per-minute cap is used up, show "typing…",
 * pause a random time inside the salon's delay range, then send.
 */
export class SendQueue {
	readonly #deps: SendQueueDeps;
	readonly #jobs: Job[] = [];
	#running = false;

	constructor(deps: SendQueueDeps) {
		this.#deps = deps;
	}

	send(jid: string, text: string): Promise<string> {
		return new Promise((resolve, reject) => {
			this.#jobs.push({ jid, text, resolve, reject });
			if (!this.#running) void this.#drain();
		});
	}

	get pending(): number {
		return this.#jobs.length;
	}

	async #drain(): Promise<void> {
		this.#running = true;
		try {
			for (let job = this.#jobs.shift(); job; job = this.#jobs.shift()) {
				try {
					job.resolve(await this.#sendOne(job));
				} catch (error) {
					job.reject(error);
				}
			}
		} finally {
			this.#running = false;
		}
	}

	async #sendOne({ jid, text }: Job): Promise<string> {
		const { now, sleep, random, recentSends, recordSend, typing, sendText } =
			this.#deps;
		const limits = await this.#deps.limits();

		// Wait until a send leaves the one-minute window.
		for (;;) {
			const at = now().getTime();
			const recent = recentSends(new Date(at - MINUTE + 1));
			if (recent.length < limits.maxPerMinute) break;
			const oldest = recent[0] ?? at;
			await sleep(Math.max(1, oldest + MINUTE - at));
		}

		const span = Math.max(0, limits.maxDelayMs - limits.minDelayMs);
		const delay = limits.minDelayMs + Math.floor(random() * (span + 1));
		await typing(jid, true).catch(() => {});
		await sleep(delay);
		try {
			const id = await sendText(jid, text);
			recordSend(now());
			return id;
		} finally {
			await typing(jid, false).catch(() => {});
		}
	}
}
