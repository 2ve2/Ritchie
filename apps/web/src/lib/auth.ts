import type { UserRole } from "@ritchie/shared";
import { redirect } from "@tanstack/react-router";
import { api } from "./api";
import { readError } from "./errors";

export type Me = {
	id: string;
	username: string;
	role: UserRole;
	salon: {
		id: string;
		name: string;
		booking: boolean;
		reminders: boolean;
	} | null;
};

/** The logged-in user, or null. Redirects to the login page with a notice when the salon is inactive. */
export async function fetchMe(): Promise<Me | null> {
	const res = await api.api.auth.me.$get();
	if (res.ok) return (await res.json()).user;
	if ((await readError(res)).code === "account_inactive") {
		throw redirect({ to: "/login", search: { inactive: true } });
	}
	return null;
}

export function homeFor(role: UserRole): "/owner" | "/salon" {
	return role === "owner" ? "/owner" : "/salon";
}

/** Route guard: the user must be logged in with `role`, else redirect. */
export async function requireRole(role: UserRole): Promise<Me> {
	const me = await fetchMe();
	if (!me) throw redirect({ to: "/login" });
	if (me.role !== role) throw redirect({ to: homeFor(me.role) });
	return me;
}

export async function logout(): Promise<void> {
	await api.api.auth.logout.$post();
}
