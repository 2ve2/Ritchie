import type { MessageDto } from "@ritchie/shared";
import {
	createFileRoute,
	Link,
	notFound,
	useRouter,
} from "@tanstack/react-router";
import { cn } from "cn";
import { ArrowRight, Bot, CircleAlert, Hand, User } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { api } from "@/lib/api";
import {
	clockLabel,
	customerLabel,
	dayLabel,
	kindLabel,
	reasonLabel,
	stateLabel,
} from "@/lib/conversations";
import { formatPhone } from "@/lib/whatsapp";

export const Route = createFileRoute("/salon/conversations/$id")({
	loader: async ({ params }) => {
		const res = await api.api.salon.conversations[":id"].$get({
			param: { id: params.id },
		});
		// Another salon's or a deleted conversation is simply not found.
		if (res.status === 404) throw notFound();
		if (!res.ok) throw new Error("could not load the conversation");
		return res.json();
	},
	component: ConversationPage,
});

const authorLabel: Record<MessageDto["author"], string> = {
	customer: "العميل",
	assistant: "المساعد",
	salon: "أنت",
};

function ConversationPage() {
	const { conversation, messages } = Route.useLoaderData();
	const router = useRouter();
	const [busy, setBusy] = useState(false);
	const routes = api.api.salon.conversations[":id"];
	const param = { id: conversation.id };

	async function act(action: "take-over" | "give-back") {
		setBusy(true);
		await (action === "take-over"
			? routes["take-over"].$post({ param })
			: routes["give-back"].$post({ param }));
		setBusy(false);
		await router.invalidate();
	}

	return (
		<div className="flex flex-col gap-4">
			<Link
				to="/salon/conversations"
				className="flex items-center gap-1 self-start text-muted-foreground text-sm hover:text-foreground"
			>
				<ArrowRight className="size-4" />
				المحادثات
			</Link>

			<Card className="gap-4 py-4">
				<CardContent className="flex flex-col gap-4 px-4">
					<div className="flex items-center gap-3">
						<span
							aria-hidden
							className="flex size-11 shrink-0 items-center justify-center rounded-full bg-muted font-medium text-muted-foreground text-lg"
						>
							{conversation.customerName ? (
								conversation.customerName.trim().charAt(0)
							) : (
								<User className="size-5" />
							)}
						</span>
						<div className="flex min-w-0 flex-col">
							<h1
								className="truncate font-semibold text-lg"
								dir={conversation.customerName ? undefined : "ltr"}
							>
								{customerLabel(conversation)}
							</h1>
							{conversation.phone && conversation.customerName ? (
								<span className="text-muted-foreground text-sm">
									<bdi dir="ltr">{formatPhone(conversation.phone)}</bdi>
								</span>
							) : null}
						</div>
					</div>

					<div
						className={cn(
							"flex flex-col gap-3 rounded-lg p-3 sm:flex-row sm:items-center sm:justify-between",
							conversation.state === "needs_reply"
								? "bg-destructive/10"
								: "bg-muted",
						)}
					>
						<div className="flex items-start gap-2 text-sm">
							{conversation.state === "assistant" ? (
								<Bot className="mt-0.5 size-4 shrink-0" />
							) : conversation.state === "needs_reply" ? (
								<CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
							) : (
								<Hand className="mt-0.5 size-4 shrink-0" />
							)}
							<div className="flex flex-col gap-0.5">
								<span
									className={cn(
										"font-medium",
										conversation.state === "needs_reply" && "text-destructive",
									)}
								>
									{stateLabel[conversation.state]}
									{conversation.handoffReason
										? ` · ${reasonLabel[conversation.handoffReason]}`
										: ""}
								</span>
								<span className="text-muted-foreground">
									{conversation.state === "assistant"
										? "المساعد يرد في هذي المحادثة."
										: "المساعد ساكت هنا. رد على العميل من الواتساب في جوالك."}
								</span>
							</div>
						</div>
						{conversation.state === "assistant" ? (
							<Button
								variant="outline"
								disabled={busy}
								onClick={() => act("take-over")}
								className="w-full sm:w-auto"
							>
								<Hand />
								استلم المحادثة
							</Button>
						) : (
							<Button
								disabled={busy}
								onClick={() => act("give-back")}
								className="w-full sm:w-auto"
							>
								<Bot />
								رجّع المساعد
							</Button>
						)}
					</div>
				</CardContent>
			</Card>

			{messages.length === 0 ? (
				<p className="py-8 text-center text-muted-foreground text-sm">
					ما فيه رسائل.
				</p>
			) : (
				<ol className="flex flex-col gap-2">
					{messages.map((m, i) => {
						const day = dayLabel(m.sentAt);
						const newDay =
							i === 0 || dayLabel(messages[i - 1]?.sentAt ?? "") !== day;
						const ours = m.author !== "customer";
						return (
							<li key={m.id} className="flex flex-col">
								{newDay ? (
									<span className="my-2 self-center rounded-full bg-muted px-3 py-0.5 text-muted-foreground text-xs">
										{day}
									</span>
								) : null}
								<div
									className={cn(
										"flex max-w-[85%] flex-col gap-1 rounded-2xl px-3 py-2 sm:max-w-[70%]",
										ours
											? "self-end rounded-se-sm"
											: "self-start rounded-ss-sm",
										m.author === "customer" && "bg-muted",
										m.author === "assistant" && "bg-primary/10",
										m.author === "salon" &&
											"bg-primary text-primary-foreground",
									)}
								>
									{ours ? (
										<span
											className={cn(
												"flex items-center gap-1 font-medium text-xs",
												m.author === "assistant"
													? "text-muted-foreground"
													: "text-primary-foreground/80",
											)}
										>
											{m.author === "assistant" ? (
												<Bot className="size-3.5" />
											) : null}
											{authorLabel[m.author]}
										</span>
									) : null}
									<p className="whitespace-pre-wrap text-sm" dir="auto">
										{m.kind === "text" ? (
											m.body
										) : (
											<span className="italic">
												{kindLabel[m.kind]}
												{m.body ? `: ${m.body}` : ""}
											</span>
										)}
									</p>
									<span
										className={cn(
											"self-end text-[11px]",
											m.author === "salon"
												? "text-primary-foreground/70"
												: "text-muted-foreground",
										)}
									>
										{clockLabel(m.sentAt)}
									</span>
								</div>
							</li>
						);
					})}
				</ol>
			)}
		</div>
	);
}
