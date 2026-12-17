import { Bell, BellOff } from "lucide-react";
import { useState } from "react";
import { Button } from "@/components/ui/button";

/** Browsers only allow asking after a click (spec 004, FR-9; spec 005, FR-11). */
export function NotificationsButton() {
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
