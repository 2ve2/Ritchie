import { createFileRoute, notFound, useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { Field, FormError } from "@/components/app-shell";
import { SalonForm } from "@/components/salon-form";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { api } from "@/lib/api";
import { readError } from "@/lib/errors";
import { statusLabel } from "@/lib/salon-labels";

export const Route = createFileRoute("/owner/salons/$id")({
	loader: async ({ params }) => {
		const res = await api.api.owner.salons[":id"].$get({ param: params });
		if (res.status === 404) throw notFound();
		if (!res.ok) throw new Error("could not load salon");
		return (await res.json()).salon;
	},
	component: SalonPage,
});

function SalonPage() {
	const salon = Route.useLoaderData();
	const router = useRouter();
	const param = { id: salon.id };

	async function setSuspended(suspended: boolean) {
		await api.api.owner.salons[":id"].$patch({ param, json: { suspended } });
		await router.invalidate();
	}

	return (
		<div className="flex flex-col gap-8">
			<div className="flex flex-wrap items-center justify-between gap-4">
				<div className="flex items-center gap-3">
					<h1 className="font-semibold text-xl">{salon.name}</h1>
					<Badge variant={salon.status === "active" ? "default" : "secondary"}>
						{statusLabel[salon.status]}
					</Badge>
				</div>
				{salon.status === "suspended" ? (
					<Button variant="outline" onClick={() => setSuspended(false)}>
						إعادة التفعيل
					</Button>
				) : (
					<Button variant="destructive" onClick={() => setSuspended(true)}>
						إيقاف الصالون
					</Button>
				)}
			</div>
			<p className="text-muted-foreground text-sm">
				اسم المستخدم: <span dir="ltr">{salon.ownerUsername}</span>
			</p>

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

			<Separator />
			<ResetPassword salonId={salon.id} />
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
			<h2 className="font-medium">إعادة تعيين كلمة المرور</h2>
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
