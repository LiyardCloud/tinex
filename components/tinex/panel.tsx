import { cn } from "@/lib/utils";

/**
 * Prod card: 12px radius, 1px border, card background.
 * - default: solid card (lists, forms)
 * - subtle: translucent surface (account cards, chips) — prod bg-white/[0.03]
 * - tint: colored wash with a glow orb (balance hero) — prod bg-primary/[0.07]
 */
export function Panel({
  variant = "default",
  tint,
  glow = false,
  className,
  children,
  ...props
}: React.HTMLAttributes<HTMLDivElement> & {
  variant?: "default" | "subtle" | "tint";
  /** CSS color for the tint variant. */
  tint?: string;
  glow?: boolean;
}) {
  const color = tint ?? "var(--primary)";
  return (
    <div
      className={cn(
        "relative overflow-hidden rounded-xl border",
        variant === "default" && "border-border bg-card shadow-sm",
        variant === "subtle" && "border-surface-border bg-surface",
        variant === "tint" && "shadow-xl",
        className,
      )}
      style={
        variant === "tint"
          ? {
              backgroundColor: `color-mix(in srgb, ${color} 7%, var(--card))`,
              borderColor: `color-mix(in srgb, ${color} 25%, transparent)`,
              boxShadow: `0 20px 25px -5px color-mix(in srgb, ${color} 10%, transparent)`,
            }
          : undefined
      }
      {...props}
    >
      {glow && (
        <div
          aria-hidden
          className="-top-10 -right-10 pointer-events-none absolute size-40 rounded-full opacity-20 blur-3xl"
          style={{ backgroundColor: color }}
        />
      )}
      {/* Lift content above the orb only when there is one, so layout classes on the panel reach the children. */}
      {glow ? <div className="relative">{children}</div> : children}
    </div>
  );
}

/** List container: rows separated by hairlines, no padding of its own. */
export function ListPanel({ className, children }: { className?: string; children: React.ReactNode }) {
  return (
    <Panel className={cn("p-0", className)}>
      <div className="divide-y divide-divider">{children}</div>
    </Panel>
  );
}
