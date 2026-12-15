import { Link, useRouter } from "@tanstack/react-router";
import { LogOut } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { logout } from "@/lib/auth";

export function AppShell({
	title,
	nav,
	children,
}: {
	title: string;
	nav: { to: string; label: string }[];
	children: ReactNode;
}) {
	const router = useRouter();
	return (
		<div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 py-6">
			<header className="flex items-center justify-between gap-4 border-b pb-4">
				<div className="flex items-center gap-6">
					<span className="font-semibold text-lg">{title}</span>
					<nav className="flex gap-4 text-sm">
						{nav.map((item) => (
							<Link
								key={item.to}
								to={item.to}
								activeOptions={{ exact: true }}
								className="text-muted-foreground hover:text-foreground data-[status=active]:text-foreground"
							>
								{item.label}
							</Link>
						))}
					</nav>
				</div>
				<Button
					variant="ghost"
					size="sm"
					onClick={async () => {
						await logout();
						await router.navigate({ to: "/login" });
					}}
				>
					<LogOut />
					خروج
				</Button>
			</header>
			<main>{children}</main>
		</div>
	);
}

export function Field({
	label,
	htmlFor,
	hint,
	children,
}: {
	label: string;
	htmlFor: string;
	hint?: string;
	children: ReactNode;
}) {
	return (
		<div className="flex flex-col gap-2">
			<label htmlFor={htmlFor} className="font-medium text-sm">
				{label}
			</label>
			{children}
			{hint ? <p className="text-muted-foreground text-xs">{hint}</p> : null}
		</div>
	);
}

export function FormError({ message }: { message: string | null }) {
	if (!message) return null;
	return (
		<p role="alert" className="text-destructive text-sm">
			{message}
		</p>
	);
}
