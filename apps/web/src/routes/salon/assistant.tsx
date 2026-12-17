import {
	type AssistantSettings,
	assistantSettingsSchema,
	type Service,
	type Weekday,
	weekdays,
} from "@ritchie/shared";
import { createFileRoute } from "@tanstack/react-router";
import { cn } from "cn";
import {
	Bot,
	CircleCheck,
	Clock,
	Hand,
	MapPin,
	NotebookPen,
	Plus,
	Scissors,
	Trash2,
	TriangleAlert,
} from "lucide-react";
import type * as React from "react";
import { type FormEvent, useState } from "react";
import { Field, FormError, PageHeader } from "@/components/app-shell";
import { TimeSelect } from "@/components/pickers";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { api } from "@/lib/api";
import { readError } from "@/lib/errors";
import { NUMBER_LOCALE } from "@/lib/salon-labels";

export const Route = createFileRoute("/salon/assistant")({
	loader: async () => {
		const res = await api.api.salon.assistant.$get();
		if (!res.ok) throw new Error("could not load the assistant");
		return res.json();
	},
	component: AssistantPage,
});

const dayNames: Record<Weekday, string> = {
	sun: "الأحد",
	mon: "الاثنين",
	tue: "الثلاثاء",
	wed: "الأربعاء",
	thu: "الخميس",
	fri: "الجمعة",
	sat: "السبت",
};

type DayChoice = "unset" | "open" | "closed";

const dayChoices: { value: DayChoice; label: string }[] = [
	{ value: "open", label: "مفتوح" },
	{ value: "closed", label: "مغلق" },
	{ value: "unset", label: "غير محدد" },
];

// NaN until the owner types a price, so an empty price cannot pass as 0.
const emptyService: Service = {
	name: "",
	priceSar: Number.NaN,
	durationMinutes: null,
	maxAtOnce: null,
	note: "",
};

function AssistantPage() {
	const loaded = Route.useLoaderData();
	const [settings, setSettings] = useState<AssistantSettings>(loaded.assistant);
	const [saving, setSaving] = useState(false);
	const [error, setError] = useState<string | null>(null);
	const [saved, setSaved] = useState(false);

	const update = (change: Partial<AssistantSettings>) => {
		setSaved(false);
		setSettings((current) => ({ ...current, ...change }));
	};

	const setService = (index: number, change: Partial<Service>) =>
		update({
			services: settings.services.map((s, i) =>
				i === index ? { ...s, ...change } : s,
			),
		});

	const setDay = (day: Weekday, choice: DayChoice) => {
		const hours = { ...settings.hours };
		if (choice === "unset") delete hours[day];
		else if (choice === "closed") hours[day] = null;
		else hours[day] = hours[day] ?? { open: "10:00", close: "22:00" };
		update({ hours });
	};

	async function onSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const parsed = assistantSettingsSchema.safeParse(settings);
		if (!parsed.success) {
			setError(
				"تحقق من البيانات: كل خدمة تحتاج اسم وسعر، وأوقات العمل بصيغة صحيحة، ورابط الخريطة يبدأ بـ https.",
			);
			return;
		}
		setSaving(true);
		const res = await api.api.salon.assistant.$put({ json: parsed.data });
		setSaving(false);
		if (!res.ok) {
			setError((await readError(res)).message);
			return;
		}
		setError(null);
		setSaved(true);
		setSettings((await res.json()).assistant);
	}

	return (
		<form onSubmit={onSubmit} className="flex max-w-2xl flex-col gap-6">
			<PageHeader
				title="المساعد"
				description="كل اللي يعرفه المساعد عن صالونك. كل ما كانت المعلومات أوضح، كانت ردوده أدق."
			/>

			{loaded.available ? null : (
				<Alert variant="destructive">
					<TriangleAlert />
					<AlertTitle>المساعد غير متاح حالياً</AlertTitle>
					<AlertDescription>
						المنصة لم تفعّل الردود الذكية بعد، فلن يرد المساعد على أحد حتى لو
						شغّلته. تواصل مع إدارة المنصة.
					</AlertDescription>
				</Alert>
			)}

			<Card
				className={cn(
					"overflow-hidden border-0 py-0 shadow-sm transition-colors",
					settings.enabled
						? "bg-gradient-to-l from-primary to-brand-accent text-primary-foreground"
						: "bg-card ring-1 ring-border",
				)}
			>
				<CardContent className="flex items-center gap-4 px-5 py-5">
					<span
						className={cn(
							"flex size-12 shrink-0 items-center justify-center rounded-2xl",
							settings.enabled ? "bg-white/15" : "bg-secondary text-primary",
						)}
					>
						<Bot className="size-6" />
					</span>
					<div className="flex flex-1 flex-col gap-0.5">
						<label htmlFor="enabled" className="font-semibold text-lg">
							{settings.enabled ? "المساعد شغّال" : "المساعد مطفي"}
						</label>
						<p
							className={cn(
								"text-sm",
								settings.enabled
									? "text-primary-foreground/85"
									: "text-muted-foreground",
							)}
						>
							{settings.enabled
								? "يرد على رسائل عملائك المكتوبة في الواتساب."
								: "شغّله لما تخلص تعبئة معلومات صالونك."}
						</p>
					</div>
					<Switch
						id="enabled"
						checked={settings.enabled}
						onCheckedChange={(enabled) => update({ enabled })}
						className={cn(
							settings.enabled &&
								"data-[state=checked]:bg-white/30 [&_[data-slot=switch-thumb]]:bg-white",
						)}
					/>
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle className="flex items-center gap-2">
						<Scissors className="size-5 text-primary" />
						الخدمات والأسعار
					</CardTitle>
					<CardDescription>
						المساعد يذكر الأسعار من هنا فقط، ولا يخترع سعراً غير موجود.
					</CardDescription>
				</CardHeader>
				<CardContent className="flex flex-col gap-3">
					{settings.services.length > 0 ? <ServiceHeader /> : null}
					{settings.services.map((service, index) => (
						<ServiceRow
							// Rows have no id; the index is stable while editing.
							// biome-ignore lint/suspicious/noArrayIndexKey: see above
							key={index}
							index={index}
							service={service}
							onChange={(change) => setService(index, change)}
							onRemove={() =>
								update({
									services: settings.services.filter((_, i) => i !== index),
								})
							}
						/>
					))}
					<Button
						type="button"
						variant="outline"
						className="self-start"
						onClick={() =>
							update({ services: [...settings.services, emptyService] })
						}
					>
						<Plus />
						إضافة خدمة
					</Button>
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle className="flex items-center gap-2">
						<Clock className="size-5 text-primary" />
						أوقات العمل
					</CardTitle>
					<CardDescription>
						اليوم «غير محدد» لا يذكره المساعد، ويقول إن الفريق بيرد.
					</CardDescription>
				</CardHeader>
				<CardContent className="flex flex-col gap-3">
					{weekdays.map((day) => {
						const value = settings.hours[day];
						const choice: DayChoice =
							value === undefined
								? "unset"
								: value === null
									? "closed"
									: "open";
						const setTime = (field: "open" | "close", time: string) =>
							value &&
							update({
								hours: {
									...settings.hours,
									[day]: { ...value, [field]: time },
								},
							});
						return (
							<div
								key={day}
								className={cn(
									"flex flex-col gap-3 rounded-xl border p-3 transition-colors sm:flex-row sm:items-center",
									choice === "open" && "border-primary/30 bg-secondary/40",
								)}
							>
								<div className="flex items-center justify-between gap-3 sm:w-auto sm:justify-start">
									<span className="w-20 font-medium text-sm">
										{dayNames[day]}
									</span>
									<fieldset className="flex rounded-lg bg-muted p-0.5 text-xs">
										<legend className="sr-only">{dayNames[day]}</legend>
										{dayChoices.map((option) => (
											<label
												key={option.value}
												className={cn(
													"cursor-pointer rounded-md px-3 py-1.5 text-muted-foreground transition-colors has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring",
													choice === option.value &&
														"bg-background font-medium text-foreground shadow-sm",
													choice === option.value &&
														option.value === "open" &&
														"text-primary",
												)}
											>
												<input
													type="radio"
													name={`day-${day}`}
													value={option.value}
													checked={choice === option.value}
													onChange={() => setDay(day, option.value)}
													className="sr-only"
												/>
												{option.label}
											</label>
										))}
									</fieldset>
								</div>
								{value ? (
									<div className="grid grid-cols-[auto_1fr_auto_1fr] items-center gap-2 text-muted-foreground text-sm sm:ms-auto sm:w-80">
										<span>من</span>
										<TimeSelect
											label={`${dayNames[day]}: من`}
											value={value.open}
											onChange={(time) => setTime("open", time)}
										/>
										<span>إلى</span>
										<TimeSelect
											label={`${dayNames[day]}: إلى`}
											value={value.close}
											onChange={(time) => setTime("close", time)}
										/>
									</div>
								) : null}
							</div>
						);
					})}
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle className="flex items-center gap-2">
						<MapPin className="size-5 text-primary" />
						الموقع
					</CardTitle>
				</CardHeader>
				<CardContent className="flex flex-col gap-4">
					<Field label="العنوان" htmlFor="address">
						<Input
							id="address"
							value={settings.address}
							maxLength={300}
							onChange={(e) => update({ address: e.target.value })}
							placeholder="الرياض، حي النرجس، شارع …"
						/>
					</Field>
					<Field
						label="رابط الخريطة"
						htmlFor="mapUrl"
						hint="من خرائط جوجل: مشاركة ← نسخ الرابط."
					>
						<Input
							id="mapUrl"
							dir="ltr"
							type="url"
							value={settings.mapUrl}
							maxLength={500}
							onChange={(e) => update({ mapUrl: e.target.value.trim() })}
							placeholder="https://maps.app.goo.gl/…"
						/>
					</Field>
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle className="flex items-center gap-2">
						<NotebookPen className="size-5 text-primary" />
						تعليمات إضافية
					</CardTitle>
					<CardDescription>
						أي شي تبي المساعد يعرفه أو يلتزم فيه، مثل: «نستقبل النساء فقط»،
						«الدفع كاش أو مدى».
					</CardDescription>
				</CardHeader>
				<CardContent>
					<Textarea
						aria-label="تعليمات إضافية"
						value={settings.instructions}
						maxLength={4000}
						rows={5}
						onChange={(e) => update({ instructions: e.target.value })}
					/>
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle className="flex items-center gap-2">
						<Hand className="size-5 text-primary" />
						لما ترد بنفسك
					</CardTitle>
					<CardDescription>
						إذا رديت على عميل من جوالك، يسكت المساعد في محادثته هذي المدة،
						وبعدها يرجع يرد.
					</CardDescription>
				</CardHeader>
				<CardContent>
					<Field
						label="المدة بالساعات"
						htmlFor="handoffHours"
						hint="من 1 إلى 168 (أسبوع)."
					>
						<Input
							id="handoffHours"
							type="number"
							dir="ltr"
							min={1}
							max={168}
							value={settings.handoffHours}
							onChange={(e) => update({ handoffHours: Number(e.target.value) })}
							className="w-28"
						/>
					</Field>
				</CardContent>
			</Card>

			<div className="sticky bottom-[calc(4rem+1px+env(safe-area-inset-bottom))] z-10 -mx-4 flex flex-wrap items-center gap-x-4 gap-y-2 border-t bg-background/95 px-4 py-3 backdrop-blur md:bottom-0 md:-mx-8 md:px-8">
				<Button type="submit" disabled={saving} className="min-w-28">
					{saving ? "جارٍ الحفظ…" : "حفظ"}
				</Button>
				{saved ? (
					<p
						role="status"
						className="flex items-center gap-1 text-success text-sm"
					>
						<CircleCheck className="size-4" />
						تم الحفظ.
					</p>
				) : null}
				<FormError message={error} />
			</div>
		</form>
	);
}

/** A number field with its unit shown inside, e.g. "250 ريال". */
function UnitInput({
	unit,
	...props
}: React.ComponentProps<typeof Input> & { unit: string }) {
	return (
		<div className="relative">
			{/* The field is left-to-right, so its start is the left, where the unit sits. */}
			<Input
				{...props}
				className="h-10 ps-12 text-end [appearance:textfield] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none"
			/>
			<span className="pointer-events-none absolute inset-y-0 end-3 flex items-center text-muted-foreground text-xs">
				{unit}
			</span>
		</div>
	);
}

/** Column titles for the services, shown once on wide screens. */
function ServiceHeader() {
	return (
		<div className="hidden grid-cols-[2fr_1.3fr_1.3fr_2fr_2.5rem] gap-3 px-1 font-medium text-muted-foreground text-xs md:grid">
			<span>الخدمة</span>
			<span>السعر</span>
			<span>المدة</span>
			<span>ملاحظة</span>
			<span />
		</div>
	);
}

function ServiceRow({
	index,
	service,
	onChange,
	onRemove,
}: {
	index: number;
	service: Service;
	onChange: (change: Partial<Service>) => void;
	onRemove: () => void;
}) {
	const id = `service-${index}`;
	const label = "md:sr-only";
	return (
		<div className="grid grid-cols-2 gap-3 rounded-xl border p-3 md:grid-cols-[2fr_1.3fr_1.3fr_2fr_2.5rem] md:items-end md:rounded-none md:border-0 md:p-0">
			<div className="col-span-2 flex items-center justify-between md:hidden">
				<span className="font-medium text-muted-foreground text-xs">
					خدمة {(index + 1).toLocaleString(NUMBER_LOCALE)}
				</span>
			</div>
			<div className="col-span-2 flex flex-col gap-2 md:col-span-1">
				<label
					htmlFor={`${id}-name`}
					className={cn("font-medium text-sm", label)}
				>
					الخدمة
				</label>
				<Input
					id={`${id}-name`}
					value={service.name}
					maxLength={80}
					required
					placeholder="مثل: صبغة شعر"
					className="h-10"
					onChange={(e) => onChange({ name: e.target.value })}
				/>
			</div>
			<div className="flex flex-col gap-2">
				<label
					htmlFor={`${id}-price`}
					className={cn("font-medium text-sm", label)}
				>
					السعر
				</label>
				<UnitInput
					id={`${id}-price`}
					unit="ريال"
					type="number"
					dir="ltr"
					min={0}
					step="any"
					required
					value={Number.isNaN(service.priceSar) ? "" : service.priceSar}
					onChange={(e) =>
						onChange({
							priceSar:
								e.target.value === "" ? Number.NaN : Number(e.target.value),
						})
					}
				/>
			</div>
			<div className="flex flex-col gap-2">
				<label
					htmlFor={`${id}-duration`}
					className={cn("font-medium text-sm", label)}
				>
					المدة
				</label>
				<UnitInput
					id={`${id}-duration`}
					unit="دقيقة"
					type="number"
					dir="ltr"
					min={1}
					placeholder="—"
					value={service.durationMinutes ?? ""}
					onChange={(e) =>
						onChange({
							durationMinutes: e.target.value ? Number(e.target.value) : null,
						})
					}
				/>
			</div>
			<div className="col-span-2 flex flex-col gap-2 md:col-span-1">
				<label
					htmlFor={`${id}-note`}
					className={cn("font-medium text-sm", label)}
				>
					ملاحظة
				</label>
				<Input
					id={`${id}-note`}
					value={service.note}
					maxLength={200}
					placeholder="اختياري"
					className="h-10"
					onChange={(e) => onChange({ note: e.target.value })}
				/>
			</div>
			<Button
				type="button"
				variant="ghost"
				size="icon"
				onClick={onRemove}
				aria-label={`حذف ${service.name || "الخدمة"}`}
				className="col-span-2 h-10 w-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive md:col-span-1 md:w-10"
			>
				<Trash2 />
				<span className="md:hidden">حذف</span>
			</Button>
		</div>
	);
}
