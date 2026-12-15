import { Hono } from "hono";

export type HealthDeps = {
	/** Resolves when the database answers; rejects otherwise. */
	checkDatabase: () => Promise<void>;
	/** How long /ready waits for the database before reporting it down. */
	readyTimeoutMs?: number | undefined;
};

/**
 * /health: the process is up. Never touches the database, so container
 *          health checks do not wake Neon (NFR-6).
 * /ready:  the database is reachable. Only queries it when called.
 */
export function healthRoutes({
	checkDatabase,
	readyTimeoutMs = 3_000,
}: HealthDeps) {
	return new Hono()
		.get("/health", (c) => c.json({ status: "ok" } as const, 200))
		.get("/ready", async (c) => {
			try {
				await withTimeout(checkDatabase(), readyTimeoutMs);
				return c.json({ status: "ok", db: "up" } as const, 200);
			} catch (error) {
				console.warn(
					"readiness check failed:",
					error instanceof Error ? error.message : error,
				);
				return c.json({ status: "degraded", db: "down" } as const, 503);
			}
		});
}

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
	let timer: ReturnType<typeof setTimeout> | undefined;
	const timeout = new Promise<never>((_, reject) => {
		timer = setTimeout(() => reject(new Error(`timed out after ${ms}ms`)), ms);
	});
	try {
		return await Promise.race([promise, timeout]);
	} finally {
		clearTimeout(timer);
	}
}
