import { createFileRoute } from "@tanstack/react-router";
import { KeyRound } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Field, FormError, PageHeader } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { readError } from "@/lib/errors";

export const Route = createFileRoute("/salon/settings")({
	component: SettingsPage,
});

function SettingsPage() {
	const [error, setError] = useState<string | null>(null);
	const [done, setDone] = useState(false);

	async function onSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const formElement = event.currentTarget;
		const form = new FormData(formElement);
		const newPassword = String(form.get("newPassword") ?? "");
		setDone(false);
		if (newPassword !== String(form.get("confirm") ?? "")) {
			setError("كلمتا المرور غير متطابقتين.");
			return;
		}
		const res = await api.api.auth.password.$post({
			json: {
				currentPassword: String(form.get("currentPassword") ?? ""),
				newPassword,
			},
		});
		if (!res.ok) {
			setError((await readError(res)).message);
			return;
		}
		setError(null);
		setDone(true);
		formElement.reset();
	}

	return (
		<form onSubmit={onSubmit} className="flex flex-col">
			<PageHeader title="الإعدادات" description="حسابك وأمانه." />
			<Card className="max-w-lg">
				<CardHeader>
					<CardTitle className="flex items-center gap-2">
						<KeyRound className="size-5 text-primary" />
						تغيير كلمة المرور
					</CardTitle>
				</CardHeader>
				<CardContent className="flex flex-col gap-4">
					<Field label="كلمة المرور الحالية" htmlFor="currentPassword">
						<Input
							id="currentPassword"
							name="currentPassword"
							type="password"
							autoComplete="current-password"
							dir="ltr"
							required
						/>
					</Field>
					<Field
						label="كلمة المرور الجديدة"
						htmlFor="newPassword"
						hint="8 أحرف على الأقل"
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
					<Field label="تأكيد كلمة المرور الجديدة" htmlFor="confirm">
						<Input
							id="confirm"
							name="confirm"
							type="password"
							autoComplete="new-password"
							dir="ltr"
							minLength={8}
							required
						/>
					</Field>
					<FormError message={error} />
					{done ? (
						<p className="text-sm">
							تم تغيير كلمة المرور. تم تسجيل الخروج من الأجهزة الأخرى.
						</p>
					) : null}
					<Button type="submit" className="self-start">
						حفظ
					</Button>
				</CardContent>
			</Card>
		</form>
	);
}
