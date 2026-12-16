import {
	createFileRoute,
	Link,
	Outlet,
	useLocation,
} from "@tanstack/react-router";
import { TriangleAlert } from "lucide-react";
import { AppShell } from "@/components/app-shell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { api } from "@/lib/api";
import { requireRole } from "@/lib/auth";

export const Route = createFileRoute("/salon")({
	beforeLoad: async () => ({ me: await requireRole("salon") }),
	loader: async () => {
		const res = await api.api.salon.whatsapp.$get();
		return res.ok ? (await res.json()).status : null;
	},
	component: SalonLayout,
});

function SalonLayout() {
	const { me } = Route.useRouteContext();
	const whatsapp = Route.useLoaderData();
	const { pathname } = useLocation();
	const showBanner =
		whatsapp === "disconnected" && pathname !== "/salon/whatsapp";

	return (
		<AppShell
			title={me.salon?.name ?? "ريتشي"}
			nav={[
				{ to: "/salon", label: "الرئيسية" },
				{ to: "/salon/assistant", label: "المساعد" },
				{ to: "/salon/whatsapp", label: "الواتساب" },
				{ to: "/salon/settings", label: "الإعدادات" },
			]}
		>
			{showBanner ? (
				<Alert variant="destructive" className="mb-6">
					<TriangleAlert />
					<AlertTitle>الواتساب مفصول</AlertTitle>
					<AlertDescription>
						المساعد لا يرد على عملائك الآن.{" "}
						<Link to="/salon/whatsapp" className="font-medium underline">
							اربطه من جديد
						</Link>
					</AlertDescription>
				</Alert>
			) : null}
			<Outlet />
		</AppShell>
	);
}
