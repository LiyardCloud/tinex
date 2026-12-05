"use client";

import { cn } from "@/lib/utils";

/** Filter chip: pill, toggles on click. Pressed state is announced, not color-only. */
export function Chip({
  pressed = false,
  onClick,
  children,
  color,
  className,
}: {
  pressed?: boolean;
  onClick?: () => void;
  children: React.ReactNode;
  /** Optional dot color (category, account). */
  color?: string;
  className?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={pressed}
      onClick={onClick}
      className={cn(
        "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 font-medium text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring active:scale-95",
        pressed ? "border-primary/40 bg-primary/15 text-foreground" : "border-surface-border bg-surface text-muted-foreground hover:bg-surface-hover hover:text-foreground",
        className,
      )}
    >
      {color && <span aria-hidden className="size-2 rounded-full" style={{ backgroundColor: color }} />}
      {children}
    </button>
  );
}

/** Chip look for other triggers (menu buttons). */
export const chipClass = (pressed: boolean) =>
  cn(
    "inline-flex h-8 shrink-0 items-center gap-1.5 rounded-full border px-3 font-medium text-xs outline-none transition-colors focus-visible:ring-2 focus-visible:ring-ring",
    pressed ? "border-primary/40 bg-primary/15 text-foreground" : "border-surface-border bg-surface text-muted-foreground hover:bg-surface-hover hover:text-foreground",
  );

/** Horizontal row of chips that scrolls on phones and wraps on desktop. */
export function ChipRow({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("-mx-4 flex gap-2 overflow-x-auto px-4 pb-1 scrollbar-hide md:mx-0 md:flex-wrap md:px-0", className)}>{children}</div>;
}
