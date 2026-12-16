import type { ConversationSummaryDto } from "@ritchie/shared";
import { createFileRoute, Link } from "@tanstack/react-router";
import { cn } from "cn";
import { Bell, BellOff, Bot, MessagesSquare, User } from "lucide-react";
import { type ReactNode, useState } from "react";
import { PageHeader } from "@/components/app-shell";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { api } from "@/lib/api";
import {
	customerLabel,
	kindLabel,
	reasonLabel,
	stateLabel,
	timeLabel,
} from "@/lib/conversations";
import { NUMBER_LOCALE } from "@/lib/salon-labels";

export const Route = createFileRoute("/salon/conversations/")({
	validateSearch: (search): { filter?: "needs_reply" } =>
		search.filter === "needs_reply" ? { filter: "needs_reply" } : {},
	loaderDeps: ({ search }) => ({ filter: search.filter }),
	loader: async ({ deps }) => {
		const res = await api.api.salon.conversations.$get({
			query: deps.filter === "needs_reply" ? { needsReply: "1" } : {},
		});
		if (!res.ok) throw new Error("could not load conversations");
		return res.json();
	},
	component: ConversationsPage,
});

function ConversationsPage() {
	const { conversations, needsReply } = Route.useLoaderData();
	const { filter } = Route.useSearch();

	return (
		<div className="flex flex-col gap-4">
			<PageHeader
				title="المحادثات"
				description="كل محادثات عملائك مع المساعد، وتتحدث لحالها."
				actions={<NotificationsButton />}
			/>

			<nav
				aria-label="تصفية المحادثات"
				className="flex self-start rounded-lg bg-muted p-1 text-sm"
			>
				<FilterLink active={filter === "needs_reply"} filter="needs_reply">
					تحتاج رد
					{needsReply > 0 ? (
						<span className="rounded-full bg-destructive px-1.5 text-white text-xs leading-5">
							{needsReply.toLocaleString(NUMBER_LOCALE)}
						</span>
					) : null}
				</FilterLink>
				<FilterLink active={!filter}>الكل</FilterLink>
			</nav>

			{conversations.length === 0 ? (
				<div className="flex flex-col items-center gap-2 py-16 text-center">
					<MessagesSquare className="size-8 text-muted-foreground" />
					<p className="text-muted-foreground text-sm">
						{filter === "needs_reply"
							? "ما فيه محادثات تحتاج رد. المساعد ماسك الأمور."
							: "ما فيه محادثات للحين. أول ما يراسل عميل رقم الصالون بتظهر هنا."}
					</p>
				</div>
			) : (
				<Card className="gap-0 divide-y overflow-hidden p-0">
					{conversations.map((c) => (
						<ConversationRow key={c.id} conversation={c} />
					))}
				</Card>
			)}
		</div>
	);
}

function FilterLink({
	active,
	filter,
	children,
}: {
	active: boolean;
	filter?: "needs_reply";
	children: ReactNode;
}) {
	return (
		<Link
			to="/salon/conversations"
			search={filter ? { filter } : {}}
			aria-current={active ? "page" : undefined}
			className={cn(
				"flex items-center gap-1.5 rounded-md px-3 py-1.5 text-muted-foreground",
				active && "bg-background font-medium text-foreground shadow-sm",
			)}
		>
			{children}
		</Link>
	);
}

function ConversationRow({
	conversation: c,
}: {
	conversation: ConversationSummaryDto;
}) {
	const waiting = c.state === "needs_reply";
	const last = c.lastMessage;
	const preview = !last
		? ""
		: last.kind === "text"
			? (last.body ?? "")
			: kindLabel[last.kind];
	return (
		<Link
			to="/salon/conversations/$id"
			params={{ id: c.id }}
			className={cn(
				"flex items-center gap-3 px-4 py-3 hover:bg-muted/50",
				waiting && "bg-destructive/5",
			)}
		>
			<span
				aria-hidden
				className={cn(
					"flex size-10 shrink-0 items-center justify-center rounded-full bg-muted font-medium text-muted-foreground",
					waiting && "bg-destructive/10 text-destructive",
				)}
			>
				{c.customerName ? (
					c.customerName.trim().charAt(0)
				) : (
					<User className="size-5" />
				)}
			</span>
			<div className="flex min-w-0 flex-1 flex-col gap-0.5">
				<div className="flex items-baseline justify-between gap-2">
					<span
						className={cn(
							"truncate",
							waiting ? "font-semibold" : "font-medium",
						)}
						dir={c.customerName ? undefined : "ltr"}
					>
						{customerLabel(c)}
					</span>
					<span
						className={cn(
							"shrink-0 text-xs",
							waiting
								? "font-medium text-destructive"
								: "text-muted-foreground",
						)}
					>
						{timeLabel(c.lastMessageAt)}
					</span>
				</div>
				<p className="truncate text-muted-foreground text-sm">
					{last?.author === "assistant" ? (
						<Bot
							className="me-1 inline size-3.5 align-[-2px]"
							aria-label="المساعد:"
						/>
					) : last?.author === "salon" ? (
						"أنت: "
					) : null}
					{preview}
				</p>
				{waiting && c.handoffReason ? (
					<span className="font-medium text-destructive text-xs">
						تحتاج رد · {reasonLabel[c.handoffReason]}
					</span>
				) : c.state === "salon" ? (
					<span className="text-muted-foreground text-xs">
						{stateLabel.salon}
					</span>
				) : null}
			</div>
		</Link>
	);
}

/** Browsers only allow asking after a click (spec 004, FR-9). */
function NotificationsButton() {
	const supported = typeof Notification !== "undefined";
	const [permission, setPermission] = useState(
		supported ? Notification.permission : "denied",
	);
	if (!supported) return null;
	if (permission === "granted") {
		return (
			<span className="flex items-center gap-1 text-muted-foreground text-sm">
				<Bell className="size-4" />
				الإشعارات مفعّلة
			</span>
		);
	}
	if (permission === "denied") {
		return (
			<span className="flex items-center gap-1 text-muted-foreground text-sm">
				<BellOff className="size-4" />
				الإشعارات مقفلة من المتصفح
			</span>
		);
	}
	return (
		<Button
			size="sm"
			variant="outline"
			onClick={async () =>
				setPermission(await Notification.requestPermission())
			}
		>
			<Bell />
			فعّل الإشعارات
		</Button>
	);
}
