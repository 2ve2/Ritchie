import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";
import {
	CirclePause,
	CirclePlay,
	KeyRound,
	Smartphone,
	Store,
} from "lucide-react";
import { type FormEvent, useState } from "react";
import { Field, FormError, PageHeader } from "@/components/app-shell";
import { SalonForm } from "@/components/salon-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { readError } from "@/lib/errors";
import { statusLabel } from "@/lib/salon-labels";
import { formatPhone, whatsappStatusLabel } from "@/lib/whatsapp";

export const Route = createFileRoute("/owner/salons/$id")({
	loader: async ({ params }) => {
		const res = await api.api.owner.salons[":id"].$get({ param: params });
		if (res.status === 404) throw notFound();
		if (!res.ok) throw new Error("could not load salon");
		return res.json();
	},
	component: SalonPage,
});

function SalonPage() {
	const { salon, whatsapp } = Route.useLoaderData();
	const router = useRouter();
	const param = { id: salon.id };

	async function setSuspended(suspended: boolean) {
		await api.api.owner.salons[":id"].$patch({ param, json: { suspended } });
		await router.invalidate();
	}

	return (
		<div className="flex flex-col gap-6">
			<PageHeader
				title={
					<span className="flex items-center gap-3">
						{salon.name}
						<Badge
							variant={salon.status === "active" ? "success" : "secondary"}
						>
							{statusLabel[salon.status]}
						</Badge>
					</span>
				}
				description={
					<>
						اسم المستخدم: <bdi dir="ltr">{salon.ownerUsername}</bdi>
					</>
				}
				actions={
					salon.status === "suspended" ? (
						<Button variant="outline" onClick={() => setSuspended(false)}>
							<CirclePlay />
							إعادة التفعيل
						</Button>
					) : (
						<Button variant="destructive" onClick={() => setSuspended(true)}>
							<CirclePause />
							إيقاف الصالون
						</Button>
					)
				}
			/>

			<div className="grid items-start gap-6 lg:grid-cols-[1.3fr_1fr]">
				<Card>
					<CardHeader>
						<CardTitle className="flex items-center gap-2">
							<Store className="size-5 text-primary" />
							الاشتراك والصلاحيات
						</CardTitle>
					</CardHeader>
					<CardContent>
						<SalonForm
							key={salon.id}
							initial={salon}
							withAccount={false}
							submitLabel="حفظ التعديلات"
							onSubmit={async (values) => {
								const res = await api.api.owner.salons[":id"].$patch({
									param,
									json: values,
								});
								if (!res.ok) return (await readError(res)).message;
								await router.invalidate();
								return null;
							}}
						/>
					</CardContent>
				</Card>

				<div className="flex flex-col gap-6">
					<Card>
						<CardContent>
							<WhatsAppSection
								salonId={salon.id}
								status={whatsapp.status}
								phone={whatsapp.phone}
								limits={salon.sendLimits}
							/>
						</CardContent>
					</Card>
					<Card>
						<CardContent>
							<ResetPassword salonId={salon.id} />
						</CardContent>
					</Card>
				</div>
			</div>
		</div>
	);
}

function ResetPassword({ salonId }: { salonId: string }) {
	const [message, setMessage] = useState<string | null>(null);
	const [error, setError] = useState<string | null>(null);

	async function onSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const formElement = event.currentTarget;
		const newPassword = String(
			new FormData(formElement).get("newPassword") ?? "",
		);
		setMessage(null);
		const res = await api.api.owner.salons[":id"].password.$post({
			param: { id: salonId },
			json: { newPassword },
		});
		if (!res.ok) {
			setError((await readError(res)).message);
			return;
		}
		setError(null);
		formElement.reset();
		setMessage(
			"تم تعيين كلمة المرور. تم تسجيل خروج صاحب الصالون من كل الأجهزة.",
		);
	}

	return (
		<form onSubmit={onSubmit} className="flex max-w-lg flex-col gap-4">
			<h2 className="flex items-center gap-2 font-semibold">
				<KeyRound className="size-5 text-primary" />
				إعادة تعيين كلمة المرور
			</h2>
			<Field
				label="كلمة المرور الجديدة"
				htmlFor="newPassword"
				hint="٨ أحرف على الأقل"
			>
				<Input
					id="newPassword"
					name="newPassword"
					type="password"
					autoComplete="new-password"
					dir="ltr"
					minLength={8}
					required
				/>
			</Field>
			<FormError message={error} />
			{message ? <p className="text-sm">{message}</p> : null}
			<Button type="submit" variant="outline" className="self-start">
				تعيين
			</Button>
		</form>
	);
}

function WhatsAppSection({
	salonId,
	status,
	phone,
	limits,
}: {
	salonId: string;
	status: keyof typeof whatsappStatusLabel;
	phone: string | null;
	limits: {
		minDelaySeconds: number;
		maxDelaySeconds: number;
		maxPerMinute: number;
	};
}) {
	const router = useRouter();
	const [error, setError] = useState<string | null>(null);
	const [saved, setSaved] = useState(false);
	const param = { id: salonId };

	async function onSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		const num = (name: string) => Number(form.get(name) ?? 0);
		setSaved(false);
		const res = await api.api.owner.salons[":id"].$patch({
			param,
			json: {
				sendLimits: {
					minDelaySeconds: num("minDelaySeconds"),
					maxDelaySeconds: num("maxDelaySeconds"),
					maxPerMinute: num("maxPerMinute"),
				},
			},
		});
		if (!res.ok) {
			setError((await readError(res)).message);
			return;
		}
		setError(null);
		setSaved(true);
		await router.invalidate();
	}

	async function unlink() {
		await api.api.owner.salons[":id"].whatsapp.unlink.$post({ param });
		await router.invalidate();
	}

	return (
		<section className="flex max-w-lg flex-col gap-4">
			<div className="flex flex-wrap items-center justify-between gap-3">
				<h2 className="flex items-center gap-2 font-semibold">
					<Smartphone className="size-5 text-primary" />
					الواتساب
				</h2>
				<div className="flex items-center gap-3">
					{phone ? (
						<span dir="ltr" className="text-muted-foreground text-sm">
							{formatPhone(phone)}
						</span>
					) : null}
					<Badge variant={status === "connected" ? "default" : "secondary"}>
						{whatsappStatusLabel[status]}
					</Badge>
				</div>
			</div>

			<form onSubmit={onSubmit} className="flex flex-col gap-4">
				<p className="text-muted-foreground text-sm">
					حدود الإرسال تحمي رقم الصالون من الحظر: المساعد ينتظر وقتاً عشوائياً قبل
					كل رد، ولا يتجاوز عدداً معيناً من الردود في الدقيقة.
				</p>
				<div className="grid grid-cols-3 gap-4">
					<Field label="أقل تأخير (ثانية)" htmlFor="minDelaySeconds">
						<Input
							id="minDelaySeconds"
							name="minDelaySeconds"
							type="number"
							min={0}
							max={60}
							defaultValue={limits.minDelaySeconds}
							required
						/>
					</Field>
					<Field label="أعلى تأخير (ثانية)" htmlFor="maxDelaySeconds">
						<Input
							id="maxDelaySeconds"
							name="maxDelaySeconds"
							type="number"
							min={0}
							max={60}
							defaultValue={limits.maxDelaySeconds}
							required
						/>
					</Field>
					<Field label="ردود في الدقيقة" htmlFor="maxPerMinute">
						<Input
							id="maxPerMinute"
							name="maxPerMinute"
							type="number"
							min={1}
							max={60}
							defaultValue={limits.maxPerMinute}
							required
						/>
					</Field>
				</div>
				<FormError message={error} />
				{saved ? <p className="text-sm">تم حفظ حدود الإرسال.</p> : null}
				<div className="flex gap-3">
					<Button type="submit" variant="outline">
						حفظ حدود الإرسال
					</Button>
					{status === "connected" || status === "disconnected" ? (
						<Button type="button" variant="ghost" onClick={unlink}>
							فك ربط الواتساب
						</Button>
					) : null}
				</div>
			</form>
		</section>
	);
}
