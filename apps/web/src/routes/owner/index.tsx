import { createFileRoute, Link } from "@tanstack/react-router";
import { cn } from "cn";
import {
	Bot,
	CalendarCheck,
	CircleCheck,
	Hand,
	Plus,
	Store,
} from "lucide-react";
import { PageHeader } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import {
	Table,
	TableBody,
	TableCell,
	TableHead,
	TableHeader,
	TableRow,
} from "@/components/ui/table";
import { api } from "@/lib/api";
import {
	dateLabel,
	NUMBER_LOCALE,
	statusLabel,
	usageLabel,
} from "@/lib/salon-labels";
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

	const sum = (pick: (s: (typeof salons)[number]) => number) =>
		salons.reduce((total, salon) => total + pick(salon), 0);
	const stats = [
		{ label: "الصالونات", value: salons.length, icon: Store },
		{
			label: "نشطة",
			value: salons.filter((s) => s.status === "active").length,
			icon: CircleCheck,
		},
		{ label: "ردود الشهر", value: sum((s) => s.usage.messages), icon: Bot },
		{ label: "تحويلات الشهر", value: sum((s) => s.handoffs), icon: Hand },
		{
			label: "حجوزات الشهر",
			value: sum((s) => s.bookings),
			icon: CalendarCheck,
		},
	];

	return (
		<>
			<PageHeader
				title="الصالونات"
				description="كل الصالونات المشتركة، واستهلاكها هذا الشهر."
				actions={
					<Button asChild>
						<Link to="/owner/salons/new">
							<Plus />
							صالون جديد
						</Link>
					</Button>
				}
			/>
			<div className="mb-6 grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-5">
				{stats.map((stat, i) => (
					<Card
						key={stat.label}
						// Five cards: the last spans the row on phones, so none sits alone.
						className={cn(
							"py-5",
							i === stats.length - 1 && "col-span-2 lg:col-span-1",
						)}
					>
						<CardContent className="flex items-center justify-between gap-2 px-4 xl:px-5">
							<div className="flex flex-col gap-1">
								<span className="text-muted-foreground text-sm">
									{stat.label}
								</span>
								<span className="font-bold text-3xl tracking-tight">
									{stat.value.toLocaleString(NUMBER_LOCALE)}
								</span>
							</div>
							<span className="flex size-10 items-center justify-center rounded-xl bg-secondary text-primary">
								<stat.icon className="size-5" />
							</span>
						</CardContent>
					</Card>
				))}
			</div>
			{/* Phones: one card per salon instead of a wide table. */}
			<div className="flex flex-col gap-3 md:hidden">
				{salons.map((salon) => (
					<Link
						key={salon.id}
						to="/owner/salons/$id"
						params={{ id: salon.id }}
						className="rounded-xl border bg-card p-4 shadow-xs"
					>
						<div className="flex items-center gap-3">
							<span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-secondary font-semibold text-primary">
								{salon.name.replace(/^صالون\s+/, "").charAt(0)}
							</span>
							<div className="flex min-w-0 flex-1 flex-col">
								<span className="truncate font-medium">{salon.name}</span>
								<bdi
									dir="ltr"
									className="self-start text-muted-foreground text-xs"
								>
									{salon.ownerUsername}
								</bdi>
							</div>
							<Badge
								variant={salon.status === "active" ? "success" : "secondary"}
							>
								{statusLabel[salon.status]}
							</Badge>
						</div>
						<dl className="mt-4 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
							<dt className="text-muted-foreground">الواتساب</dt>
							<dd>{whatsappStatusLabel[salon.whatsapp]}</dd>
							<dt className="text-muted-foreground">ينتهي الاشتراك</dt>
							<dd>{dateLabel(salon.subscriptionEndsOn)}</dd>
							<dt className="text-muted-foreground">ردود هذا الشهر</dt>
							<dd>
								<UsageCell
									used={salon.usage.messages}
									limit={salon.limits.monthlyMessages}
								/>
							</dd>
							<dt className="text-muted-foreground">تحويلات هذا الشهر</dt>
							<dd>{salon.handoffs.toLocaleString(NUMBER_LOCALE)}</dd>
							<dt className="text-muted-foreground">حجوزات هذا الشهر</dt>
							<dd>{salon.bookings.toLocaleString(NUMBER_LOCALE)}</dd>
						</dl>
					</Link>
				))}
			</div>

			<Card className="hidden overflow-hidden py-0 md:block">
				<Table>
					<TableHeader className="bg-muted/50">
						<TableRow>
							<TableHead>الصالون</TableHead>
							<TableHead>اسم المستخدم</TableHead>
							<TableHead>الحالة</TableHead>
							<TableHead>الواتساب</TableHead>
							<TableHead>ينتهي الاشتراك</TableHead>
							<TableHead>ردود هذا الشهر</TableHead>
							<TableHead>محادثات هذا الشهر</TableHead>
							<TableHead>تحويلات هذا الشهر</TableHead>
							<TableHead>حجوزات هذا الشهر</TableHead>
						</TableRow>
					</TableHeader>
					<TableBody>
						{salons.map((salon) => (
							<TableRow key={salon.id}>
								<TableCell>
									<Link
										to="/owner/salons/$id"
										params={{ id: salon.id }}
										className="flex items-center gap-3 font-medium hover:text-primary"
									>
										<span className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-secondary font-semibold text-primary text-sm">
											{salon.name.replace(/^صالون\s+/, "").charAt(0)}
										</span>
										{salon.name}
									</Link>
								</TableCell>
								<TableCell dir="ltr" className="text-end">
									{salon.ownerUsername}
								</TableCell>
								<TableCell>
									<Badge
										variant={
											salon.status === "active" ? "success" : "secondary"
										}
									>
										{statusLabel[salon.status]}
									</Badge>
								</TableCell>
								<TableCell>
									<Badge
										variant={
											salon.whatsapp === "connected"
												? "success"
												: salon.whatsapp === "disconnected"
													? "destructive"
													: "outline"
										}
									>
										{whatsappStatusLabel[salon.whatsapp]}
									</Badge>
								</TableCell>
								<TableCell>{dateLabel(salon.subscriptionEndsOn)}</TableCell>
								<TableCell>
									<UsageCell
										used={salon.usage.messages}
										limit={salon.limits.monthlyMessages}
									/>
								</TableCell>
								<TableCell>
									<UsageCell
										used={salon.usage.conversations}
										limit={salon.limits.monthlyConversations}
									/>
								</TableCell>
								<TableCell>
									{salon.handoffs.toLocaleString(NUMBER_LOCALE)}
								</TableCell>
								<TableCell>
									{salon.bookings.toLocaleString(NUMBER_LOCALE)}
								</TableCell>
							</TableRow>
						))}
					</TableBody>
				</Table>
			</Card>
		</>
	);
}

/** This month's usage against the limit; red at the limit (spec 003, FR-12). */
function UsageCell({ used, limit }: { used: number; limit: number | null }) {
	const full = limit !== null && used >= limit;
	return (
		<span className={full ? "font-medium text-destructive" : undefined}>
			{usageLabel(used, limit)}
			{full ? " — وصل الحد" : null}
		</span>
	);
}
