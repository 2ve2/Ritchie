import { createFileRoute, useRouter } from "@tanstack/react-router";
import { RefreshCw } from "lucide-react";
import { useEffect } from "react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { api } from "@/lib/api";
import { DATE_LOCALE } from "@/lib/salon-labels";

type Status = { api: boolean; db: boolean; checkedAt: Date };

/**
 * Asks the API whether it and the database are up. Runs on load, on
 * "refresh", and when the tab regains focus, never on a timer, so an open
 * tab does not keep Neon awake (NFR-6).
 */
async function loadStatus(): Promise<Status> {
	const checkedAt = new Date();
	try {
		const health = await api.api.health.$get();
		if (!health.ok) return { api: false, db: false, checkedAt };
		const { status } = await health.json();

		const ready = await api.api.ready.$get();
		const { db } = await ready.json();
		return { api: status === "ok", db: db === "up", checkedAt };
	} catch {
		return { api: false, db: false, checkedAt };
	}
}

export const Route = createFileRoute("/status")({
	loader: loadStatus,
	component: StatusPage,
});

function StatusPage() {
	const status = Route.useLoaderData();
	const router = useRouter();
	const refresh = () => router.invalidate();

	useEffect(() => {
		window.addEventListener("focus", refresh);
		return () => window.removeEventListener("focus", refresh);
	});

	return (
		<div className="mx-auto flex max-w-md flex-col gap-6 px-4 py-16">
			<Card>
				<CardHeader>
					<CardTitle>ريتشي</CardTitle>
					<CardDescription>حالة النظام</CardDescription>
				</CardHeader>
				<CardContent className="flex flex-col gap-3">
					<StatusRow label="الخادم" up={status.api} />
					<StatusRow label="قاعدة البيانات" up={status.db} />
					<div className="flex items-center justify-between pt-2 text-muted-foreground text-sm">
						<span>
							آخر فحص: {status.checkedAt.toLocaleTimeString(DATE_LOCALE)}
						</span>
						<Button variant="outline" size="sm" onClick={refresh}>
							<RefreshCw />
							تحديث
						</Button>
					</div>
				</CardContent>
			</Card>
		</div>
	);
}

function StatusRow({ label, up }: { label: string; up: boolean }) {
	return (
		<div className="flex items-center justify-between">
			<span>{label}</span>
			<Badge variant={up ? "default" : "destructive"}>
				{up ? "يعمل" : "متوقف"}
			</Badge>
		</div>
	);
}
