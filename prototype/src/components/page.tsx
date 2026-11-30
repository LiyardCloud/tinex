import { Construction } from "lucide-react";
import { Empty, EmptyDescription, EmptyHeader, EmptyMedia, EmptyTitle } from "@/components/ui/empty";
import { Skeleton } from "@/components/ui/skeleton";
import { t } from "@/lib/i18n";

export function Page({ title, actions, children }: { title: string; actions?: React.ReactNode; children?: React.ReactNode }) {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-8 md:px-8 md:pt-10">
      <header className="mb-6 flex items-center justify-between gap-3">
        <h1 className="font-heading font-semibold text-2xl tracking-tight">{title}</h1>
        {actions}
      </header>
      {children}
    </div>
  );
}

export function ComingSoon({ ticket }: { ticket: string }) {
  return (
    <Empty className="rounded-2xl border border-dashed">
      <EmptyHeader>
        <EmptyMedia variant="icon">
          <Construction />
        </EmptyMedia>
        <EmptyTitle>{t.common.comingSoon}</EmptyTitle>
        <EmptyDescription>{ticket}</EmptyDescription>
      </EmptyHeader>
    </Empty>
  );
}

export function PageSkeleton() {
  return (
    <div className="flex flex-col gap-3" aria-label={t.common.loading}>
      <Skeleton className="h-24 rounded-2xl" />
      <Skeleton className="h-14 rounded-xl" />
      <Skeleton className="h-14 rounded-xl" />
      <Skeleton className="h-14 rounded-xl" />
    </div>
  );
}
