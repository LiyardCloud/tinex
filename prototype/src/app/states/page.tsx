"use client";

import Link from "next/link";
import { CloudOff, RotateCw } from "lucide-react";
import { WidgetCard } from "@/components/dashboard/widget-card";
import { PageSkeleton } from "@/components/page";
import { Button } from "@/components/ui/button";
import { toastManager } from "@/components/ui/toast";

/**
 * Global states (G1), prototype-only: one place to review what every page shares — toasts,
 * a failed load inside a card, loading skeletons, offline, 404 and the crash screen.
 */
const TOASTS = [
  { id: "success", label: "Success", fire: () => toastManager.add({ title: "Transaction added", type: "success" }) },
  {
    id: "undo",
    label: "With Undo",
    fire: () => toastManager.add({ title: "Transaction deleted", description: "Silpo", type: "success", actionProps: { children: "Undo" } }),
  },
  {
    id: "error",
    label: "Error",
    fire: () => toastManager.add({ title: "Couldn't save", description: "Check your connection and try again.", type: "error", actionProps: { children: "Retry" } }),
  },
  { id: "info", label: "Info", fire: () => toastManager.add({ title: "Rates updated", description: "1 USD = 41.5 UAH", type: "info" }) },
];

export default function StatesPage() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-24 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      <header className="mb-6">
        <h1 className="font-heading font-semibold text-2xl tracking-tight">Global states</h1>
        <p className="text-muted-foreground text-sm">Prototype only — what every page shares.</p>
      </header>
      <div className="flex flex-col gap-5 md:grid md:grid-cols-2 md:items-start md:gap-6">
        <div className="flex min-w-0 flex-col gap-5">
          <WidgetCard title="Toasts" className="flex flex-wrap gap-2 p-4">
            {TOASTS.map((t) => (
              <Button key={t.id} size="sm" variant="outline" onClick={t.fire}>
                {t.label}
              </Button>
            ))}
          </WidgetCard>

          <WidgetCard title="Pages" list>
            {[
              { href: "/?offline=1", title: "Offline", hint: "Strip on top of every page; a toast when the network is back." },
              { href: "/nothing-here", title: "Not found", hint: "Old link or a deleted account / budget / list." },
            ].map((r) => (
              <Link key={r.href} href={r.href} className="block px-4 py-3 outline-none hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
                <p className="font-medium text-sm">{r.title}</p>
                <p className="text-muted-foreground text-xs">{r.hint}</p>
              </Link>
            ))}
          </WidgetCard>

          <WidgetCard title="Recent transactions" list>
            <LoadError />
          </WidgetCard>
        </div>
        <div className="flex min-w-0 flex-col gap-3">
          <p className="font-medium text-muted-foreground text-xs uppercase tracking-wider">Loading</p>
          <PageSkeleton />
        </div>
      </div>
    </div>
  );
}

/** A card whose data failed to load: says so in place, keeps the rest of the page working. */
function LoadError() {
  return (
    <div className="flex flex-col items-center gap-2 px-4 py-8 text-center">
      <CloudOff className="size-6 text-muted-foreground" />
      <p className="font-medium text-sm">Couldn&apos;t load this</p>
      <p className="max-w-xs text-muted-foreground text-xs">The rest of the page is up to date. Try again in a moment.</p>
      <Button size="sm" variant="outline" className="mt-1">
        <RotateCw />
        Try again
      </Button>
    </div>
  );
}
