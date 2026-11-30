"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useState } from "react";
import { Ellipsis, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetHeader, SheetPanel, SheetPopup, SheetTitle } from "@/components/ui/sheet";
import { AddTransactionDialog } from "@/components/transactions/add-transaction-dialog";
import { cn } from "@/lib/utils";
import { t } from "@/lib/i18n";
import { isActive, NAV_ITEMS } from "./nav-items";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const [addOpen, setAddOpen] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);

  const primary = NAV_ITEMS.filter((i) => i.primary);
  const secondary = NAV_ITEMS.filter((i) => !i.primary);
  const moreActive = secondary.some((i) => isActive(pathname, i.href));

  return (
    <div className="flex min-h-svh">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col border-e bg-sidebar text-sidebar-foreground md:flex">
        <div className="flex items-baseline gap-2 px-5 pt-5 pb-4">
          <span className="font-heading font-semibold text-foreground text-lg">{t.app.name}</span>
          <span className="text-muted-foreground text-xs">{t.app.tagline}</span>
        </div>
        <div className="px-3 pb-3">
          <Button className="w-full" onClick={() => setAddOpen(true)}>
            <Plus />
            {t.tx.add}
          </Button>
        </div>
        <nav className="flex flex-1 flex-col gap-0.5 overflow-y-auto px-3 pb-4" aria-label="Main">
          {NAV_ITEMS.map((item) => {
            const active = isActive(pathname, item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={cn(
                  "flex items-center gap-3 rounded-lg px-3 py-2 text-sm outline-none transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-ring",
                  active && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
                )}
              >
                <item.icon className="size-4 opacity-80" />
                {item.label}
              </Link>
            );
          })}
        </nav>
      </aside>

      <main className="min-w-0 flex-1 pb-[calc(4.5rem+env(safe-area-inset-bottom))] md:pb-0">{children}</main>

      {/* Mobile bottom bar */}
      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-40 border-t bg-background/90 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
      >
        <div className="mx-auto grid h-16 max-w-md grid-cols-5 items-center">
          {primary.slice(0, 2).map((item) => (
            <BottomLink key={item.href} href={item.href} label={item.label} icon={item.icon} active={isActive(pathname, item.href)} />
          ))}
          <div className="flex justify-center">
            <Button size="icon-lg" className="size-12 rounded-full" aria-label={t.tx.add} onClick={() => setAddOpen(true)}>
              <Plus className="size-6" />
            </Button>
          </div>
          {primary.slice(2).map((item) => (
            <BottomLink key={item.href} href={item.href} label={item.label} icon={item.icon} active={isActive(pathname, item.href)} />
          ))}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={cn(
              "flex flex-col items-center gap-1 text-[11px] text-muted-foreground outline-none focus-visible:text-foreground",
              moreActive && "text-foreground",
            )}
          >
            <Ellipsis className="size-5" />
            {t.nav.more}
          </button>
        </div>
      </nav>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetPopup side="bottom">
          <SheetHeader>
            <SheetTitle>{t.nav.more}</SheetTitle>
          </SheetHeader>
          <SheetPanel>
            <div className="grid grid-cols-3 gap-2 pb-2">
              {secondary.map((item) => (
                <Link
                  key={item.href}
                  href={item.href}
                  onClick={() => setMoreOpen(false)}
                  aria-current={isActive(pathname, item.href) ? "page" : undefined}
                  className="flex flex-col items-center gap-2 rounded-xl border p-3 text-center text-sm aria-[current=page]:border-primary aria-[current=page]:bg-accent"
                >
                  <item.icon className="size-5 opacity-80" />
                  {item.label}
                </Link>
              ))}
            </div>
          </SheetPanel>
        </SheetPopup>
      </Sheet>

      <AddTransactionDialog open={addOpen} onOpenChange={setAddOpen} />
    </div>
  );
}

function BottomLink({ href, label, icon: Icon, active }: { href: string; label: string; icon: React.ComponentType<{ className?: string }>; active: boolean }) {
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "flex flex-col items-center gap-1 text-[11px] text-muted-foreground outline-none focus-visible:text-foreground",
        active && "text-foreground",
      )}
    >
      <Icon className="size-5" />
      {label}
    </Link>
  );
}
