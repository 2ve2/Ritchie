import { createFileRoute, Outlet } from "@tanstack/react-router";
import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";

export const Route = createFileRoute("/owner")({
	beforeLoad: async () => ({ me: await requireRole("owner") }),
	component: () => (
		<AppShell
			title="ريتشي — إدارة المنصة"
			nav={[
				{ to: "/owner", label: "الصالونات" },
				{ to: "/owner/salons/new", label: "صالون جديد" },
			]}
		>
			<Outlet />
		</AppShell>
	),
});
