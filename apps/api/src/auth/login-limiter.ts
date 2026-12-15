export const MAX_FAILURES = 5;
export const WINDOW_MS = 15 * 60 * 1000;

/**
 * Locks a username for 15 minutes after 5 failed logins within 15 minutes
 * (spec 001, NFR-2). In memory: one server, and a restart clearing it is fine.
 */
export class LoginLimiter {
	readonly #failures = new Map<string, number[]>();
	readonly #lockedUntil = new Map<string, number>();

	isLocked(username: string, now: Date): boolean {
		const until = this.#lockedUntil.get(username);
		if (until === undefined) return false;
		if (now.getTime() < until) return true;
		this.#lockedUntil.delete(username);
		return false;
	}

	recordFailure(username: string, now: Date): void {
		const t = now.getTime();
		const recent = (this.#failures.get(username) ?? []).filter(
			(at) => t - at < WINDOW_MS,
		);
		recent.push(t);
		if (recent.length >= MAX_FAILURES) {
			this.#lockedUntil.set(username, t + WINDOW_MS);
			this.#failures.delete(username);
		} else {
			this.#failures.set(username, recent);
		}
	}

	recordSuccess(username: string): void {
		this.#failures.delete(username);
	}
}
