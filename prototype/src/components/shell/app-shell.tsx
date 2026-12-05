"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { ArrowLeftRight, Ellipsis, Moon, Plus, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Sheet, SheetHeader, SheetPanel, SheetPopup, SheetTitle } from "@/components/ui/sheet";
import { AddDialogProvider, useAddDialog } from "@/components/tinex/add-dialog";
import { WhatsNew } from "@/components/tinex/whats-new";
import { setPrefs, usePrefs } from "@/lib/prefs";
import { cn } from "@/lib/utils";
import { useNavBadges, type NavBadge } from "./nav-badges";
import { isActive, MOBILE_TABS, NAV_GROUPS, NAV_ITEMS } from "./nav-items";
import { OfflineBanner } from "./offline-banner";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  // Signed-out pages (landing) have no app chrome.
  if (pathname.startsWith("/welcome")) return <>{children}</>;
  return (
    <AddDialogProvider>
      <Shell>{children}</Shell>
      <WhatsNew />
    </AddDialogProvider>
  );
}

function Shell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const add = useAddDialog();
  const [moreOpen, setMoreOpen] = useState(false);

  // "N" opens the add dialog (desktop keyboard use — TNX-25).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.metaKey || e.ctrlKey || e.altKey || el.isContentEditable || ["INPUT", "TEXTAREA", "SELECT"].includes(el.tagName)) return;
      if (e.key === "n" || e.key === "N") {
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
        <Link href="/" className="flex items-center gap-2 rounded-lg px-5 pt-5 pb-4 outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset">
          <span className="font-bold text-foreground text-lg tracking-tight">TineX</span>
          <span className="rounded-md border border-surface-border bg-surface px-1.5 py-0.5 text-[10px] text-muted-foreground uppercase tracking-wider">proto</span>
        </Link>
        <div className="flex gap-2 px-3 pb-3">
          <Button className="flex-1" onClick={() => add.open()}>
            <Plus />
            Add
            <kbd className="ms-auto rounded border border-white/20 px-1 font-sans text-[10px] opacity-70">N</kbd>
          </Button>
          <Button variant="outline" size="icon" aria-label="New transfer" onClick={() => add.open({ mode: "transfer" })}>
            <ArrowLeftRight />
          </Button>
        </div>
        <nav className="flex flex-1 flex-col gap-4 overflow-y-auto px-3 pb-4" aria-label="Main">
          {NAV_GROUPS.map((g) => (
            <div key={g.title ?? "top"} className={cn("flex flex-col gap-0.5", g.proto && "mt-auto border-sidebar-border border-t pt-3")}>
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
        <div className="border-sidebar-border border-t p-3">
          <PrototypeSwitches />
        </div>
      </aside>

      <div className="min-w-0 flex-1">
        <OfflineBanner />
        {children}
      </div>

      {/* Mobile bottom bar: Home, Transactions, +, Analytics, More */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-40 border-surface-border border-t bg-background/75 pb-safe backdrop-blur-md md:hidden">
        <div className="relative mx-auto grid h-16 max-w-lg grid-cols-5 items-center px-2">
          {MOBILE_TABS.slice(0, 2).map((href) => (
            <TabLink key={href} href={href} active={isActive(pathname, href)} />
          ))}
          <div className="flex justify-center">
            <button
              type="button"
              aria-label="Add transaction"
              onClick={() => add.open()}
              className="-mt-6 flex size-14 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-lg shadow-primary/30 outline-none ring-4 ring-background transition-transform focus-visible:ring-ring active:scale-95"
            >
              <Plus className="size-6" />
            </button>
          </div>
          {MOBILE_TABS.slice(2).map((href) => (
            <TabLink key={href} href={href} active={isActive(pathname, href)} />
          ))}
          <button
            type="button"
            onClick={() => setMoreOpen(true)}
            className={cn("relative flex h-full flex-col items-center justify-center gap-1 font-medium text-muted-foreground text-xs outline-none focus-visible:text-foreground", moreActive && "text-primary")}
          >
            {moreActive && <NavGlow />}
            <span className="relative">
              <Ellipsis className="size-5" />
              {moreBadge.length > 0 && <Dot tone={moreBadge.some((b) => b.tone === "destructive") ? "destructive" : "warning"} />}
            </span>
            More
            {moreBadge.length > 0 && <span className="sr-only">: {moreBadge.map((b) => b.label).join(", ")}</span>}
          </button>
        </div>
      </nav>

      <Sheet open={moreOpen} onOpenChange={setMoreOpen}>
        <SheetPopup side="bottom">
          <SheetHeader>
            <SheetTitle>More</SheetTitle>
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
            <PrototypeSwitches />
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

/** Prod: soft primary glow under the active tab. */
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
  const item = NAV_ITEMS.find((i) => i.href === href)!;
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

/** Theme toggle — prototype-only control, also in Settings. (A/B variant removed 02.12: A kept.) */
export function PrototypeSwitches({ className }: { className?: string }) {
  const { theme } = usePrefs();
  return (
    <div className={cn("flex items-center gap-2", className)}>
      <Button
        variant="outline"
        size="icon-sm"
        aria-label={theme === "dark" ? "Switch to light theme" : "Switch to dark theme"}
        onClick={() => setPrefs({ theme: theme === "dark" ? "light" : "dark" })}
      >
        {theme === "dark" ? <Sun /> : <Moon />}
      </Button>
    </div>
  );
}
