import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";

export const Route = createFileRoute("/salon")({
	beforeLoad: async () => ({ me: await requireRole("salon") }),
	component: SalonLayout,
});

function SalonLayout() {
	const { me } = Route.useRouteContext();
	return (
		<AppShell
			title={me.salon?.name ?? "ريتشي"}
			nav={[
				{ to: "/salon", label: "الرئيسية" },
				{ to: "/salon/settings", label: "الإعدادات" },
			]}
		>
			<Outlet />
		</AppShell>
	);
}
