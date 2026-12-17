import { createFileRoute, getRouteApi, Link } from "@tanstack/react-router";
import { cn } from "cn";
import {
	ArrowLeft,
	Bot,
	CalendarCheck,
	CalendarClock,
	Circle,
	CircleCheck,
	Lock,
	MessagesSquare,
	Sparkles,
	TriangleAlert,
	Users,
} from "lucide-react";
import type { ReactNode } from "react";
import { PageHeader } from "@/components/app-shell";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import {
	atLimit,
	dateLabel,
	featureLabels,
	limitLabel,
	NUMBER_LOCALE,
} from "@/lib/salon-labels";

const layout = getRouteApi("/salon");

export const Route = createFileRoute("/salon/")({
	loader: async () => {
		const [home, assistant] = await Promise.all([
			api.api.salon.$get(),
			api.api.salon.assistant.$get(),
		]);
		if (!home.ok || !assistant.ok) throw new Error("could not load salon");
		return { ...(await home.json()), ...(await assistant.json()) };
	},
	component: SalonHome,
});

const DAY = 24 * 60 * 60 * 1000;

function SalonHome() {
	const { salon, usage, assistant, bookingsToday } = Route.useLoaderData();
	const { whatsapp, needsReply } = layout.useLoaderData();
	const full = atLimit(usage, salon.limits);
	const booking = salon.features.booking;
	const top = booking ? "lg:col-span-3" : undefined;
	const bottom = booking ? "lg:col-span-2" : undefined;
	const daysLeft = Math.max(
		0,
		Math.ceil(
			(new Date(`${salon.subscriptionEndsOn}T23:59:59+03:00`).getTime() -
				Date.now()) /
				DAY,
		),
	);

	const steps = [
		{
			done: whatsapp === "connected",
			label: "اربط رقم الواتساب",
			to: "/salon/whatsapp" as const,
		},
		{
			done: assistant.services.length > 0,
			label: "أضف خدماتك وأسعارك",
			to: "/salon/assistant" as const,
		},
		{
			done: Object.keys(assistant.hours).length > 0,
			label: "حدد أوقات العمل",
			to: "/salon/assistant" as const,
		},
		{
			done: assistant.enabled,
			label: "شغّل المساعد",
			to: "/salon/assistant" as const,
		},
	];
	const remaining = steps.filter((s) => !s.done).length;

	return (
		<div className="flex flex-col gap-6">
			<PageHeader
				title={`أهلاً، ${salon.name}`}
				description={
					assistant.enabled && whatsapp === "connected"
						? "مساعدك شغال ويرد على عملائك الحين."
						: "هذي نظرة سريعة على صالونك."
				}
			/>

			{full ? (
				<Alert variant="destructive">
					<TriangleAlert />
					<AlertTitle>وصلت للحد الشهري</AlertTitle>
					<AlertDescription>
						المساعد متوقف عن الرد لبقية هذا الشهر. رسائل عملائك تنحفظ عادي، ورد
						عليهم من جوالك، أو تواصل مع إدارة المنصة لرفع الحد.
					</AlertDescription>
				</Alert>
			) : null}

			<div
				className={cn(
					"grid grid-cols-2 gap-3 sm:gap-4",
					// With booking: today's two actions on top, the three numbers below.
					booking ? "lg:grid-cols-6" : "xl:grid-cols-4",
				)}
			>
				{booking ? (
					<StatCard
						icon={CalendarCheck}
						label="حجوزات اليوم"
						value={bookingsToday.toLocaleString(NUMBER_LOCALE)}
						className={top}
						footer={
							<Link
								to="/salon/bookings"
								className="flex items-center gap-1 font-medium text-primary"
							>
								افتح الحجوزات
								<ArrowLeft className="size-3.5" />
							</Link>
						}
					/>
				) : null}
				<StatCard
					icon={MessagesSquare}
					label="تحتاج رد"
					className={top}
					value={needsReply.toLocaleString(NUMBER_LOCALE)}
					tone={needsReply > 0 ? "alert" : "default"}
					footer={
						<Link
							to="/salon/conversations"
							search={{ filter: "needs_reply" }}
							className="flex items-center gap-1 font-medium text-primary"
						>
							افتح المحادثات
							<ArrowLeft className="size-3.5" />
						</Link>
					}
				/>
				<StatCard
					icon={Bot}
					label="ردود المساعد هذا الشهر"
					className={bottom}
					value={usage.messages.toLocaleString(NUMBER_LOCALE)}
					footer={
						<Meter used={usage.messages} limit={salon.limits.monthlyMessages} />
					}
				/>
				<StatCard
					icon={Users}
					label="عملاء رد عليهم"
					className={bottom}
					value={usage.conversations.toLocaleString(NUMBER_LOCALE)}
					footer={
						<Meter
							used={usage.conversations}
							limit={salon.limits.monthlyConversations}
						/>
					}
				/>
				<StatCard
					icon={CalendarClock}
					label="باقي على الاشتراك"
					className={cn(bottom, booking && "col-span-2")}
					value={`${daysLeft.toLocaleString(NUMBER_LOCALE)} يوم`}
					tone={daysLeft <= 7 ? "alert" : "default"}
					footer={
						<span className="text-muted-foreground">
							ينتهي {dateLabel(salon.subscriptionEndsOn)}
						</span>
					}
				/>
			</div>

			<div className="grid gap-4 lg:grid-cols-[1.4fr_1fr]">
				<Card>
					<CardHeader>
						<CardTitle className="flex items-center gap-2">
							<Sparkles className="size-5 text-primary" />
							{remaining === 0 ? "صالونك جاهز" : "جهّز مساعدك"}
						</CardTitle>
						<p className="text-muted-foreground text-sm">
							{remaining === 0
								? "كل الخطوات مكتملة. المساعد يرد على عملائك."
								: `باقي ${remaining.toLocaleString(NUMBER_LOCALE)} من ${steps.length.toLocaleString(NUMBER_LOCALE)} خطوات.`}
						</p>
					</CardHeader>
					<CardContent className="flex flex-col gap-1">
						{steps.map((step) => (
							<Link
								key={step.label}
								to={step.to}
								className="flex items-center gap-3 rounded-lg px-2 py-2.5 hover:bg-muted"
							>
								{step.done ? (
									<CircleCheck className="size-5 text-success" />
								) : (
									<Circle className="size-5 text-muted-foreground/50" />
								)}
								<span
									className={cn(
										"flex-1 text-sm",
										step.done && "text-muted-foreground line-through",
									)}
								>
									{step.label}
								</span>
								{step.done ? null : (
									<ArrowLeft className="size-4 text-muted-foreground" />
								)}
							</Link>
						))}
					</CardContent>
				</Card>

				<Card>
					<CardHeader>
						<CardTitle>ميزات اشتراكك</CardTitle>
					</CardHeader>
					<CardContent className="flex flex-col gap-3">
						{(Object.keys(featureLabels) as (keyof typeof featureLabels)[]).map(
							(key) => (
								<div
									key={key}
									className="flex items-center justify-between text-sm"
								>
									<span>{featureLabels[key]}</span>
									{salon.features[key] ? (
										<span className="flex items-center gap-1 rounded-full bg-success/10 px-2.5 py-0.5 font-medium text-success text-xs">
											<CircleCheck className="size-3.5" />
											مفعّلة
										</span>
									) : (
										<span className="flex items-center gap-1 rounded-full bg-muted px-2.5 py-0.5 text-muted-foreground text-xs">
											<Lock className="size-3.5" />
											قريباً
										</span>
									)}
								</div>
							),
						)}
					</CardContent>
				</Card>
			</div>
		</div>
	);
}

function StatCard({
	icon: Icon,
	label,
	value,
	footer,
	tone = "default",
	className,
}: {
	icon: typeof Bot;
	label: string;
	value: string;
	footer: ReactNode;
	tone?: "default" | "alert";
	className?: string | undefined;
}) {
	return (
		<Card className={cn("gap-3 py-4 sm:py-5", className)}>
			<CardContent className="flex flex-col gap-3 px-4 sm:px-5">
				<div className="flex items-start justify-between gap-2">
					<span className="text-muted-foreground text-xs sm:text-sm">
						{label}
					</span>
					<span
						className={cn(
							"flex size-8 shrink-0 items-center justify-center rounded-xl sm:size-9",
							tone === "alert"
								? "bg-destructive/10 text-destructive"
								: "bg-secondary text-primary",
						)}
					>
						<Icon className="size-[18px]" />
					</span>
				</div>
				<span
					className={cn(
						"font-bold text-2xl tracking-tight sm:text-3xl",
						tone === "alert" && "text-destructive",
					)}
				>
					{value}
				</span>
				<div className="text-xs">{footer}</div>
			</CardContent>
		</Card>
	);
}

/** Usage against a monthly limit, as a bar. */
function Meter({ used, limit }: { used: number; limit: number | null }) {
	if (limit === null) {
		return <span className="text-muted-foreground">بدون حد</span>;
	}
	const share = limit === 0 ? 1 : Math.min(1, used / limit);
	return (
		<div className="flex flex-col gap-1.5">
			<div className="h-1.5 overflow-hidden rounded-full bg-muted">
				<div
					className={cn(
						"h-full rounded-full",
						share >= 1
							? "bg-destructive"
							: share >= 0.8
								? "bg-brand-accent"
								: "bg-primary",
					)}
					style={{ width: `${Math.max(share * 100, 2)}%` }}
				/>
			</div>
			<span className="text-muted-foreground">من {limitLabel(limit)}</span>
		</div>
	);
}
