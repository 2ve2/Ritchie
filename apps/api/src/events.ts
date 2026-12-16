import type { SalonEvent } from "@ritchie/shared";

export type { SalonEvent };

/**
 * In-memory events for each salon's open dashboards (spec 004, FR-8).
 * Nothing is stored; a salon hears only its own events (NFR-3).
 */
export class SalonEvents {
	readonly #listeners = new Map<string, Set<(event: SalonEvent) => void>>();

	publish(salonId: string, event: SalonEvent): void {
		for (const listener of this.#listeners.get(salonId) ?? []) {
			try {
				listener(event);
			} catch {
				// A broken stream must not stop the others.
			}
		}
	}

	subscribe(salonId: string, listener: (event: SalonEvent) => void) {
		const set = this.#listeners.get(salonId) ?? new Set();
		set.add(listener);
		this.#listeners.set(salonId, set);
		return () => {
			set.delete(listener);
			if (set.size === 0) this.#listeners.delete(salonId);
		};
	}
}
