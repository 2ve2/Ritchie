import {
	createFileRoute,
	Link,
	Outlet,
	useLocation,
} from "@tanstack/react-router";
import {
	Bot,
	CalendarDays,
	House,
	MessagesSquare,
	Settings,
	Smartphone,
	TriangleAlert,
} from "lucide-react";
import { AppShell, type NavItem } from "@/components/app-shell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { api } from "@/lib/api";
import { requireRole } from "@/lib/auth";
import { useSalonEvents } from "@/lib/conversations";

export const Route = createFileRoute("/salon")({
	beforeLoad: async () => ({ me: await requireRole("salon") }),
	loader: async () => {
		const [whatsapp, waiting] = await Promise.all([
			api.api.salon.whatsapp.$get(),
			api.api.salon.conversations.$get({ query: { needsReply: "1" } }),
		]);
		return {
			whatsapp: whatsapp.ok ? (await whatsapp.json()).status : null,
			needsReply: waiting.ok ? (await waiting.json()).needsReply : 0,
		};
	},
	component: SalonLayout,
});

function SalonLayout() {
	const { me } = Route.useRouteContext();
	const { whatsapp, needsReply } = Route.useLoaderData();
	useSalonEvents();
	const { pathname } = useLocation();
	const showBanner =
		whatsapp === "disconnected" && pathname !== "/salon/whatsapp";

	return (
		<AppShell
			title={me.salon?.name ?? "ريتشي"}
			subtitle={me.salon?.name ?? "لوحة الصالون"}
			nav={[
				{ to: "/salon", label: "الرئيسية", icon: House },
				{
					to: "/salon/conversations",
					label: "المحادثات",
					icon: MessagesSquare,
					badge: needsReply,
					exact: false,
				},
				...(me.salon?.booking
					? [
							{
								to: "/salon/bookings",
								label: "الحجوزات",
								icon: CalendarDays,
							} satisfies NavItem,
						]
					: []),
				{ to: "/salon/assistant", label: "المساعد", icon: Bot },
				{ to: "/salon/whatsapp", label: "الواتساب", icon: Smartphone },
				{ to: "/salon/settings", label: "الإعدادات", icon: Settings },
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
