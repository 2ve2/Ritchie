import { neonConfig, Pool } from "@neondatabase/serverless";
import { sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "./schema.ts";

/**
 * Idle connections close after this long, so Neon can scale to zero (NFR-6).
 * Nothing in this module pings the database or keeps connections warm.
 */
export const DEFAULT_IDLE_TIMEOUT_MS = 5_000;

export type DbOptions = {
	/** Postgres connection string. On Neon, the pooled or direct URL from the console. */
	url: string;
	/**
	 * `host:port` of the local Neon proxy from compose.yaml, for example
	 * `db.localtest.me:4444`. Leave unset when talking to Neon.
	 */
	localProxy?: string | undefined;
	idleTimeoutMs?: number | undefined;
};

/**
 * Creates a Drizzle client over Neon's serverless driver in WebSocket mode.
 * WebSocket mode (a `Pool`) supports interactive transactions; HTTP mode does not.
 */
export function createDb({
	url,
	localProxy,
	idleTimeoutMs = DEFAULT_IDLE_TIMEOUT_MS,
}: DbOptions) {
	if (localProxy) useLocalProxy(localProxy);

	const pool = new Pool({
		connectionString: url,
		idleTimeoutMillis: idleTimeoutMs,
	});
	// An idle client can fail (for example when Neon suspends). Without a
	// listener, that error would crash the process.
	pool.on("error", (error: Error) => {
		console.error("database pool error:", error.message);
	});

	return drizzle({ client: pool, schema, casing: "snake_case" });
}

export type Db = ReturnType<typeof createDb>;

/** Runs `select 1`. Throws when the database is unreachable. */
export async function ping(db: Db): Promise<void> {
	await db.execute(sql`select 1`);
}

/** Closes every connection in the pool. */
export async function closeDb(db: Db): Promise<void> {
	await db.$client.end();
}

/**
 * Points the driver at the local Neon proxy instead of Neon's servers.
 * `neonConfig` is global, so one process talks either to Neon or to the proxy.
 */
function useLocalProxy(proxy: string): void {
	neonConfig.wsProxy = () => `${proxy}/v1`;
	neonConfig.useSecureWebSocket = false;
	neonConfig.pipelineTLS = false;
	neonConfig.pipelineConnect = false;
}
