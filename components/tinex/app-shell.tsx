"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeftRight, Ellipsis, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Kbd } from "@/components/ui/kbd";
import { Sheet, SheetHeader, SheetPanel, SheetPopup, SheetTitle } from "@/components/ui/sheet";
import { OfflineBanner } from "@/components/tinex/offline-banner";
import { WhatsNew } from "@/components/tinex/whats-new";
import { AddDialogProvider, useAddDialog } from "@/modules/transactions/add-dialog";
import { useAuth } from "@/app/_providers/AuthProvider";
import { t } from "@/lib/i18n";
import { BARE_PATHS, HOME_HREF, isActive, isAddKey, MOBILE_TABS, NAV_GROUPS, NAV_ITEMS } from "@/lib/nav";
import { type NavBadge, useNavBadges } from "@/lib/nav-badges";
import { cn } from "@/lib/utils";

/**
 * App chrome from the prototype shell: desktop sidebar with grouped navigation, phone bottom bar
 * (Home, Transactions, +, Analytics, More) and the More sheet, offline strip above every page.
 * The signed-out landing and sign-in render without it; so does Home for a signed-out visitor on the way to /welcome.
 */
export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const { user, authLoading } = useAuth();
  if (BARE_PATHS.includes(pathname) || (pathname === "/" && !authLoading && !user)) return <>{children}</>;
  return (
    <AddDialogProvider>
      <Shell>{children}</Shell>
      {/* Release notes once per version, `openWhatsNew()` and window.__showWhatsNew (TNX-97). */}
      {user && <WhatsNew />}
    </AddDialogProvider>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const add = useAddDialog();
  const [moreOpen, setMoreOpen] = useState(false);

  // "N" opens the add dialog (desktop keyboard use — TNX-25). The physical key, so it works on any layout (on the
  // Ukrainian one that key types «т» — TNX-125); not while typing, held down, or with another dialog open.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) return;
      if (document.querySelector('[role="dialog"], [role="alertdialog"]')) return;
      if (isAddKey(e)) {
        e.preventDefault();
        add.open();
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [add]);

  const badges = useNavBadges();
  const moreGroups = NAV_GROUPS.map((g) => ({ ...g, items: g.items.filter((i) => !MOBILE_TABS.includes(i.href)) })).filter((g) => g.items.length);
  const moreItems = moreGroups.flatMap((g) => g.items);
  const moreActive = moreItems.some((i) => isActive(pathname, i.href));
  const moreBadge = moreItems.map((i) => badges[i.href]).filter(Boolean) as NavBadge[];

  return (
    <div className="flex min-h-svh">
      {/* Desktop sidebar */}
      <aside className="sticky top-0 hidden h-svh w-60 shrink-0 flex-col border-sidebar-border border-e bg-sidebar text-sidebar-foreground md:flex">
        <Link
          href={HOME_HREF}
          className="flex items-center gap-2 rounded-lg px-5 pt-5 pb-4 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
        >
          <span className="font-bold text-foreground text-lg tracking-tight">{t.app.name}</span>
        </Link>
        <div className="flex gap-2 px-3 pb-3">
          <Button className="flex-1" onClick={() => add.open()}>
            <Plus />
            {t.nav.add}
            <Kbd className="ms-auto">N</Kbd>
          </Button>
          <Button variant="outline" size="icon" aria-label={t.shell.newTransfer} onClick={() => add.open({ mode: "transfer" })}>
            <ArrowLeftRight />
          </Button>
        </div>
        <nav className="flex flex-1 flex-col gap-4 overflow-y-auto px-3 pb-4" aria-label={t.nav.main}>
          {NAV_GROUPS.map((g) => (
            <div key={g.title ?? "top"} className="flex flex-col gap-0.5">
              {g.title && <p className="px-3 pb-1 font-medium text-[11px] text-muted-foreground uppercase tracking-wider">{g.title}</p>}
              {g.items.map((item) => {
                const active = isActive(pathname, item.href);
                const badge = badges[item.href];
                return (
                  <Link
                    key={item.href}
                    href={item.href}
                    aria-current={active ? "page" : undefined}
                    className={cn(
                      "relative flex items-center gap-3 rounded-lg px-3 py-2 text-sm outline-none transition-colors hover:bg-sidebar-accent hover:text-sidebar-accent-foreground focus-visible:ring-2 focus-visible:ring-ring",
                      active && "bg-sidebar-accent font-medium text-sidebar-accent-foreground",
                    )}
                  >
                    {active && <span aria-hidden className="-translate-y-1/2 absolute top-1/2 left-0 h-5 w-0.5 rounded-full bg-primary" />}
                    <item.icon className={cn("size-4", active ? "text-primary" : "opacity-80")} />
                    <span className="flex-1">{item.label}</span>
                    {badge && <CountBadge badge={badge} />}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>

      <div className="min-w-0 flex-1">
        <OfflineBanner />
        {children}
      </div>

      {/* Phone bottom bar: Home, Transactions, +, Analytics, More */}
      <nav aria-label={t.nav.main} className="fixed inset-x-0 bottom-0 z-40 border-surface-border border-t bg-background/75 pb-safe backdrop-blur-md md:hidden">
        <div className="relative mx-auto grid h-16 max-w-lg grid-cols-5 items-center px-2">
          {MOBILE_TABS.slice(0, 2).map((href) => (
            <TabLink key={href} href={href} active={isActive(pathname, href)} />
          ))}
          <div className="flex justify-center">
            <Button
              size="icon"
              aria-label={t.shell.addTransaction}
              onClick={() => add.open()}
              className="-mt-6 size-14 rounded-full shadow-lg shadow-primary/30 ring-4 ring-background active:scale-95 [&_svg]:size-6"
            >
              <Plus />
            </Button>
          </div>
          {MOBILE_TABS.slice(2).map((href) => (
            <TabLink key={href} href={href} active={isActive(pathname, href)} />
          ))}
          <Button
            variant="ghost"
            onClick={() => setMoreOpen(true)}
            className={cn(
              "relative flex h-full flex-col items-center justify-center gap-1 rounded-none font-medium text-[11px] text-muted-foreground hover:bg-transparent focus-visible:text-foreground [&_svg]:size-5",
              moreActive && "text-primary",
            )}
          >
            {moreActive && <NavGlow />}
            <span className="relative">
              <Ellipsis />
              {moreBadge.length > 0 && <Dot tone={moreBadge.some((b) => b.tone === "destructive") ? "destructive" : "warning"} />}
            </span>
            {t.nav.more}
            {moreBadge.length > 0 && <span className="sr-only">: {moreBadge.map((b) => b.label).join(", ")}</span>}
          </Button>
        </div>
      </nav>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetPopup side="bottom">
          <SheetHeader>
            <SheetTitle>{t.nav.more}</SheetTitle>
          </SheetHeader>
          <SheetPanel className="space-y-4 pb-6">
            {moreGroups.map((g) => (
              <section key={g.title} aria-label={g.title}>
                <p className="mb-2 font-medium text-[11px] text-muted-foreground uppercase tracking-wider">{g.title}</p>
                <div className="grid grid-cols-3 gap-2">
                  {g.items.map((item) => {
                    const badge = badges[item.href];
                    return (
                      <Link
                        key={item.href}
                        href={item.href}
                        onClick={() => setMoreOpen(false)}
                        aria-current={isActive(pathname, item.href) ? "page" : undefined}
                        className="relative flex flex-col items-center gap-2 rounded-xl border border-surface-border bg-surface p-3 text-center text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring aria-[current=page]:border-primary/50 aria-[current=page]:text-primary"
                      >
                        <item.icon className="size-5" />
                        {item.short ?? item.label}
                        {badge && <CountBadge badge={badge} className="absolute top-2 right-2" />}
                      </Link>
                    );
                  })}
                </div>
              </section>
            ))}
          </SheetPanel>
        </SheetPopup>
      </Sheet>
    </div>
  );
}

/** Count pill: red = something is wrong (budget over), amber = due today. */
function CountBadge({ badge, className }: { badge: NavBadge; className?: string }) {
  return (
    <span
      title={badge.label}
      aria-label={badge.label}
      className={cn(
        "flex h-5 min-w-5 items-center justify-center rounded-full px-1.5 font-semibold text-[11px] tabular-nums",
        badge.tone === "destructive" ? "bg-destructive text-white" : "bg-warning text-black",
        className,
      )}
    >
      {badge.count}
    </span>
  );
}

function Dot({ tone }: { tone: NavBadge["tone"] }) {
  return <span aria-hidden className={cn("-top-0.5 -right-1 absolute size-2 rounded-full ring-2 ring-background", tone === "destructive" ? "bg-destructive" : "bg-warning")} />;
}

/** Soft primary glow under the active tab (prod bottom bar). */
function NavGlow() {
  return (
    <span
      aria-hidden
      className="pointer-events-none absolute inset-0"
      style={{ background: "radial-gradient(ellipse 80% 60% at 50% 100%, color-mix(in srgb, var(--primary) 22%, transparent) 0%, color-mix(in srgb, var(--primary) 7%, transparent) 60%, transparent 100%)" }}
    />
  );
}

function TabLink({ href, active }: { href: string; active: boolean }) {
  const item = NAV_ITEMS.find((i) => i.href === href);
  if (!item) return null;
  return (
    <Link
      href={href}
      aria-current={active ? "page" : undefined}
      className={cn(
        "relative flex h-full flex-col items-center justify-center gap-1 text-[11px] outline-none transition-colors focus-visible:text-foreground active:scale-95",
        active ? "font-semibold text-primary" : "font-medium text-muted-foreground hover:text-foreground",
      )}
    >
      {active && <NavGlow />}
      <item.icon className={cn("size-5", active && "stroke-[2.5]")} />
      {item.short ?? item.label}
    </Link>
  );
}
