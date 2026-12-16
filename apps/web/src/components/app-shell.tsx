import { Link, useRouter } from "@tanstack/react-router";
import { LogOut, type LucideIcon } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { logout } from "@/lib/auth";

export type NavItem = {
	to: string;
	label: string;
	icon: LucideIcon;
	/** A red count, e.g. conversations that need a reply. */
	badge?: number;
	/** Match only this exact path (default), or also its subpages. */
	exact?: boolean;
};

/**
 * The dashboard frame. On wide screens the sections sit in the top bar; on
 * phones, where most salon owners work, they move to a fixed bar at the
 * bottom with icons, so nothing scrolls sideways.
 */
export function AppShell({
	title,
	nav,
	children,
}: {
	title: string;
	nav: NavItem[];
	children: ReactNode;
}) {
	const router = useRouter();
	return (
		<div className="mx-auto flex max-w-4xl flex-col gap-6 px-4 pt-4 pb-24 sm:py-6">
			<header className="flex items-center justify-between gap-4 border-b pb-3 sm:pb-4">
				<div className="flex min-w-0 items-center gap-6">
					<span className="truncate font-semibold text-lg">{title}</span>
					<nav className="hidden gap-4 text-sm sm:flex">
						{nav.map((item) => (
							<Link
								key={item.to}
								to={item.to}
								activeOptions={{ exact: item.exact ?? true }}
								className="flex items-center gap-1.5 whitespace-nowrap text-muted-foreground hover:text-foreground data-[status=active]:text-foreground"
							>
								{item.label}
								<CountBadge count={item.badge} />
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
			<main className="min-w-0">{children}</main>

			<nav
				aria-label="الأقسام"
				className="fixed inset-x-0 bottom-0 z-10 flex border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden"
			>
				{nav.map((item) => (
					<Link
						key={item.to}
						to={item.to}
						activeOptions={{ exact: item.exact ?? true }}
						className="flex min-w-0 flex-1 flex-col items-center gap-1 py-2 text-muted-foreground text-xs data-[status=active]:text-foreground"
					>
						<span className="relative">
							<item.icon className="size-5" aria-hidden />
							{item.badge ? (
								<span className="-top-1.5 -end-2.5 absolute">
									<CountBadge count={item.badge} />
								</span>
							) : null}
						</span>
						<span className="truncate">{item.label}</span>
					</Link>
				))}
			</nav>
		</div>
	);
}

function CountBadge({ count }: { count: number | undefined }) {
	if (!count) return null;
	return (
		<span className="block min-w-5 rounded-full bg-destructive px-1.5 text-center font-medium text-white text-xs leading-5">
			{count.toLocaleString("ar-SA")}
			<span className="sr-only"> تحتاج رد</span>
		</span>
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
