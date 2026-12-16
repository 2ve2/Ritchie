import { createFileRoute, useRouter } from "@tanstack/react-router";
import { CircleCheck, Loader2, Smartphone, TriangleAlert } from "lucide-react";
import { useState } from "react";
import QRCode from "react-qr-code";
import { PageHeader } from "@/components/app-shell";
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
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { api } from "@/lib/api";
import {
	formatPhone,
	useWhatsAppEvents,
	whatsappStatusLabel,
} from "@/lib/whatsapp";

export const Route = createFileRoute("/salon/whatsapp")({
	loader: async () => {
		const res = await api.api.salon.whatsapp.$get();
		if (!res.ok) throw new Error("could not load WhatsApp status");
		return res.json();
	},
	component: WhatsAppPage,
});

function WhatsAppPage() {
	const initial = Route.useLoaderData();
	const router = useRouter();
	const { state, qr } = useWhatsAppEvents(initial);
	const [busy, setBusy] = useState(false);

	async function link() {
		setBusy(true);
		await api.api.salon.whatsapp.link.$post();
		setBusy(false);
	}

	async function unlink() {
		setBusy(true);
		await api.api.salon.whatsapp.unlink.$post();
		setBusy(false);
		await router.invalidate();
	}

	return (
		<>
			<PageHeader
				title="الواتساب"
				description="المساعد يرد على عملائك من رقم الواتساب اللي تربطه هنا."
			/>
			<Card className="max-w-xl">
				<CardHeader>
					<div className="flex items-center justify-between gap-4">
						<CardTitle className="flex items-center gap-2">
							<Smartphone className="size-5 text-primary" />
							رقم الصالون
						</CardTitle>
						<Badge
							variant={state.status === "connected" ? "success" : "secondary"}
						>
							{whatsappStatusLabel[state.status]}
						</Badge>
					</div>
				</CardHeader>
				<CardContent className="flex flex-col gap-6">
					{state.status === "connected" ? (
						<div className="flex flex-col gap-4">
							<p className="flex items-center gap-2">
								<CircleCheck className="size-5 text-primary" />
								مربوط بالرقم
								<span dir="ltr" className="font-medium">
									{formatPhone(state.phone)}
								</span>
							</p>
							<UnlinkButton onConfirm={unlink} disabled={busy} />
						</div>
					) : state.status === "linking" ? (
						<div className="flex flex-col items-center gap-4">
							{qr ? (
								<div className="rounded-lg bg-white p-4">
									<QRCode value={qr} size={232} aria-label="رمز ربط الواتساب" />
								</div>
							) : (
								<Loader2 className="size-8 animate-spin text-muted-foreground" />
							)}
							<ol className="list-[arabic-indic] space-y-1 ps-5 text-muted-foreground text-sm">
								<li>افتح الواتساب في جوالك.</li>
								<li>اضغط على الإعدادات ثم «الأجهزة المرتبطة».</li>
								<li>اضغط «ربط جهاز» وامسح الرمز.</li>
							</ol>
							<p className="text-muted-foreground text-xs">
								الرمز يتجدد تلقائياً كل شوي.
							</p>
							<Button
								variant="ghost"
								size="sm"
								onClick={unlink}
								disabled={busy}
								className="text-muted-foreground"
							>
								إلغاء الربط
							</Button>
						</div>
					) : (
						<div className="flex flex-col gap-4">
							{state.status === "disconnected" ? (
								<p className="flex items-center gap-2 text-destructive text-sm">
									<TriangleAlert className="size-4" />
									انقطع ربط الواتساب. المساعد لا يرد على العملاء حتى تربطه مرة
									ثانية.
								</p>
							) : (
								<p className="flex items-center gap-2 text-muted-foreground text-sm">
									<Smartphone className="size-4" />
									لم يتم ربط رقم بعد.
								</p>
							)}
							<Button onClick={link} disabled={busy} className="self-start">
								{state.status === "disconnected"
									? "إعادة الربط"
									: "ربط الواتساب"}
							</Button>
						</div>
					)}
				</CardContent>
			</Card>
		</>
	);
}

function UnlinkButton({
	onConfirm,
	disabled,
}: {
	onConfirm: () => void;
	disabled: boolean;
}) {
	return (
		<AlertDialog>
			<AlertDialogTrigger asChild>
				<Button variant="outline" className="self-start" disabled={disabled}>
					فك الربط
				</Button>
			</AlertDialogTrigger>
			<AlertDialogContent>
				<AlertDialogHeader>
					<AlertDialogTitle>فك ربط الواتساب؟</AlertDialogTitle>
					<AlertDialogDescription>
						المساعد بيوقف الرد على العملاء، وتحتاج تمسح الرمز من جديد عشان
						ترجعه.
					</AlertDialogDescription>
				</AlertDialogHeader>
				<AlertDialogFooter>
					<AlertDialogCancel>إلغاء</AlertDialogCancel>
					<AlertDialogAction onClick={onConfirm}>فك الربط</AlertDialogAction>
				</AlertDialogFooter>
			</AlertDialogContent>
		</AlertDialog>
	);
}
