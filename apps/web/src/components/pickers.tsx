import { CalendarDays, Clock } from "lucide-react";
import { useState } from "react";
import { arSA } from "react-day-picker/locale";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/components/ui/popover";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/components/ui/select";
import { dateLabel } from "@/lib/salon-labels";

/** `YYYY-MM-DD` ↔ a local Date at noon, so time zones never shift the day. */
const toDate = (value: string) => new Date(`${value}T12:00:00`);
const toValue = (date: Date) =>
	`${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, "0")}-${String(date.getDate()).padStart(2, "0")}`;

/**
 * A date field with an Arabic calendar. Works inside plain forms: the value
 * is submitted as `YYYY-MM-DD` under `name`.
 */
export function DatePicker({
	id,
	name,
	defaultValue,
	invalid = false,
	onChange,
}: {
	id: string;
	name: string;
	defaultValue?: string | undefined;
	/** Marks the field when the form needs a date and none was chosen. */
	invalid?: boolean;
	onChange?: (value: string) => void;
}) {
	const [value, setValue] = useState(defaultValue ?? "");
	const [open, setOpen] = useState(false);
	return (
		<Popover open={open} onOpenChange={setOpen}>
			<PopoverTrigger asChild>
				<Button
					id={id}
					type="button"
					variant="outline"
					aria-invalid={invalid || undefined}
					className="h-10 w-full justify-between font-normal aria-invalid:border-destructive aria-invalid:ring-3 aria-invalid:ring-destructive/20"
				>
					{value ? (
						dateLabel(value)
					) : (
						<span className="text-muted-foreground">اختر التاريخ</span>
					)}
					<CalendarDays className="text-muted-foreground" />
				</Button>
			</PopoverTrigger>
			<PopoverContent className="w-auto p-0" align="start">
				<Calendar
					mode="single"
					locale={arSA}
					dir="rtl"
					captionLayout="dropdown"
					startMonth={new Date(2026, 0)}
					endMonth={new Date(2035, 11)}
					selected={value ? toDate(value) : undefined}
					defaultMonth={value ? toDate(value) : new Date()}
					onSelect={(date) => {
						if (!date) return;
						const next = toValue(date);
						setValue(next);
						onChange?.(next);
						setOpen(false);
					}}
					className="[--cell-size:--spacing(9)]"
				/>
			</PopoverContent>
			<input type="hidden" name={name} value={value} />
		</Popover>
	);
}

/** Every half hour of the day, as `HH:MM`. */
const halfHours = Array.from({ length: 48 }, (_, i) => {
	const h = String(Math.floor(i / 2)).padStart(2, "0");
	return `${h}:${i % 2 ? "30" : "00"}`;
});

/** `14:30` → "٢:٣٠ م". */
export function timeLabel12(value: string): string {
	const [h = 0, m = 0] = value.split(":").map(Number);
	const suffix = h < 12 ? "ص" : "م";
	const hour = h % 12 === 0 ? 12 : h % 12;
	return `${hour.toLocaleString("ar-SA")}:${String(m)
		.padStart(2, "0")
		.replace(/\d/g, (d) => Number(d).toLocaleString("ar-SA"))} ${suffix}`;
}

/** A time field as a styled dropdown of half hours. */
export function TimeSelect({
	value,
	onChange,
	label,
}: {
	value: string;
	onChange: (value: string) => void;
	label: string;
}) {
	const options = halfHours.includes(value) ? halfHours : [value, ...halfHours];
	return (
		<Select value={value} onValueChange={onChange}>
			<SelectTrigger aria-label={label} className="h-10 w-full min-w-0">
				<Clock className="text-muted-foreground" />
				<SelectValue />
			</SelectTrigger>
			<SelectContent position="popper" className="max-h-64">
				{options.map((option) => (
					<SelectItem key={option} value={option}>
						{timeLabel12(option)}
					</SelectItem>
				))}
			</SelectContent>
		</Select>
	);
}
