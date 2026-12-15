import { stat } from "node:fs/promises";
import { extname, join, resolve, sep } from "node:path";
import type { MiddlewareHandler } from "hono";

const IMMUTABLE = "public, max-age=31536000, immutable";
const REVALIDATE = "no-cache";

/**
 * Serves the built web app (apps/web/dist) in production, so one server
 * handles both the API and the dashboards (spec 000, FR-9).
 *
 *   /api/*            → passed on to the API routes
 *   existing file     → that file; hashed /assets/* cached for a year
 *   path with an ext  → passed on (a missing asset is a 404, not the app)
 *   anything else     → index.html, so client-side routes like /settings work
 */
export function serveWeb(distDir: string): MiddlewareHandler {
	const root = resolve(distDir);
	const indexHtml = join(root, "index.html");

	return async (c, next) => {
		const { method, path } = c.req;
		if (method !== "GET" && method !== "HEAD") return next();
		if (path === "/api" || path.startsWith("/api/")) return next();

		const relative = safeDecode(path).replace(/^\/+/, "");
		const file = resolve(root, relative);
		if (file !== root && !file.startsWith(root + sep)) return next();

		if (relative !== "" && (await isFile(file))) {
			const cache = relative.startsWith("assets/") ? IMMUTABLE : REVALIDATE;
			return new Response(Bun.file(file), {
				headers: { "cache-control": cache },
			});
		}

		if (extname(relative) !== "") return next();

		return new Response(Bun.file(indexHtml), {
			headers: {
				"content-type": "text/html; charset=utf-8",
				"cache-control": REVALIDATE,
			},
		});
	};
}

function safeDecode(path: string): string {
	try {
		return decodeURIComponent(path);
	} catch {
		return path;
	}
}

async function isFile(path: string): Promise<boolean> {
	try {
		return (await stat(path)).isFile();
	} catch {
		return false;
	}
}
