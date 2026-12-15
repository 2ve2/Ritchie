import { createRootRoute, Outlet } from "@tanstack/react-router";

export const Route = createRootRoute({
	component: () => (
		<main className="min-h-dvh bg-background text-foreground">
			<Outlet />
		</main>
	),
});
