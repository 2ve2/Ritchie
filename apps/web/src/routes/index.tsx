import { createFileRoute, redirect } from "@tanstack/react-router";
import { fetchMe, homeFor } from "@/lib/auth";

/** `/` sends people to their dashboard, or to the login page. */
export const Route = createFileRoute("/")({
	beforeLoad: async () => {
		const me = await fetchMe();
		throw redirect({ to: me ? homeFor(me.role) : "/login" });
	},
});
