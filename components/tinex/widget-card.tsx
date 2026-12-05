"use client";

import { Panel } from "@/components/tinex/panel";
import { SectionHeader } from "@/components/tinex/section-header";
import { cn } from "@/lib/utils";

/**
 * Frame of one dashboard widget: title (+ "View all") and body.
 * The title is a darker header strip inside the card, so every widget's top edge is
 * the card edge and blocks line up across columns (brainstorm I3 → I4).
 */
export function WidgetCard({
  title,
  href,
  action,
  list,
  className,
  children,
}: {
  title: string;
  href?: string;
  /** Right side of the header (a badge, a small control). */
  action?: React.ReactNode;
  /** Rows separated by hairlines, no body padding. */
  list?: boolean;
  /** Body padding / layout. */
  className?: string;
  children: React.ReactNode;
}) {
  const body = list ? <div className="divide-y divide-divider">{children}</div> : children;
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
