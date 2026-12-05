"use client";

import { createPortal } from "react-dom";
import { Button } from "@/components/ui/button";
import { useLab } from "@/lib/lab";
import { cn } from "@/lib/utils";

const SIDES = ["panel", "flat"] as const;

/**
 * Desktop two-column forms: the left column (amount, name, date) is the main part,
 * account and category sit in a recessed side panel (brainstorm I3). `?fside=panel|flat`.
 * I4: the type switch is the first row of the left column; the panel's top edge lines up with it.
 */
export function useFormSide() {
  const side = useLab("fside", SIDES, "panel");
  return side === "panel"
    ? {
        left: "",
        // When the window is too short, only the side panel scrolls; amount and name stay put (I6).
        right: "md:max-h-[calc(100dvh-12rem)] md:self-start md:overflow-y-auto md:rounded-2xl md:bg-muted md:p-4 md:[scrollbar-width:thin] md:dark:bg-black/25",
      }
    : { left: "", right: "" };
}

/**
 * Bottom button of the add/edit forms: only the main action, full width (brainstorm I3:
 * "only Add" won over "Cancel + Add"). In a dialog closing is the ✕ in the corner;
 * inline (no `target`) a Cancel shows next to it when `onCancel` is given.
 *
 * With `target` (the dialog footer) the row renders there: it never scrolls,
 * never covers the form and keeps the same inset at the bottom as at the sides.
 * The submit button is tied to the form by `formId`.
 */
export function FormActions({
  formId,
  target,
  submitLabel,
  disabled,
  onCancel,
  extra,
  leading,
  className,
}: {
  /** A small action left of the submit button in the same row (Delete in edit mode). */
  leading?: React.ReactNode;
  formId: string;
  target?: HTMLElement | null;
  submitLabel: string;
  disabled?: boolean;
  onCancel?: () => void;
  /** e.g. Delete in edit mode, shown above the row. */
  extra?: React.ReactNode;
  className?: string;
}) {
  const cancel = !target && onCancel;
  const row = (
    <div className={cn("flex flex-col gap-2", className)}>
      {extra}
      <div className={cn("grid gap-2", cancel ? "grid-cols-2" : leading ? "grid-cols-[auto_1fr]" : "grid-cols-1")}>
        {!cancel && leading}
        {cancel && (
          <Button type="button" variant="outline" size="xl" onClick={onCancel}>
            Cancel
          </Button>
        )}
        <Button type="submit" form={formId} size="xl" disabled={disabled}>
          {submitLabel}
        </Button>
      </div>
    </div>
  );
  return target ? createPortal(row, target) : row;
}
/** The one label style of the forms — same as FieldLabel (Name, Date, Time). */
export function FormLabel({ children, className }: { children: React.ReactNode; className?: string }) {
  return <p className={cn("mb-2 font-medium text-base/4.5 text-foreground sm:text-sm/4", className)}>{children}</p>;
}
