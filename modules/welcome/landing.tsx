"use client";

import { useMemo } from "react";
import Link from "next/link";
import { CalendarClock, Coins, FileUp, Gauge, LayoutDashboard, type LucideIcon, Wallet } from "lucide-react";
import { Button } from "@/components/ui/button";
import { IconTile } from "@/components/tinex/icon-tile";
import { PrefsOverride } from "@/lib/prefs";
import { cn } from "@/lib/utils";
import { AccountsWidget, AttentionWidget, BudgetsWidget, buildCtx, type DashCtx, HeroWidget } from "@/modules/dashboard/widgets";
import { buildFinanceData } from "@/modules/finance";
import { DEMO_BASE, demoFinanceInput } from "./demo-data";

export const SIGN_IN_HREF = "/auth";
export const SIGN_UP_HREF = "/auth?mode=signup";

/**
 * Signed-out landing (TNX-99, prototype `/welcome?v=full`): hero with the balance card, one section per feature
 * with the real dashboard widget next to the text, three smaller cards, the final call to action.
 * The previews are the real widgets on static demo data (`demo-data.ts`), made inert; no Firebase reads.
 * Money in USD, en-US, whatever the visitor's saved prefs say.
 */
export function Landing() {
  return (
    <PrefsOverride value={{ baseCurrency: DEMO_BASE, locale: "en-US" }}>
      <Full />
    </PrefsOverride>
  );
}

function useDemoCtx(): DashCtx {
  return useMemo(() => {
    const now = new Date();
    return buildCtx(buildFinanceData(demoFinanceInput(now)), DEMO_BASE, now);
  }, []);
}

function Logo({ className }: { className?: string }) {
  return <span className={cn("font-bold text-foreground text-xl tracking-tight", className)}>TineX</span>;
}

function Actions({ className }: { className?: string }) {
  return (
    <div className={cn("flex gap-3", className)}>
      <Button size="lg" className="flex-1 md:flex-none" render={<Link href={SIGN_UP_HREF} />}>
        Create account
      </Button>
      <Button size="lg" variant="outline" className="flex-1 md:flex-none" render={<Link href={SIGN_IN_HREF} />}>
        Sign in
      </Button>
    </div>
  );
}

/** The real widgets, not clickable or focusable (their links stay out of the tab order). */
function Preview({ children, className }: { children: React.ReactNode; className?: string }) {
  return (
    <div inert aria-hidden className={cn("relative flex select-none flex-col gap-3", className)}>
      {children}
    </div>
  );
}

function HeroCopy({ className }: { className?: string }) {
  return (
    <div className={className}>
      <h1 className="font-heading font-semibold text-3xl leading-tight tracking-tight md:text-5xl">
        Know what you can spend.
        <br />
        <span className="text-muted-foreground">And where it goes.</span>
      </h1>
      <p className="mt-4 max-w-md text-muted-foreground text-sm md:text-base">
        All your cards, cash and savings in one balance. Budgets that warn you early. Bank statements in, no typing.
      </p>
    </div>
  );
}

interface Feature {
  icon: LucideIcon;
  color: string;
  title: string;
  text: string;
  preview: (ctx: DashCtx) => React.ReactNode;
}

const FEATURES: Feature[] = [
  {
    icon: Wallet,
    color: "var(--primary)",
    title: "One balance for every account",
    text: "Cards, cash and savings in different currencies, counted in your base currency. Available money is separate from savings.",
    preview: (c) => <AccountsWidget ctx={c} />,
  },
  {
    icon: CalendarClock,
    color: "var(--warning)",
    title: "See what needs attention",
    text: "Budgets close to the limit, payments due this week, an account below zero — on the first screen, before it becomes a problem.",
    preview: (c) => <AttentionWidget ctx={c} />,
  },
  {
    icon: Gauge,
    color: "var(--income)",
    title: "Budgets that warn early",
    text: "A monthly limit per category. The ring fills as you spend and turns red when you go over.",
    preview: (c) => <BudgetsWidget ctx={c} />,
  },
];

const MORE: { icon: LucideIcon; title: string; text: string }[] = [
  { icon: FileUp, title: "Import statements", text: "Monobank CSV and PrivatBank PDF. Duplicates are skipped." },
  { icon: LayoutDashboard, title: "Phone and desktop", text: "Installs as an app. Two-column layout on a big screen." },
  { icon: Coins, title: "Several currencies", text: "Live exchange rates. Transfers show what you lost on conversion." },
];

function Full() {
  const ctx = useDemoCtx();
  return (
    <div className="min-h-svh w-full">
      <header className="sticky top-0 z-10 border-divider border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 md:px-8">
          <Logo />
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" render={<Link href={SIGN_IN_HREF} />}>
              Sign in
            </Button>
            <Button size="sm" className="hidden md:inline-flex" render={<Link href={SIGN_UP_HREF} />}>
              Create account
            </Button>
          </div>
        </div>
      </header>

      <section className="mx-auto grid max-w-6xl gap-10 px-4 pt-10 pb-16 md:grid-cols-2 md:items-center md:gap-16 md:px-8 md:pt-20 md:pb-24">
        <div>
          <HeroCopy />
          <Actions className="mt-8" />
        </div>
        {/* Only the balance here (no Runway): budgets get their own section below. */}
        <Preview>
          <HeroWidget ctx={ctx} runway={false} />
        </Preview>
      </section>

      <div className="mx-auto flex max-w-6xl flex-col gap-16 px-4 pb-16 md:gap-24 md:px-8 md:pb-24">
        {FEATURES.map((f, i) => (
          <section key={f.title} className="grid gap-6 md:grid-cols-2 md:items-center md:gap-16">
            <div className={cn(i % 2 === 1 && "md:order-2")}>
              <IconTile icon={f.icon} color={f.color} />
              <h2 className="mt-4 font-heading font-semibold text-2xl tracking-tight">{f.title}</h2>
              <p className="mt-2 max-w-md text-muted-foreground text-sm md:text-base">{f.text}</p>
            </div>
            <Preview>{f.preview(ctx)}</Preview>
          </section>
        ))}

        <section className="grid gap-3 md:grid-cols-3 md:gap-6">
          {MORE.map((m) => (
            <div key={m.title} className="rounded-xl border border-surface-border bg-surface p-4">
              <m.icon className="size-5 text-primary" />
              <p className="mt-3 font-medium text-sm">{m.title}</p>
              <p className="mt-1 text-muted-foreground text-xs">{m.text}</p>
            </div>
          ))}
        </section>

        <section className="flex flex-col items-center gap-6 rounded-2xl border border-surface-border bg-muted px-6 py-12 text-center dark:bg-black/25">
          <h2 className="font-heading font-semibold text-2xl tracking-tight md:text-3xl">Start with one account.</h2>
          <p className="-mt-3 max-w-sm text-muted-foreground text-sm">Add the rest when you need them.</p>
          <Actions className="w-full max-w-sm justify-center" />
        </section>
      </div>

      <footer className="border-divider border-t">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-6 text-muted-foreground text-xs md:px-8">
          <span>© 2026 TineX</span>
          <Link href={SIGN_IN_HREF} className="hover:text-foreground">
            Sign in
          </Link>
        </div>
      </footer>
    </div>
  );
}
