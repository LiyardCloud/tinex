import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { cn } from "@/lib/utils";

/** Prod section title: small uppercase, wide tracking, optional "View all" link. */
export function SectionHeader({
  title,
  href,
  actionLabel = "View all",
  action,
  className,
}: {
  title: string;
  href?: string;
  actionLabel?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex min-h-7 items-center justify-between gap-2 px-0.5", className)}>
      <h2 className="font-semibold text-muted-foreground text-xs uppercase tracking-wider">{title}</h2>
      {action}
      {href && (
        <Link
          href={href}
          className="-me-2 inline-flex h-7 items-center gap-1 rounded-md px-2 text-muted-foreground text-xs outline-none transition-colors hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring"
        >
          {actionLabel}
          <ArrowUpRight className="size-3" />
        </Link>
      )}
    </div>
  );
}
