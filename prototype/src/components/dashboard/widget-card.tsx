"use client";

import { Panel } from "@/components/tinex/panel";
import { SectionHeader } from "@/components/tinex/section-header";
import { useLab } from "@/lib/lab";
import { cn } from "@/lib/utils";

const HEADS = ["card", "out"] as const;

/**
 * Frame of one dashboard widget: title (+ "View all") and body.
 * card: the title is a darker header strip inside the card, so every widget's top edge is
 *   the card edge and blocks line up across columns (brainstorm I3).
 * out: the title sits above the card (prod style, I2).
 * Pick with `?whead=card|out`.
 */
export function WidgetCard({
  title,
  href,
  action,
  list,
  bare,
  variant = "default",
  className,
  children,
}: {
  title: string;
  href?: string;
  /** Right side of the header (a badge, a small control). */
  action?: React.ReactNode;
  /** Rows separated by hairlines, no body padding. */
  list?: boolean;
  /** `out` mode: no card around the body (tiles that are cards themselves). */
  bare?: boolean;
  /** Card style in `out` mode; `card` mode always uses the solid card. */
  variant?: "default" | "subtle";
  /** Body padding / layout. */
  className?: string;
  children: React.ReactNode;
}) {
  const head = useLab("whead", HEADS, "card");
  const body = list ? (
    <div className="divide-y divide-divider">{children}</div>
  ) : (
    children
  );
  if (head === "out") {
    return (
      <section className="space-y-2">
        <SectionHeader title={title} href={href} action={action} />
        {bare ? (
          <div className={className}>{body}</div>
        ) : (
          <Panel variant={variant} className="p-0">
            <div className={cn(!list && className)}>{body}</div>
          </Panel>
        )}
      </section>
    );
  }
  return (
    <Panel className="p-0">
      <section>
        <SectionHeader
          title={title}
          href={href}
          action={action}
          className="min-h-10 border-divider border-b bg-muted px-4 dark:bg-black/25"
        />
        <div className={cn(!list && className)}>{body}</div>
      </section>
    </Panel>
  );
}
