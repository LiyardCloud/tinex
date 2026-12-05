"use client";

import { FormLabel } from "@/components/tinex/form-actions";
import { IconTile } from "@/components/tinex/icon-tile";
import { CATEGORY_COLORS, CATEGORY_ICON_NAMES, iconByName } from "@/lib/icons";
import { cn } from "@/lib/utils";

/** Colour swatches, 8 × 2 across the full width (C1 rev2). Shared by category and wishlist forms. */
export function ColourPicker({ value, onChange }: { value: string; onChange: (c: string) => void }) {
  return (
    <div>
      <FormLabel>Colour</FormLabel>
      <div role="radiogroup" aria-label="Colour" className="grid grid-cols-8 justify-items-center gap-y-2">
        {CATEGORY_COLORS.map((c) => (
          <button
            key={c}
            type="button"
            role="radio"
            aria-checked={value === c}
            aria-label={c}
            onClick={() => onChange(c)}
            className={cn("size-9 rounded-full outline-none ring-offset-2 ring-offset-background transition focus-visible:ring-2 focus-visible:ring-ring", value === c && "ring-2 ring-foreground")}
            style={{ backgroundColor: c }}
          />
        ))}
      </div>
    </div>
  );
}

/** Icon grid tinted with the chosen colour (C1). Shared by category and wishlist forms. */
export function IconPicker({ value, color, onChange }: { value: string; color: string; onChange: (n: string) => void }) {
  return (
    <div>
      <FormLabel>Icon</FormLabel>
      <div role="radiogroup" aria-label="Icon" className="grid grid-cols-6 gap-1.5 sm:grid-cols-8">
        {CATEGORY_ICON_NAMES.map((n) => {
          const on = value === n;
          return (
            <button
              key={n}
              type="button"
              role="radio"
              aria-checked={on}
              aria-label={n}
              onClick={() => onChange(n)}
              className={cn(
                "flex items-center justify-center rounded-xl border p-1.5 outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
                on ? "border-primary/60 bg-primary/10" : "border-transparent hover:bg-surface-hover",
              )}
            >
              <IconTile icon={iconByName(n)} color={on ? color : "var(--muted-foreground)"} size="sm" />
            </button>
          );
        })}
      </div>
    </div>
  );
}
