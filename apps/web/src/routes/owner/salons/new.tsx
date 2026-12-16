import { createFileRoute, useRouter } from "@tanstack/react-router";
import { PageHeader } from "@/components/app-shell";
import { SalonForm } from "@/components/salon-form";
import { Card, CardContent } from "@/components/ui/card";
import { api } from "@/lib/api";
import { readError } from "@/lib/errors";

export const Route = createFileRoute("/owner/salons/new")({
	component: NewSalonPage,
});

function NewSalonPage() {
	const router = useRouter();
	return (
		<div className="flex flex-col gap-6">
			<PageHeader
				title="صالون جديد"
				description="أنشئ حساب الصالون، وأعطِ صاحبه اسم المستخدم وكلمة المرور."
			/>
			<Card className="max-w-xl">
				<CardContent>
					<SalonForm
						withAccount
						submitLabel="إنشاء الصالون"
						onSubmit={async ({ account, ...values }) => {
							const res = await api.api.owner.salons.$post({
								json: {
									...values,
									username: account?.username ?? "",
									password: account?.password ?? "",
								},
							});
							if (!res.ok) return (await readError(res)).message;
							const { salon } = await res.json();
							await router.navigate({
								to: "/owner/salons/$id",
								params: { id: salon.id },
							});
							return null;
						}}
					/>
				</CardContent>
			</Card>
		</div>
	);
}
