import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { type FormEvent, useState } from "react";
import { Field, FormError } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { api } from "@/lib/api";
import { fetchMe, homeFor } from "@/lib/auth";
import { readError } from "@/lib/errors";

export const Route = createFileRoute("/login")({
	validateSearch: (search: Record<string, unknown>): { inactive?: boolean } =>
		search.inactive === true || search.inactive === "true"
			? { inactive: true }
			: {},
	beforeLoad: async ({ search }) => {
		if (search.inactive) return;
		const me = await fetchMe();
		if (me) throw redirect({ to: homeFor(me.role) });
	},
	component: LoginPage,
});

function LoginPage() {
	const router = useRouter();
	const { inactive } = Route.useSearch();
	const [error, setError] = useState<string | null>(
		inactive ? "الحساب غير نشط. تواصل مع إدارة المنصة." : null,
	);
	const [pending, setPending] = useState(false);

	async function onSubmit(event: FormEvent<HTMLFormElement>) {
		event.preventDefault();
		const form = new FormData(event.currentTarget);
		setPending(true);
		setError(null);
		const res = await api.api.auth.login.$post({
			json: {
				username: String(form.get("username") ?? ""),
				password: String(form.get("password") ?? ""),
			},
		});
		setPending(false);
		if (!res.ok) {
			setError((await readError(res)).message);
			return;
		}
		const { user } = await res.json();
		await router.navigate({ to: homeFor(user.role) });
	}

	return (
		<div className="mx-auto flex min-h-dvh max-w-sm flex-col justify-center px-4">
			<Card>
				<CardHeader>
					<CardTitle>ريتشي</CardTitle>
					<CardDescription>سجّل دخولك</CardDescription>
				</CardHeader>
				<CardContent>
					<form onSubmit={onSubmit} className="flex flex-col gap-4">
						<Field label="اسم المستخدم" htmlFor="username">
							<Input
								id="username"
								name="username"
								autoComplete="username"
								dir="ltr"
								required
							/>
						</Field>
						<Field label="كلمة المرور" htmlFor="password">
							<Input
								id="password"
								name="password"
								type="password"
								autoComplete="current-password"
								dir="ltr"
								required
							/>
						</Field>
						<FormError message={error} />
						<Button type="submit" disabled={pending}>
							{pending ? "جارٍ الدخول…" : "دخول"}
						</Button>
					</form>
				</CardContent>
			</Card>
		</div>
	);
}
