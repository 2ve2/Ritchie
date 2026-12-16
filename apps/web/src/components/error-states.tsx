import { Link, useRouter } from "@tanstack/react-router";
import { CircleAlert, Compass, RotateCw } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";

function Frame({
	icon,
	title,
	text,
	actions,
}: {
	icon: ReactNode;
	title: string;
	text: string;
	actions: ReactNode;
}) {
	return (
		<div className="flex min-h-[60dvh] flex-col items-center justify-center gap-4 px-6 py-16 text-center">
			<span className="flex size-12 items-center justify-center rounded-full bg-secondary text-primary">
				{icon}
			</span>
			<h1 className="font-bold text-xl">{title}</h1>
			<p className="max-w-sm text-muted-foreground text-sm">{text}</p>
			<div className="flex gap-2">{actions}</div>
		</div>
	);
}

/** Shown when a page fails to load, instead of a blank screen. */
export function PageError() {
	const router = useRouter();
	return (
		<Frame
			icon={<CircleAlert className="size-6" />}
			title="صار خطأ"
			text="ما قدرنا نفتح الصفحة. تأكد من اتصالك وجرّب مرة ثانية."
			actions={
				<>
					<Button onClick={() => router.invalidate()}>
						<RotateCw />
						حاول مرة ثانية
					</Button>
					<Button variant="outline" asChild>
						<Link to="/">الرئيسية</Link>
					</Button>
				</>
			}
		/>
	);
}

/** Shown for an address that does not exist. */
export function PageNotFound() {
	return (
		<Frame
			icon={<Compass className="size-6" />}
			title="الصفحة غير موجودة"
			text="يمكن الرابط قديم أو فيه خطأ."
			actions={
				<Button asChild>
					<Link to="/">الرئيسية</Link>
				</Button>
			}
		/>
	);
}
