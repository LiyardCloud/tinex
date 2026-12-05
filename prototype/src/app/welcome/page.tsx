"use client";

import { useMemo } from "react";
import Link from "next/link";
import { CalendarClock, Coins, FileUp, Gauge, LayoutDashboard, type LucideIcon, Wallet } from "lucide-react";
import { AccountsWidget, AttentionWidget, BudgetsWidget, buildCtx, type DashCtx, HeroWidget } from "@/components/dashboard/widgets";
import { IconTile } from "@/components/tinex/icon-tile";
import { Button } from "@/components/ui/button";
import { useLab } from "@/lib/lab";
import { useMockData } from "@/lib/mock/store";
import type { MockData } from "@/lib/mock/types";
import { convert } from "@/lib/rates";
import { PrefsOverride, usePrefs } from "@/lib/prefs";
import { cn } from "@/lib/utils";

const VARIANTS = ["short", "full"] as const;

/**
 * Landing for signed-out users (L1). Two options, `?v=short|full`:
 * No Runway on the hero card here (L1 comment). Money in USD, en-US.
 * - short: one screen — value line, a live piece of the dashboard, Create account / Sign in.
 * - full: the same hero, then one section per feature, each with the real widget next to the text.
 * The previews are the real dashboard widgets on demo data, made inert (no images to keep in sync).
 */
export default function WelcomePage() {
  // Demo money in dollars for every visitor (L1 comment), whatever the saved prefs say.
  return (
    <PrefsOverride value={{ baseCurrency: "USD", locale: "en-US" }}>
      <Welcome />
    </PrefsOverride>
  );
}

function Welcome() {
  const v = useLab("v", VARIANTS, "short");
  const data = useMockData();
  const { baseCurrency } = usePrefs();
  const ctx = useMemo(() => (data ? buildCtx(inDollars(data), baseCurrency) : null), [data, baseCurrency]);
  return v === "full" ? <Full ctx={ctx} /> : <Short ctx={ctx} />;
}

/**
 * Landing demo data: the hryvnia accounts become dollar accounts (amounts converted), so every
 * figure on the page — balance, accounts, budgets — reads in USD (L1 comment). EUR stays: one
 * foreign account still shows that currencies mix.
 */
function inDollars(d: MockData): MockData {
  const uah = new Set(d.accounts.filter((a) => a.currency === "UAH").map((a) => a.id));
  const usd = (n: number) => Math.round(convert(n, "UAH", "USD") * 100) / 100;
  return {
    ...d,
    accounts: d.accounts.map((a) => (uah.has(a.id) ? { ...a, currency: "USD" as const, initialBalance: usd(a.initialBalance) } : a)),
    transactions: d.transactions.map((t) => (uah.has(t.accountId) ? { ...t, amount: usd(t.amount) } : t)),
    transfers: d.transfers.map((t) => ({
      ...t,
      amountFrom: uah.has(t.fromAccountId) ? usd(t.amountFrom) : t.amountFrom,
      amountTo: uah.has(t.toAccountId) ? usd(t.amountTo) : t.amountTo,
      fee: uah.has(t.fromAccountId) ? usd(t.fee) : t.fee,
    })),
    budgets: d.budgets.map((b) => (b.currency === "UAH" ? { ...b, currency: "USD" as const, limit: usd(b.limit) } : b)),
    scheduled: d.scheduled.map((x) => (uah.has(x.accountId) ? { ...x, amount: usd(x.amount) } : x)),
  };
}

function Logo({ className }: { className?: string }) {
  return <span className={cn("font-bold text-foreground text-xl tracking-tight", className)}>TineX</span>;
}

function Actions({ className }: { className?: string }) {
  return (
    <div className={cn("flex gap-3", className)}>
      <Button size="lg" className="flex-1 md:flex-none" render={<Link href="/" />}>
        Create account
      </Button>
      <Button size="lg" variant="outline" className="flex-1 md:flex-none" render={<Link href="/" />}>
        Sign in
      </Button>
    </div>
  );
}

/** The real widgets, not clickable, with a fade at the bottom so the cut looks intended. */
function Preview({ children, className, fade = true }: { children: React.ReactNode; className?: string; fade?: boolean }) {
  return (
    <div
      inert
      aria-hidden
      className={cn("relative flex flex-col gap-3 select-none", fade && "[mask-image:linear-gradient(to_bottom,black_70%,transparent)]", className)}
    >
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

/* ---------- Short ---------- */

function Short({ ctx }: { ctx: DashCtx | null }) {
  return (
    <div className="mx-auto flex min-h-svh w-full max-w-6xl flex-col px-4 pt-6 pb-6 md:px-8 md:pt-8">
      <header className="flex items-center justify-between">
        <Logo />
        <Button variant="ghost" size="sm" className="hidden md:inline-flex" render={<Link href="/" />}>
          Sign in
        </Button>
      </header>
      <main className="flex flex-1 flex-col gap-8 pt-8 md:grid md:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] md:items-center md:gap-16 md:pt-0">
        <div>
          <HeroCopy />
          <Actions className="mt-8 hidden md:flex" />
        </div>
        {ctx && (
          <Preview className="-mb-6 md:mb-0">
            <HeroWidget ctx={ctx} runway={false} />
            <BudgetsWidget ctx={ctx} />
          </Preview>
        )}
      </main>
      {/* Phones: buttons stay at the thumb, over the faded preview. */}
      <Actions className="sticky bottom-4 mt-auto pt-4 md:hidden" />
    </div>
  );
}

/* ---------- Full ---------- */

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
  { icon: FileUp, title: "Import statements", text: "CSV, QIF and Trustee PDF. Duplicates are skipped." },
  { icon: LayoutDashboard, title: "Phone and desktop", text: "Installs as an app. Two-column layout on a big screen." },
  { icon: Coins, title: "Several currencies", text: "Live exchange rates. Transfers show what you lost on conversion." },
];

function Full({ ctx }: { ctx: DashCtx | null }) {
  return (
    <div className="min-h-svh w-full">
      <header className="sticky top-0 z-10 border-divider border-b bg-background/80 backdrop-blur">
        <div className="mx-auto flex h-14 max-w-6xl items-center justify-between px-4 md:px-8">
          <Logo />
          <div className="flex gap-2">
            <Button variant="ghost" size="sm" render={<Link href="/" />}>
              Sign in
            </Button>
            <Button size="sm" className="hidden md:inline-flex" render={<Link href="/" />}>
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
        {ctx && (
          // Only the balance here: budgets get their own section below.
          <Preview fade={false}>
            <HeroWidget ctx={ctx} runway={false} />
          </Preview>
        )}
      </section>

      <div className="mx-auto flex max-w-6xl flex-col gap-16 px-4 pb-16 md:gap-24 md:px-8 md:pb-24">
        {FEATURES.map((f, i) => (
          <section key={f.title} className="grid gap-6 md:grid-cols-2 md:items-center md:gap-16">
            <div className={cn(i % 2 === 1 && "md:order-2")}>
              <IconTile icon={f.icon} color={f.color} />
              <h2 className="mt-4 font-heading font-semibold text-2xl tracking-tight">{f.title}</h2>
              <p className="mt-2 max-w-md text-muted-foreground text-sm md:text-base">{f.text}</p>
            </div>
            {ctx && <Preview fade={false}>{f.preview(ctx)}</Preview>}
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
          <Link href="/" className="hover:text-foreground">
            What&apos;s new
          </Link>
        </div>
      </footer>
    </div>
  );
}
