import { createFileRoute } from "@tanstack/react-router";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import { dateLabel, featureLabels, limitLabel } from "@/lib/salon-labels";

export const Route = createFileRoute("/salon/")({
	loader: async () => {
		const res = await api.api.salon.$get();
		if (!res.ok) throw new Error("could not load salon");
		return (await res.json()).salon;
	},
	component: SalonHome,
});

function SalonHome() {
	const salon = Route.useLoaderData();
	const features = Object.entries(featureLabels) as [
		keyof typeof featureLabels,
		string,
	][];

	return (
		<div className="grid gap-4 sm:grid-cols-2">
			<Card>
				<CardHeader>
					<CardTitle>الاشتراك</CardTitle>
				</CardHeader>
				<CardContent className="text-sm">
					ينتهي في {dateLabel(salon.subscriptionEndsOn)}
				</CardContent>
			</Card>
			<Card>
				<CardHeader>
					<CardTitle>الحدود الشهرية</CardTitle>
				</CardHeader>
				<CardContent className="flex flex-col gap-2 text-sm">
					<span>الرسائل: {limitLabel(salon.limits.monthlyMessages)}</span>
					<span>
						المحادثات: {limitLabel(salon.limits.monthlyConversations)}
					</span>
				</CardContent>
			</Card>
			<Card className="sm:col-span-2">
				<CardHeader>
					<CardTitle>الميزات</CardTitle>
				</CardHeader>
				<CardContent className="flex flex-wrap gap-2">
					{features.map(([key, label]) => (
						<Badge
							key={key}
							variant={salon.features[key] ? "default" : "outline"}
						>
							{label}
							{salon.features[key] ? "" : " — غير مفعّلة"}
						</Badge>
					))}
				</CardContent>
			</Card>
		</div>
	);
}
