import { createFileRoute, Link } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/api";
import { dateLabel, limitLabel, statusLabel } from "@/lib/salon-labels";
import { whatsappStatusLabel } from "@/lib/whatsapp";

export const Route = createFileRoute("/owner/")({
	loader: async () => {
		const res = await api.api.owner.salons.$get();
		if (!res.ok) throw new Error("could not load salons");
		return (await res.json()).salons;
	},
	component: SalonsPage,
});

function SalonsPage() {
	const salons = Route.useLoaderData();

	if (salons.length === 0) {
		return (
			<div className="flex flex-col items-center gap-4 py-16 text-center">
				<p className="text-muted-foreground">لا يوجد صالونات بعد.</p>
				<Button asChild>
					<Link to="/owner/salons/new">أضف أول صالون</Link>
				</Button>
			</div>
		);
	}

	return (
		<Table>
			<TableHeader>
				<TableRow>
					<TableHead>الصالون</TableHead>
					<TableHead>اسم المستخدم</TableHead>
					<TableHead>الحالة</TableHead>
					<TableHead>الواتساب</TableHead>
					<TableHead>ينتهي الاشتراك</TableHead>
					<TableHead>الرسائل شهرياً</TableHead>
				</TableRow>
			</TableHeader>
			<TableBody>
				{salons.map((salon) => (
					<TableRow key={salon.id}>
						<TableCell>
							<Link
								to="/owner/salons/$id"
								params={{ id: salon.id }}
								className="font-medium hover:underline"
							>
								{salon.name}
							</Link>
						</TableCell>
						<TableCell dir="ltr" className="text-end">
							{salon.ownerUsername}
						</TableCell>
						<TableCell>
							<Badge
								variant={salon.status === "active" ? "default" : "secondary"}
							>
								{statusLabel[salon.status]}
							</Badge>
						</TableCell>
						<TableCell>
							<Badge
								variant={
									salon.whatsapp === "connected"
										? "default"
										: salon.whatsapp === "disconnected"
											? "destructive"
											: "outline"
								}
							>
								{whatsappStatusLabel[salon.whatsapp]}
							</Badge>
						</TableCell>
						<TableCell>{dateLabel(salon.subscriptionEndsOn)}</TableCell>
						<TableCell>{limitLabel(salon.limits.monthlyMessages)}</TableCell>
					</TableRow>
				))}
			</TableBody>
		</Table>
	);
}
