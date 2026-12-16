import type { UserFacingSocketConfig } from "baileys";

type ILogger = NonNullable<UserFacingSocketConfig["logger"]>;

const LEVELS = ["trace", "debug", "info", "warn", "error"] as const;
type Level = (typeof LEVELS)[number];

/**
 * Baileys expects a pino-style logger. This one prints warnings and errors
 * to the console with the salon id, and drops the rest: Baileys logs every
 * frame at debug, which would flood the server log.
 */
export function baileysLogger(
	bindings: Record<string, unknown> = {},
	level: Level = "warn",
): ILogger {
	const enabled = (l: Level) => LEVELS.indexOf(l) >= LEVELS.indexOf(level);
	const log =
		(l: Level, out: (...args: unknown[]) => void) =>
		(obj: unknown, msg?: string) => {
			if (!enabled(l)) return;
			out(`[whatsapp ${l}]`, bindings, msg ?? "", obj);
		};
	return {
		level,
		child: (more: Record<string, unknown>) =>
			baileysLogger({ ...bindings, ...more }, level),
		trace: log("trace", console.debug),
		debug: log("debug", console.debug),
		info: log("info", console.info),
		warn: log("warn", console.warn),
		error: log("error", console.error),
	};
}
