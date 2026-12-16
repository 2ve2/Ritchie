import { createFileRoute, redirect, useRouter } from "@tanstack/react-router";
import { CircleCheck, Sparkles } from "lucide-react";
import { type FormEvent, useState } from "react";
import { Field, FormError, Logo } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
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
		<div className="grid min-h-dvh md:grid-cols-[1fr_1.1fr]">
			<section className="relative hidden overflow-hidden bg-gradient-to-br from-primary via-primary to-brand-accent p-12 text-primary-foreground md:flex md:flex-col md:justify-between">
				<div
					aria-hidden
					className="-top-24 -start-24 absolute size-96 rounded-full bg-white/10 blur-3xl"
				/>
				<div
					aria-hidden
					className="-bottom-32 -end-16 absolute size-[28rem] rounded-full bg-brand-accent/40 blur-3xl"
				/>
				<div className="relative flex items-center gap-3">
					<span className="flex size-11 items-center justify-center rounded-2xl bg-white/15 backdrop-blur">
						<Sparkles className="size-6" />
					</span>
					<span className="font-bold text-2xl">ريتشي</span>
				</div>
				<div className="relative flex max-w-md flex-col gap-6">
					<h1 className="font-bold text-4xl leading-tight">
						مساعد واتساب ذكي يرد على عملاء صالونك
					</h1>
					<ul className="flex flex-col gap-3 text-primary-foreground/90">
						{[
							"يرد على الأسعار والمواعيد بلهجة العميل، على مدار الساعة",
							"يحوّل لك المحادثة لما تحتاجك، ويطلع لك تنبيه",
							"تتحكم في كل شي من لوحة وحدة",
						].map((line) => (
							<li key={line} className="flex items-start gap-3">
								<CircleCheck className="mt-0.5 size-5 shrink-0" />
								{line}
							</li>
						))}
					</ul>
				</div>
				<p className="relative text-primary-foreground/70 text-sm">© ريتشي</p>
			</section>

			<section className="flex flex-col items-center justify-center px-6 py-12">
				<div className="flex w-full max-w-sm flex-col gap-8">
					<div className="flex flex-col items-center gap-3 text-center md:items-start md:text-start">
						<Logo className="size-12 rounded-2xl md:hidden" />
						<h2 className="font-bold text-2xl">أهلاً بك</h2>
						<p className="text-muted-foreground">سجّل دخولك عشان تدير مساعدك.</p>
					</div>
					<form onSubmit={onSubmit} className="flex flex-col gap-5">
						<Field label="اسم المستخدم" htmlFor="username">
							<Input
								id="username"
								name="username"
								autoComplete="username"
								dir="ltr"
								required
								className="h-11"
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
								className="h-11"
							/>
						</Field>
						<FormError message={error} />
						<Button type="submit" disabled={pending} className="h-11 text-base">
							{pending ? "جارٍ الدخول…" : "دخول"}
						</Button>
					</form>
				</div>
			</section>
		</div>
	);
}
