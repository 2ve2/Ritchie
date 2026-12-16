import type { SalonDto } from "@ritchie/shared";
import { type FormEvent, useState } from "react";
import { Field, FormError } from "@/components/app-shell";
import { DatePicker } from "@/components/pickers";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import { featureLabels } from "@/lib/salon-labels";

export type SalonFormValues = {
	name: string;
	subscriptionEndsOn: string;
	features: SalonDto["features"];
	limits: SalonDto["limits"];
	/** Only when creating. */
	account?: { username: string; password: string };
};

const featureKeys = Object.keys(
	featureLabels,
) as (keyof SalonDto["features"])[];

function parseLimit(value: FormDataEntryValue | null): number | null {
	const text = String(value ?? "").trim();
	return text === "" ? null : Number.parseInt(text, 10);
}

/**
 * Salon details form for create and edit. `onSubmit` returns an Arabic error
 * message, or null on success.
 */
export function SalonForm({
	initial,
	withAccount,
	submitLabel,
	onSubmit,
}: {
	initial?: SalonDto;
	withAccount: boolean;
	submitLabel: string;
	onSubmit: (values: SalonFormValues) => Promise<string | null>;
}) {
	const [features, setFeatures] = useState<SalonDto["features"]>(
		initial?.features ?? {
			booking: false,
			reminders: false,
			knowledgeFiles: false,
		},
	);
	const [error, setError] = useState<string | null>(null);
	const [dateMissing, setDateMissing] = useState(false);
	const [pending, setPending] = useState(false);

	async function handleSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		const values: SalonFormValues = {
			name: String(form.get("name") ?? ""),
			subscriptionEndsOn: String(form.get("subscriptionEndsOn") ?? ""),
			features,
			limits: {
				monthlyMessages: parseLimit(form.get("monthlyMessages")),
				monthlyConversations: parseLimit(form.get("monthlyConversations")),
			},
			...(withAccount
				? {
						account: {
							username: String(form.get("username") ?? ""),
							password: String(form.get("password") ?? ""),
						},
					}
				: {}),
		};
		if (!values.subscriptionEndsOn) {
			setError("اختر تاريخ نهاية الاشتراك.");
			setDateMissing(true);
			return;
		}
		setDateMissing(false);
		setPending(true);
		setError(await onSubmit(values));
		setPending(false);
	}

	return (
		<form onSubmit={handleSubmit} className="flex flex-col gap-5">
			<Field label="اسم الصالون" htmlFor="name">
				<Input id="name" name="name" defaultValue={initial?.name} required />
			</Field>

			{withAccount ? (
				<>
					<Field
						label="اسم المستخدم لصاحب الصالون"
						htmlFor="username"
						hint="حروف إنجليزية وأرقام، بدون مسافات"
					>
						<Input id="username" name="username" dir="ltr" required />
					</Field>
					<Field
						label="كلمة المرور المبدئية"
						htmlFor="password"
						hint="٨ أحرف على الأقل"
					>
						<Input
							id="password"
							name="password"
							type="password"
							autoComplete="new-password"
							dir="ltr"
							minLength={8}
							required
						/>
					</Field>
				</>
			) : null}

			<Field
				label="ينتهي الاشتراك في"
				htmlFor="subscriptionEndsOn"
				hint="ينتهي آخر اليوم بتوقيت الرياض"
			>
				<DatePicker
					id="subscriptionEndsOn"
					name="subscriptionEndsOn"
					defaultValue={initial?.subscriptionEndsOn}
					invalid={dateMissing}
					onChange={() => setDateMissing(false)}
				/>
			</Field>

			<fieldset className="flex flex-col gap-3">
				<legend className="mb-2 font-medium text-sm">الميزات</legend>
				{featureKeys.map((key) => (
					<div key={key} className="flex items-center justify-between">
						<label htmlFor={`feature-${key}`} className="text-sm">
							{featureLabels[key]}
						</label>
						<Switch
							id={`feature-${key}`}
							checked={features[key]}
							onCheckedChange={(checked) =>
								setFeatures((current) => ({ ...current, [key]: checked }))
							}
						/>
					</div>
				))}
			</fieldset>

			<div className="grid grid-cols-2 gap-4">
				<Field
					label="حد الرسائل شهرياً"
					htmlFor="monthlyMessages"
					hint="فارغ = غير محدود"
				>
					<Input
						id="monthlyMessages"
						name="monthlyMessages"
						type="number"
						min={0}
						defaultValue={initial?.limits.monthlyMessages ?? ""}
					/>
				</Field>
				<Field
					label="حد المحادثات شهرياً"
					htmlFor="monthlyConversations"
					hint="فارغ = غير محدود"
				>
					<Input
						id="monthlyConversations"
						name="monthlyConversations"
						type="number"
						min={0}
						defaultValue={initial?.limits.monthlyConversations ?? ""}
					/>
				</Field>
			</div>

			<FormError message={error} />
			<Button type="submit" disabled={pending} className="self-start">
				{pending ? "جارٍ الحفظ…" : submitLabel}
			</Button>
		</form>
	);
}
