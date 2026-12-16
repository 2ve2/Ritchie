import { createFileRoute, Outlet } from "@tanstack/react-router";
import { Plus, Store } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { requireRole } from "@/lib/auth";

export const Route = createFileRoute("/owner")({
	beforeLoad: async () => ({ me: await requireRole("owner") }),
	component: () => (
		<AppShell
			title="إدارة المنصة"
			subtitle="إدارة المنصة"
			nav={[
				{ to: "/owner", label: "الصالونات", icon: Store },
				{ to: "/owner/salons/new", label: "صالون جديد", icon: Plus },
			]}
		>
			<Outlet />
		</AppShell>
	),
});
