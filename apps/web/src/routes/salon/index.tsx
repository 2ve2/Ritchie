import { createFileRoute, Link } from "@tanstack/react-router";
import { TriangleAlert } from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import {
	atLimit,
	dateLabel,
	featureLabels,
	usageLabel,
} from "@/lib/salon-labels";

export const Route = createFileRoute("/salon/")({
	loader: async () => {
		const res = await api.api.salon.$get();
		if (!res.ok) throw new Error("could not load salon");
		return res.json();
	},
	component: SalonHome,
});

function SalonHome() {
	const { salon, usage } = Route.useLoaderData();
	const full = atLimit(usage, salon.limits);
	const features = Object.entries(featureLabels) as [
		keyof typeof featureLabels,
		string,
	][];

	return (
		<div className="grid gap-4 sm:grid-cols-2">
			{full ? (
				<Alert variant="destructive" className="sm:col-span-2">
					<TriangleAlert />
					<AlertTitle>وصلت للحد الشهري</AlertTitle>
					<AlertDescription>
						المساعد متوقف عن الرد لبقية هذا الشهر. رسائل عملائك تنحفظ عادي، ورد
						عليهم من جوالك، أو تواصل مع إدارة المنصة لرفع الحد.
					</AlertDescription>
				</Alert>
			) : null}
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
					<CardTitle>استهلاك هذا الشهر</CardTitle>
				</CardHeader>
				<CardContent className="flex flex-col gap-2 text-sm">
					<span>
						ردود المساعد:{" "}
						{usageLabel(usage.messages, salon.limits.monthlyMessages)}
					</span>
					<span>
						العملاء اللي رد عليهم:{" "}
						{usageLabel(usage.conversations, salon.limits.monthlyConversations)}
					</span>
					<Link to="/salon/assistant" className="text-primary underline">
						إعدادات المساعد
					</Link>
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
