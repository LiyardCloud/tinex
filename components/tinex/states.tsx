import { CloudOff, type LucideIcon, RotateCw } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { t } from "@/lib/i18n";
import { cn } from "@/lib/utils";

/**
 * Loading state: skeletons in the final layout. Never an empty state while loading
 * (prod flashed "No Accounts" and $0.00 — TNX-32).
 */
export function ScreenSkeleton({ rows = 5 }: { rows?: number }) {
  return (
    <div className="space-y-5" aria-busy="true" aria-label="Loading">
      <Skeleton className="h-40 rounded-xl" />
      <div className="flex gap-3 overflow-hidden">
        {[0, 1, 2].map((i) => (
          <Skeleton key={i} className="h-28 w-[148px] shrink-0 rounded-2xl" />
        ))}
      </div>
      <div className="space-y-2">
        {Array.from({ length: rows }, (_, i) => (
          <Skeleton key={i} className="h-16 rounded-xl" />
        ))}
      </div>
    </div>
  );
}

export function EmptyState({
  icon: Icon,
  title,
  description,
  action,
  className,
}: {
  icon: LucideIcon;
  title: string;
  description?: string;
  action?: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn("flex flex-col items-center gap-2 rounded-xl border border-dashed border-surface-border px-6 py-10 text-center", className)}>
      <span className="mb-1 flex size-11 items-center justify-center rounded-xl bg-surface text-muted-foreground">
        <Icon className="size-5" />
      </span>
      <p className="font-semibold text-sm">{title}</p>
      {description && <p className="max-w-xs text-muted-foreground text-xs">{description}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

/** A card whose data failed to load: says so in place, keeps the rest of the page working (G1). */
export function LoadError({ onRetry, className }: { onRetry: () => void; className?: string }) {
  return (
    <div role="alert" className={cn("flex flex-col items-center gap-2 px-4 py-8 text-center", className)}>
      <CloudOff className="size-6 text-muted-foreground" />
      <p className="font-medium text-sm">{t.shell.loadErrorTitle}</p>
      <p className="max-w-xs text-muted-foreground text-xs">{t.shell.loadErrorHint}</p>
      <Button size="sm" variant="outline" className="mt-1" onClick={onRetry}>
        <RotateCw />
        {t.shell.tryAgain}
      </Button>
    </div>
  );
}
