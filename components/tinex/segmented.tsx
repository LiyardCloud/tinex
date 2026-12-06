"use client";

import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";

/**
 * One-of-N switch for plain text options: full width with equal items, or `small` (fits its content, e.g. a
 * currency next to an amount). Options are `[value, label]` pairs. For items with their own colour or a
 * disabled state, use `components/ui/segmented-control` directly.
 */
export function Segmented<T extends string>({
  options,
  value,
  onChange,
  small,
  label,
}: {
  options: readonly (readonly [T, string])[];
  value: T;
  onChange: (v: T) => void;
  small?: boolean;
  /** Accessible name when no visible label names the switch. */
  label?: string;
}) {
  return (
    <SegmentedControl className={small ? "shrink-0" : "w-full"} size={small ? "sm" : undefined} aria-label={label}>
      {options.map(([id, text]) => (
        <SegmentedControlItem key={id} className={small ? undefined : "flex-1"} data-checked={value === id ? "" : undefined} aria-pressed={value === id} onClick={() => onChange(id)}>
          {text}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}
