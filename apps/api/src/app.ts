import { type Db, ping } from "@ritchie/db";
import { apiError } from "@ritchie/shared";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { logger } from "hono/logger";
import { LoginLimiter } from "./auth/login-limiter.ts";
import { LocalCalendar } from "./booking/local-calendar.ts";
import type { BookingProvider } from "./booking/provider.ts";
import { noReminders, type ReminderPort } from "./booking/reminders.ts";
import { SalonEvents } from "./events.ts";
import { authRoutes } from "./routes/auth.ts";
import { healthRoutes } from "./routes/health.ts";
import { ownerRoutes } from "./routes/owner.ts";
import { salonRoutes } from "./routes/salon.ts";
import { serveWeb } from "./web.ts";
import { noWhatsApp, type WhatsAppPort } from "./whatsapp/port.ts";

export type AppDeps = {
	db: Db;
	/** Defaults to `ping(db)`. Tests replace it to fake a down database. */
	checkDatabase?: () => Promise<void>;
	readyTimeoutMs?: number;
	/** Clock, so tests can move time. */
	now?: () => Date;
	limiter?: LoginLimiter;
	/** `Secure` session cookies. On in production. */
	secureCookies?: boolean;
	/** The WhatsApp manager; absent in tests that do not need it. */
	whatsapp?: WhatsAppPort;
	/** Live events for salon dashboards. */
	events?: SalonEvents;
	/** Where bookings live. Defaults to Ritchie's own calendar (spec 005). */
	bookings?: BookingProvider;
	/** The reminder scheduler (spec 006); absent in tests that do not need it. */
	reminders?: ReminderPort;
	/** Whether a Gemini key is configured, so the assistant can reply. */
	assistantAvailable?: boolean;
	/** Log one line per request. Off in tests. */
	logRequests?: boolean;
	/** Built web app to serve outside /api. Set in production only. */
	webDistDir?: string | undefined;
};

/** Builds the Hono app. Dependencies are passed in so tests can replace them. */
export function createApp({
	db,
	checkDatabase = () => ping(db),
	readyTimeoutMs,
	now = () => new Date(),
	limiter = new LoginLimiter(),
	secureCookies = false,
	whatsapp = noWhatsApp,
	assistantAvailable = false,
	events = new SalonEvents(),
	bookings = new LocalCalendar(db, { events, now }),
	reminders = noReminders,
	logRequests = false,
	webDistDir,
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

	return app
		.route("/api", healthRoutes({ checkDatabase, readyTimeoutMs }))
		.route("/api/auth", authRoutes({ db, now, limiter, secureCookies }))
		.route("/api/owner", ownerRoutes({ db, now, whatsapp, reminders }))
		.route(
			"/api/salon",
			salonRoutes({
				db,
				now,
				whatsapp,
				assistantAvailable,
				events,
				bookings,
				reminders,
			}),
		);
}

/** Route types for the web app's typed client (`hc<AppType>`). */
export type AppType = ReturnType<typeof createApp>;
