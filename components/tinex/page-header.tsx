"use client";

import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { cn } from "@/lib/utils";

/**
 * Prod PageHeader: sticky, blurred, thin primary gradient line on top.
 * Back is a link, so every nested page has a way back (TNX-74).
 */
export function PageHeader({
  title,
  description,
  backHref,
  actions,
  className,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  backHref?: string;
  actions?: React.ReactNode;
  className?: string;
}) {
  return (
    <header
      className={cn(
        "relative sticky top-0 z-30 border-surface-border border-b bg-background/75 backdrop-blur-md",
        "before:absolute before:inset-x-0 before:top-0 before:h-px before:bg-linear-to-r before:from-transparent before:via-primary/30 before:to-transparent",
        className,
      )}
    >
      <div className="mx-auto flex min-h-14 w-full max-w-6xl items-center gap-3 px-4 py-3 md:px-8">
        {backHref && (
          <Link
            href={backHref}
            aria-label="Back"
            className="flex size-8 shrink-0 items-center justify-center rounded-xl bg-surface text-muted-foreground outline-none transition-colors hover:bg-surface-hover hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring active:scale-95"
          >
            <ArrowLeft className="size-4" />
          </Link>
        )}
        <div className="min-w-0 flex-1">
          <h1 className="truncate font-bold text-lg tracking-tight md:text-xl">{title}</h1>
          {description && <p className="mt-0.5 truncate text-muted-foreground text-xs">{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 items-center gap-1.5">{actions}</div>}
      </div>
    </header>
  );
}

/** Page body: same width and gutters everywhere (prod had different widths per page). */
export function PageBody({ className, children }: { className?: string; children: React.ReactNode }) {
  return <main className={cn("mx-auto w-full max-w-6xl space-y-5 px-4 py-5 pb-28 md:px-8 md:pb-10", className)}>{children}</main>;
}
