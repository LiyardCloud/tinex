"use client";

import { CalendarDays } from "lucide-react";
import { useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import { Calendar } from "@/components/ui/calendar";
import { InputGroup, InputGroupAddon, InputGroupInput } from "@/components/ui/input-group";
import { Input } from "@/components/ui/input";
import { Popover, PopoverPopup, PopoverTrigger } from "@/components/ui/popover";
import { formatDay, parseDay, parseTime } from "@/lib/date-format";
import { usePrefs } from "@/lib/prefs";

const PLACEHOLDER = { dmy: "DD.MM.YYYY", mdy: "MM/DD/YYYY", ymd: "YYYY-MM-DD" } as const;

const toDate = (ymd: string) => {
  const [y, m, d] = ymd.split("-").map(Number);
  return new Date(y, m - 1, d);
};
const toYmd = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

/**
 * A day field (TNX-126): writes the day in the format from Settings (DD.MM.YYYY by default) whatever the browser
 * language, typed by hand or picked in the calendar. `value` / `onChange` are `YYYY-MM-DD`, like the native date input
 * it replaces; a typed day is passed on as soon as it is a real day. Text that is not a day on blur (a half-typed
 * year) puts back the day the field had before editing.
 * `min` / `max` grey out days in the calendar; a typed day outside them is passed on for the form to flag.
 */
export function DateField({
  value,
  onChange,
  min,
  max,
  optional,
  "aria-invalid": invalid,
  "aria-label": ariaLabel,
}: {
  value: string;
  onChange: (ymd: string) => void;
  min?: string;
  max?: string;
  /** Empty is a value (an end date): clearing the text passes "". */
  optional?: boolean;
  "aria-invalid"?: boolean;
  "aria-label"?: string;
}) {
  const { dateFormat } = usePrefs();
  const [draft, setDraft] = useState<string | null>(null);
  const [open, setOpen] = useState(false);
  const before = useRef(value);

  const type = (text: string) => {
    setDraft(text);
    if (optional && !text.trim()) return onChange("");
    const ymd = parseDay(text, dateFormat);
    if (ymd && ymd !== value) onChange(ymd);
  };

  const disabled = [...(min ? [{ before: toDate(min) }] : []), ...(max ? [{ after: toDate(max) }] : [])];
  const selected = value ? toDate(value) : undefined;

  return (
    <InputGroup>
      <InputGroupInput
        inputMode="decimal"
        autoComplete="off"
        placeholder={PLACEHOLDER[dateFormat]}
        aria-label={ariaLabel}
        aria-invalid={invalid}
        value={draft ?? formatDay(value, dateFormat)}
        onFocus={() => (before.current = value)}
        onChange={(e) => type(e.target.value)}
        onBlur={() => {
          if (draft !== null && !(optional && !draft.trim()) && !parseDay(draft, dateFormat) && value !== before.current) onChange(before.current);
          setDraft(null);
        }}
      />
      <InputGroupAddon align="inline-end">
        <Popover open={open} onOpenChange={setOpen}>
          <PopoverTrigger render={<Button type="button" variant="ghost" size="icon-xs" aria-label="Pick a day" />}>
            <CalendarDays />
          </PopoverTrigger>
          <PopoverPopup align="end">
            <Calendar
              data-slot="calendar"
              mode="single"
              weekStartsOn={1}
              selected={selected}
              defaultMonth={selected}
              disabled={disabled}
              onSelect={(d: Date | undefined) => {
                if (d) onChange(toYmd(d));
                setDraft(null);
                setOpen(false);
              }}
            />
          </PopoverPopup>
        </Popover>
      </InputGroupAddon>
    </InputGroup>
  );
}

/**
 * A time field (TNX-126): 24 hours whatever the browser language («9:30», «0930», «21.30» are read on typing).
 * `value` / `onChange` are `HH:MM`; text that is not a time goes back to `value` on blur.
 */
export function TimeField({ value, onChange, "aria-label": ariaLabel }: { value: string; onChange: (hhmm: string) => void; "aria-label"?: string }) {
  const [draft, setDraft] = useState<string | null>(null);
  return (
    <Input
      inputMode="decimal"
      autoComplete="off"
      placeholder="HH:MM"
      aria-label={ariaLabel}
      value={draft ?? value}
      onChange={(e) => {
        setDraft(e.target.value);
        const t = parseTime(e.target.value);
        if (t && t !== value) onChange(t);
      }}
      onBlur={() => setDraft(null)}
    />
  );
}
