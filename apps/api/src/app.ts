import { apiError } from "@ritchie/shared";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { logger } from "hono/logger";
import { type HealthDeps, healthRoutes } from "./routes/health.ts";
import { serveWeb } from "./web.ts";

export type AppDeps = HealthDeps & {
	/** Log one line per request. Off in tests. */
	logRequests?: boolean;
	/** Built web app to serve outside /api. Set in production only. */
	webDistDir?: string | undefined;
};

/** Builds the Hono app. Dependencies are passed in so tests can replace them. */
export function createApp({
	logRequests = false,
	webDistDir,
	...deps
}: AppDeps) {
	const app = new Hono();

	if (logRequests) app.use(logger());
	if (webDistDir) app.use(serveWeb(webDistDir));

	app.onError((error, c) => {
		if (error instanceof HTTPException) {
			return c.json(apiError("http_error", error.message), error.status);
		}
		console.error(error);
		return c.json(apiError("internal_error", "Something went wrong."), 500);
	});

	app.notFound((c) => c.json(apiError("not_found", "Not found."), 404));

	return app.route("/api", healthRoutes(deps));
}

/** Route types for the web app's typed client (`hc<AppType>`). */
export type AppType = ReturnType<typeof createApp>;
