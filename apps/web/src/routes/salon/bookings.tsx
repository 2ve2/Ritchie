import type { BookingDto } from "@ritchie/shared";
import {
	createFileRoute,
	Link,
	useNavigate,
	useRouter,
} from "@tanstack/react-router";
import { cn } from "cn";
import {
	BellOff,
	BellRing,
	CalendarCheck,
	CalendarX2,
	ChevronLeft,
	ChevronRight,
	CircleCheck,
	Lock,
	MessageCircle,
	TriangleAlert,
} from "lucide-react";
import { useState } from "react";
import { PageHeader } from "@/components/app-shell";
import { NotificationsButton } from "@/components/notifications-button";
import { DatePicker } from "@/components/pickers";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
	AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/api";
import {
	bookingClock,
	cancelledByLabel,
	relativeDayLabel,
	riyadhDate,
	shiftDate,
	weekdayDateLabel,
} from "@/lib/bookings";
import { NUMBER_LOCALE } from "@/lib/salon-labels";
import { formatPhone } from "@/lib/whatsapp";

/** Numbers as "+966 55 100 0003"; names as they are. */
const customerText = (customer: string) =>
	customer.startsWith("+") ? formatPhone(customer.slice(1)) : customer;

/** Numbers read left to right even inside Arabic text. */
const customerDir = (customer: string) =>
	customer.startsWith("+") ? "ltr" : undefined;

const DAYS = 7;
const DATE = /^\d{4}-\d{2}-\d{2}$/;

export const Route = createFileRoute("/salon/bookings")({
	validateSearch: (search): { from?: string } =>
		typeof search.from === "string" && DATE.test(search.from)
			? { from: search.from }
			: {},
	loaderDeps: ({ search }) => ({ from: search.from }),
	loader: async ({ deps, context }) => {
		// Without the platform owner's permission the page explains instead.
		if (!context.me.salon?.booking) return { locked: true as const };
		const from = deps.from ?? riyadhDate();
		const [list, assistant] = await Promise.all([
			api.api.salon.bookings.$get({ query: { from, days: DAYS } }),
			api.api.salon.assistant.$get(),
		]);
		if (!list.ok || !assistant.ok) throw new Error("could not load bookings");
		return {
			locked: false as const,
			from,
			bookings: (await list.json()).bookings,
			enabled: (await assistant.json()).assistant.booking.enabled,
		};
	},
	component: BookingsPage,
});

function BookingsPage() {
	const data = Route.useLoaderData();
	if (data.locked) {
		return (
			<>
				<PageHeader title="الحجوزات" />
				<div className="flex flex-col items-center gap-3 py-16 text-center">
					<span className="flex size-12 items-center justify-center rounded-2xl bg-muted text-muted-foreground">
						<Lock className="size-6" />
					</span>
					<p className="font-medium">الحجز غير مفعّل في اشتراكك</p>
					<p className="max-w-sm text-muted-foreground text-sm">
						تواصل مع إدارة المنصة لتفعيله، وبعدها يحجز المساعد مواعيد عملائك
						بنفسه.
					</p>
				</div>
			</>
		);
	}
	return <Agenda {...data} />;
}

type Notice = { tone: "success" | "warning"; text: string } | null;

function Agenda({
	from,
	bookings,
	enabled,
}: {
	from: string;
	bookings: BookingDto[];
	enabled: boolean;
}) {
	const navigate = useNavigate({ from: "/salon/bookings" });
	const today = riyadhDate();
	const [notice, setNotice] = useState<Notice>(null);
	const go = (date: string) =>
		navigate({ search: date === today ? {} : { from: date } });

	const days = Array.from({ length: DAYS }, (_, i) => {
		const date = shiftDate(from, i);
		return {
			date,
			items: bookings.filter((b) => riyadhDate(b.startsAt) === date),
		};
	});
	const confirmed = bookings.filter((b) => b.status === "confirmed").length;

	return (
		<div className="flex flex-col gap-4">
			<PageHeader
				title="الحجوزات"
				description="المواعيد اللي حجزها المساعد لعملائك، وتتحدث لحالها."
				actions={<NotificationsButton />}
			/>

			{enabled ? null : (
				<Alert>
					<TriangleAlert />
					<AlertTitle>الحجز مطفي</AlertTitle>
					<AlertDescription>
						المساعد يحوّل طلبات الحجز لك بدل ما يحجز.{" "}
						<Link to="/salon/assistant" className="font-medium underline">
							شغّله من صفحة المساعد
						</Link>
					</AlertDescription>
				</Alert>
			)}

			{notice ? (
				<Alert
					role="status"
					variant={notice.tone === "warning" ? "destructive" : "default"}
				>
					{notice.tone === "warning" ? <TriangleAlert /> : <CircleCheck />}
					<AlertDescription>{notice.text}</AlertDescription>
				</Alert>
			) : null}

			<div className="flex flex-wrap items-center gap-2">
				<Button
					variant="outline"
					size="icon"
					aria-label="الأسبوع السابق"
					onClick={() => go(shiftDate(from, -DAYS))}
				>
					<ChevronRight />
				</Button>
				<div className="w-56">
					<DatePicker
						key={from}
						id="from"
						name="from"
						defaultValue={from}
						onChange={go}
					/>
				</div>
				<Button
					variant="outline"
					size="icon"
					aria-label="الأسبوع التالي"
					onClick={() => go(shiftDate(from, DAYS))}
				>
					<ChevronLeft />
				</Button>
				{from === today ? null : (
					<Button variant="ghost" onClick={() => go(today)}>
						اليوم
					</Button>
				)}
				<span className="ms-auto text-muted-foreground text-sm">
					المؤكدة في هذي الأيام: {confirmed.toLocaleString(NUMBER_LOCALE)}
				</span>
			</div>

			{bookings.length === 0 ? (
				<div className="flex flex-col items-center gap-2 py-16 text-center">
					<CalendarCheck className="size-8 text-muted-foreground" />
					<p className="text-muted-foreground text-sm">
						ما فيه حجوزات في هذي الأيام.
						{enabled ? " أول ما يحجز عميل من الواتساب بيظهر هنا." : null}
					</p>
				</div>
			) : (
				<div className="flex flex-col gap-3">
					{days.map(({ date, items }) =>
						items.length === 0 ? (
							<p
								key={date}
								className="flex items-center gap-2 px-1 text-muted-foreground text-sm"
							>
								<span className="font-medium">
									{relativeDayLabel(date, today) ?? weekdayDateLabel(date)}
								</span>
								<span aria-hidden>·</span>
								<span>لا حجوزات</span>
							</p>
						) : (
							<section key={date} aria-labelledby={`day-${date}`}>
								<h2
									id={`day-${date}`}
									className="mb-2 flex items-baseline gap-2 px-1"
								>
									<span className="font-semibold">
										{relativeDayLabel(date, today) ?? weekdayDateLabel(date)}
									</span>
									{relativeDayLabel(date, today) ? (
										<span className="text-muted-foreground text-sm">
											{weekdayDateLabel(date)}
										</span>
									) : null}
								</h2>
								<Card className="gap-0 divide-y overflow-hidden p-0">
									{items.map((b) => (
										<BookingRow key={b.id} booking={b} onDone={setNotice} />
									))}
								</Card>
							</section>
						),
					)}
				</div>
			)}
		</div>
	);
}

/** Whether the customer got their reminder (spec 006, FR-9). */
function ReminderBadge({ state }: { state: BookingDto["reminder"] }) {
	if (state === "sent") {
		return (
			<Badge variant="success">
				<BellRing />
				تم التذكير
			</Badge>
		);
	}
	if (state === "failed") {
		return (
			<Badge variant="outline" className="text-muted-foreground">
				<BellOff />
				لم يُرسل التذكير
			</Badge>
		);
	}
	return null;
}

function BookingRow({
	booking: b,
	onDone,
}: {
	booking: BookingDto;
	onDone: (notice: Notice) => void;
}) {
	const cancelled = b.status === "cancelled";
	const past = new Date(b.startsAt).getTime() <= Date.now();
	return (
		<div
			className={cn(
				"flex items-center gap-3 px-4 py-3",
				(cancelled || past) && "bg-muted/30",
			)}
		>
			<div
				className={cn(
					"flex w-[4.75rem] shrink-0 flex-col items-center rounded-lg bg-secondary py-1.5 text-center",
					(cancelled || past) && "bg-muted",
				)}
			>
				<span
					className={cn(
						"whitespace-nowrap font-semibold text-primary text-sm",
						(cancelled || past) && "text-muted-foreground",
						cancelled && "line-through",
					)}
				>
					{bookingClock(b.startsAt)}
				</span>
				<span className="text-muted-foreground text-xs">
					{b.durationMinutes.toLocaleString(NUMBER_LOCALE)} د
				</span>
			</div>
			<div className="flex min-w-0 flex-1 flex-col gap-0.5">
				<div className="flex flex-wrap items-center gap-x-2 gap-y-1">
					<span
						className={cn(
							"truncate font-medium",
							cancelled && "text-muted-foreground line-through",
						)}
					>
						{b.serviceName}
					</span>
					{cancelled && b.cancelledBy ? (
						<Badge variant="destructive">
							{cancelledByLabel[b.cancelledBy]}
						</Badge>
					) : past ? (
						<Badge variant="secondary">انتهى وقته</Badge>
					) : null}
					{cancelled ? null : <ReminderBadge state={b.reminder} />}
				</div>
				<div className="flex min-w-0 items-center gap-1.5 text-muted-foreground text-sm">
					{b.conversationId ? (
						<Link
							to="/salon/conversations/$id"
							params={{ id: b.conversationId }}
							className="flex min-w-0 items-center gap-1 hover:text-primary"
						>
							<MessageCircle className="size-3.5 shrink-0" />
							<bdi dir={customerDir(b.customer)} className="truncate">
								{customerText(b.customer)}
							</bdi>
						</Link>
					) : (
						<bdi dir={customerDir(b.customer)} className="truncate">
							{customerText(b.customer)}
						</bdi>
					)}
					<span aria-hidden>·</span>
					<span className="shrink-0">
						{b.priceSar.toLocaleString(NUMBER_LOCALE)} ريال
					</span>
				</div>
			</div>
			{cancelled || past ? null : <CancelButton booking={b} onDone={onDone} />}
		</div>
	);
}

/** The salon cancels; the customer is told on WhatsApp (spec 005, FR-10). */
function CancelButton({
	booking,
	onDone,
}: {
	booking: BookingDto;
	onDone: (notice: Notice) => void;
}) {
	const router = useRouter();
	const [busy, setBusy] = useState(false);
	async function cancel() {
		setBusy(true);
		const res = await api.api.salon.bookings[":id"].cancel.$post({
			param: { id: booking.id },
		});
		setBusy(false);
		if (!res.ok) {
			onDone({
				tone: "warning",
				text: "ما قدرنا نلغي الحجز. يمكن انلغى أو بدأ وقته. حدّث الصفحة وجرب مرة ثانية.",
			});
		} else {
			const { notified } = await res.json();
			onDone(
				notified
					? {
							tone: "success",
							text: `انلغى حجز ${customerText(booking.customer)}، وبيوصله تنبيه بالواتساب.`,
						}
					: {
							tone: "warning",
							text: `انلغى حجز ${customerText(booking.customer)}، لكن الواتساب مفصول فما وصله تنبيه. بلّغه بنفسك.`,
						},
			);
		}
		await router.invalidate();
	}
	return (
		<AlertDialog>
			<AlertDialogTrigger asChild>
				<Button
					variant="ghost"
					size="sm"
					disabled={busy}
					aria-label={`إلغاء حجز ${customerText(booking.customer)}، ${bookingClock(booking.startsAt)}`}
					className="shrink-0 text-muted-foreground hover:bg-destructive/10 hover:text-destructive"
				>
					<CalendarX2 />
					<span className="hidden sm:inline">إلغاء</span>
				</Button>
			</AlertDialogTrigger>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>
						إلغاء حجز{" "}
						<bdi dir={customerDir(booking.customer)}>
							{customerText(booking.customer)}
						</bdi>
						؟
					</AlertDialogTitle>
					<AlertDialogDescription>
						{booking.serviceName}،{" "}
						{weekdayDateLabel(riyadhDate(booking.startsAt))} الساعة{" "}
						{bookingClock(booking.startsAt)}. بيوصل العميل رسالة واتساب إن
						الموعد انلغى.
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>رجوع</AlertDialogCancel>
					<AlertDialogAction variant="destructive" onClick={cancel}>
						إلغاء الحجز
					</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
