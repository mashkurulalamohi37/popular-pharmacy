import * as React from "react";
import { format, isValid, parse } from "date-fns";
import { Calendar as CalendarIcon } from "lucide-react";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";

/** Parse API / form value to a Date (invalid → undefined). */
export function parseDateInputValue(value: string | null | undefined): Date | undefined {
  if (!value?.trim()) return undefined;
  const isoPart = value.trim().split("T")[0];
  const fromIso = parse(isoPart, "yyyy-MM-dd", new Date());
  if (isValid(fromIso)) return fromIso;
  const fallback = new Date(value);
  return isValid(fallback) ? fallback : undefined;
}

/** Normalize to `yyyy-MM-dd` for API storage. */
export function normalizeDateInputValue(value: string | null | undefined): string {
  const d = parseDateInputValue(value);
  return d ? format(d, "yyyy-MM-dd") : "";
}

export interface DatePickerInputProps {
  value: string;
  onChange: (value: string) => void;
  placeholder?: string;
  disabled?: boolean;
  className?: string;
  /** Earliest selectable day (e.g. today for future-only fields). */
  fromDate?: Date;
  /** Latest selectable day. */
  toDate?: Date;
}

export function DatePickerInput({
  value,
  onChange,
  placeholder = "Pick a date",
  disabled = false,
  className,
  fromDate,
  toDate,
}: DatePickerInputProps) {
  const [open, setOpen] = React.useState(false);
  const selected = parseDateInputValue(value);

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="outline"
          disabled={disabled}
          className={cn(
            "w-full justify-start gap-2 px-3 font-normal",
            !selected && "text-muted-foreground",
            className
          )}
        >
          <CalendarIcon className="h-4 w-4 shrink-0 opacity-70" />
          <span className="truncate">
            {selected ? format(selected, "dd/MM/yyyy") : placeholder}
          </span>
        </Button>
      </PopoverTrigger>
      <PopoverContent className="w-auto p-0" align="start">
        <Calendar
          mode="single"
          selected={selected}
          onSelect={(day) => {
            if (day) {
              onChange(format(day, "yyyy-MM-dd"));
              setOpen(false);
            }
          }}
          disabled={
            fromDate || toDate
              ? [
                  ...(fromDate ? [{ before: fromDate }] : []),
                  ...(toDate ? [{ after: toDate }] : []),
                ]
              : undefined
          }
          initialFocus
        />
      </PopoverContent>
    </Popover>
  );
}
