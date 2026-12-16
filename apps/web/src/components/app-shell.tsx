import { Link, useRouter } from "@tanstack/react-router";
import { cn } from "cn";
import { LogOut, type LucideIcon, Sparkles } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { logout } from "@/lib/auth";
import { NUMBER_LOCALE } from "@/lib/salon-labels";

export type NavItem = {
	to: string;
	label: string;
	icon: LucideIcon;
	/** A red count, e.g. conversations that need a reply. */
	badge?: number;
	/** Match only this exact path (default), or also its subpages. */
	exact?: boolean;
};

/** Ritchie's mark: a violet-to-pink tile with a sparkle. */
export function Logo({ className }: { className?: string }) {
	return (
		<span
			className={cn(
				"flex size-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-primary to-brand-accent text-primary-foreground shadow-md shadow-primary/25",
				className,
			)}
		>
			<Sparkles className="size-5" />
		</span>
	);
}

/**
 * The dashboard frame. On wide screens a sidebar at the start holds the
 * brand and sections; on phones, where most salon owners work, a slim top
 * bar holds the brand and a fixed bottom bar holds the sections.
 */
export function AppShell({
	title,
	subtitle,
	nav,
	children,
}: {
	title: string;
	subtitle: string;
	nav: NavItem[];
	children: ReactNode;
}) {
	const router = useRouter();
	const signOut = async () => {
		await logout();
		await router.navigate({ to: "/login" });
	};
	return (
		<div className="min-h-dvh">
			<aside className="fixed inset-y-0 start-0 z-20 hidden w-64 flex-col border-e bg-sidebar md:flex">
				<div className="flex items-center gap-3 px-5 py-6">
					<Logo />
					<div className="flex min-w-0 flex-col">
						<span className="font-bold text-lg leading-tight">ريتشي</span>
						<span className="truncate text-muted-foreground text-xs">
							{subtitle}
						</span>
					</div>
				</div>
				<nav aria-label="الأقسام" className="flex flex-1 flex-col gap-1 px-3">
					{nav.map((item) => (
						<Link
							key={item.to}
							to={item.to}
							activeOptions={{ exact: item.exact ?? true }}
							className="group flex items-center gap-3 rounded-lg px-3 py-2.5 font-medium text-sidebar-foreground/75 text-sm transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground data-[status=active]:bg-sidebar-accent data-[status=active]:text-sidebar-accent-foreground"
						>
							<item.icon className="size-[18px] text-muted-foreground group-hover:text-sidebar-accent-foreground group-data-[status=active]:text-primary" />
							<span className="flex-1">{item.label}</span>
							<CountBadge count={item.badge} />
						</Link>
					))}
				</nav>
				<div className="border-t p-3">
					<div className="mb-2 truncate px-3 font-medium text-sm">{title}</div>
					<Button
						variant="ghost"
						className="w-full justify-start gap-3 text-muted-foreground"
						onClick={signOut}
					>
						<LogOut />
						تسجيل الخروج
					</Button>
				</div>
			</aside>

			<header className="sticky top-0 z-10 flex items-center justify-between gap-3 border-b bg-background/90 px-4 py-3 backdrop-blur md:hidden">
				<div className="flex min-w-0 items-center gap-2.5">
					<Logo className="size-8 rounded-lg" />
					<span className="truncate font-semibold">{title}</span>
				</div>
				<Button variant="ghost" size="sm" onClick={signOut}>
					<LogOut />
					خروج
				</Button>
			</header>

			<main className="min-w-0 md:ms-64">
				<div className="mx-auto max-w-5xl px-4 pt-5 pb-28 md:px-8 md:py-8">
					{children}
				</div>
			</main>

			<nav
				aria-label="الأقسام"
				className="fixed inset-x-0 bottom-0 z-10 flex border-t bg-background/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
			>
				{nav.map((item) => (
					<Link
						key={item.to}
						to={item.to}
						activeOptions={{ exact: item.exact ?? true }}
						className="group flex h-16 min-w-0 flex-1 flex-col items-center justify-center gap-1 text-muted-foreground text-xs data-[status=active]:font-medium data-[status=active]:text-primary"
					>
						<span className="relative flex h-7 w-12 items-center justify-center rounded-full group-data-[status=active]:bg-secondary">
							<item.icon className="size-5" aria-hidden />
							{item.badge ? (
								<span className="-top-1 -end-1.5 absolute">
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
			{count.toLocaleString(NUMBER_LOCALE)}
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

/** The title area at the top of every dashboard page. */
export function PageHeader({
	title,
	description,
	actions,
}: {
	title: ReactNode;
	description?: ReactNode;
	actions?: ReactNode;
}) {
	return (
		<div className="mb-6 flex flex-wrap items-end justify-between gap-4">
			<div className="flex flex-col gap-1">
				<h1 className="font-bold text-2xl tracking-tight">{title}</h1>
				{description ? (
					<p className="text-muted-foreground text-sm">{description}</p>
				) : null}
			</div>
			{actions ? (
				<div className="flex items-center gap-2">{actions}</div>
			) : null}
		</div>
	);
}
