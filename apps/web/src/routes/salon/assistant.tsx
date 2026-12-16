import {
	type AssistantSettings,
	assistantSettingsSchema,
	type Service,
	type Weekday,
	weekdays,
} from "@ritchie/shared";
import { createFileRoute } from "@tanstack/react-router";
import { Plus, Trash2, TriangleAlert } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Field, FormError } from "@/components/app-shell";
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

// NaN until the owner types a price, so an empty price cannot pass as 0.
const emptyService: Service = {
	name: "",
	priceSar: Number.NaN,
	durationMinutes: null,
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
			<h1 className="font-semibold text-xl">المساعد</h1>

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

			<Card>
				<CardContent className="flex items-center justify-between gap-4">
					<div className="flex flex-col gap-1">
						<label htmlFor="enabled" className="font-medium">
							تشغيل المساعد
						</label>
						<p className="text-muted-foreground text-sm">
							{settings.enabled
								? "يرد على رسائل عملائك المكتوبة في الواتساب."
								: "مطفي: لا يرد على أحد."}
						</p>
					</div>
					<Switch
						id="enabled"
						checked={settings.enabled}
						onCheckedChange={(enabled) => update({ enabled })}
					/>
				</CardContent>
			</Card>

			<Card>
				<CardHeader>
					<CardTitle>الخدمات والأسعار</CardTitle>
					<CardDescription>
						المساعد يذكر الأسعار من هنا فقط، ولا يخترع سعراً غير موجود.
					</CardDescription>
				</CardHeader>
				<CardContent className="flex flex-col gap-4">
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
					<CardTitle>أوقات العمل</CardTitle>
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
						return (
							<div
								key={day}
								className="grid grid-cols-[5rem_1fr] items-center gap-x-3 gap-y-2 sm:flex sm:flex-wrap"
							>
								<label htmlFor={`day-${day}`} className="text-sm sm:w-20">
									{dayNames[day]}
								</label>
								<select
									id={`day-${day}`}
									value={choice}
									onChange={(e) => setDay(day, e.target.value as DayChoice)}
									className="h-8 w-full rounded-lg border border-input bg-transparent px-2 text-sm sm:w-auto"
								>
									<option value="unset">غير محدد</option>
									<option value="open">مفتوح</option>
									<option value="closed">مغلق</option>
								</select>
								{value ? (
									<div className="col-span-2 grid grid-cols-[auto_1fr_auto_1fr] items-center gap-2 text-sm sm:flex">
										<span>من</span>
										<Input
											type="time"
											dir="ltr"
											aria-label={`${dayNames[day]}: من`}
											value={value.open}
											onChange={(e) =>
												update({
													hours: {
														...settings.hours,
														[day]: { ...value, open: e.target.value },
													},
												})
											}
											className="min-w-0 sm:w-36"
										/>
										<span>إلى</span>
										<Input
											type="time"
											dir="ltr"
											aria-label={`${dayNames[day]}: إلى`}
											value={value.close}
											onChange={(e) =>
												update({
													hours: {
														...settings.hours,
														[day]: { ...value, close: e.target.value },
													},
												})
											}
											className="min-w-0 sm:w-36"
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
					<CardTitle>الموقع</CardTitle>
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
					<CardTitle>تعليمات إضافية</CardTitle>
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
					<CardTitle>لما ترد بنفسك</CardTitle>
					<CardDescription>
						إذا رديت على عميل من جوالك، يسكت المساعد في محادثته هذي المدة،
						وبعدها يرجع يرد.
					</CardDescription>
				</CardHeader>
				<CardContent>
					<Field
						label="المدة بالساعات"
						htmlFor="handoffHours"
						hint="من ١ إلى ١٦٨ (أسبوع)."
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

			<div className="sticky bottom-[calc(3.5rem+env(safe-area-inset-bottom))] z-10 -mx-4 flex items-center gap-4 border-t bg-background/95 px-4 py-3 backdrop-blur sm:bottom-0">
				<Button type="submit" disabled={saving} className="min-w-28">
					{saving ? "جارٍ الحفظ…" : "حفظ"}
				</Button>
				{saved ? (
					<p role="status" className="text-muted-foreground text-sm">
						تم الحفظ.
					</p>
				) : null}
			</div>
			<FormError message={error} />
		</form>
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
	return (
		<div className="flex flex-col gap-3 rounded-lg border p-3">
			<div className="flex items-center justify-between">
				<span className="font-medium text-muted-foreground text-xs">
					خدمة {(index + 1).toLocaleString("ar-SA")}
				</span>
				<Button
					type="button"
					variant="ghost"
					size="sm"
					onClick={onRemove}
					className="-my-1 text-muted-foreground"
				>
					<Trash2 />
					حذف
					<span className="sr-only">{service.name}</span>
				</Button>
			</div>
			<div className="grid grid-cols-2 gap-3 sm:grid-cols-[2fr_1fr_1fr]">
				<div className="col-span-2 sm:col-span-1">
					<Field label="الخدمة" htmlFor={`${id}-name`}>
						<Input
							id={`${id}-name`}
							value={service.name}
							maxLength={80}
							required
							onChange={(e) => onChange({ name: e.target.value })}
						/>
					</Field>
				</div>
				<Field label="السعر (ريال)" htmlFor={`${id}-price`}>
					<Input
						id={`${id}-price`}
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
				</Field>
				<Field label="المدة (دقيقة)" htmlFor={`${id}-duration`}>
					<Input
						id={`${id}-duration`}
						type="number"
						dir="ltr"
						min={1}
						placeholder="اختياري"
						value={service.durationMinutes ?? ""}
						onChange={(e) =>
							onChange({
								durationMinutes: e.target.value ? Number(e.target.value) : null,
							})
						}
					/>
				</Field>
			</div>
			<div>
				<Field label="ملاحظة" htmlFor={`${id}-note`}>
					<Input
						id={`${id}-note`}
						value={service.note}
						maxLength={200}
						placeholder="اختياري، مثل: للشعر القصير"
						onChange={(e) => onChange({ note: e.target.value })}
					/>
				</Field>
			</div>
		</div>
	);
}
