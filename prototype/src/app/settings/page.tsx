"use client";

import { useEffect, useRef, useState } from "react";
import { Download, Info, LogOut, type LucideIcon, MonitorSmartphone, RotateCcw, Trash2, TriangleAlert, Upload } from "lucide-react";
import { WidgetCard } from "@/components/dashboard/widget-card";
import { PageSkeleton } from "@/components/page";
import { IconTile } from "@/components/tinex/icon-tile";
import { openWhatsNew, RELEASE } from "@/components/tinex/whats-new";
import {
  AlertDialog,
  AlertDialogClose,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogPopup,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { SegmentedControl, SegmentedControlItem } from "@/components/ui/segmented-control";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toastManager } from "@/components/ui/toast";
import { mockActions, useMockData } from "@/lib/mock/store";
import { CURRENCIES, type MockData } from "@/lib/mock/types";
import { LOCALES, type LocaleId, setPrefs, type Theme, usePrefs } from "@/lib/prefs";
import { cn } from "@/lib/utils";
import { dateFmt } from "@/lib/date-format";

/** Mock signed-in user. Prod shows `user.email`. */
const EMAIL = "demo@tinex.app";

const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`;
const counts = (d: Pick<MockData, "accounts" | "transactions">) => `${plural(d.accounts.length, "account")} · ${plural(d.transactions.length, "transaction")}`;

/**
 * Settings (ST1). Prod: account card (email), Display currency, Install app, Quick actions
 * (Categories / Tags / Import), Sign out with confirm(), and a red Dev Panel open to everyone:
 * export / import JSON, convert account currency, regenerate / merge categories, delete transactions,
 * clear all — each behind a typed prompt().
 * Here (decisions 01.12): one page of cards — Account, Preferences, App, Data, Danger zone.
 * Export / restore backup moved to Data; the two deletes to Danger zone with real dialogs; currency
 * conversion moved into Edit account; Regenerate categories and the quick links are gone.
 */
export default function SettingsPage() {
  const data = useMockData();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-24 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      <header className="mb-6">
        <h1 className="font-heading font-semibold text-2xl tracking-tight">Settings</h1>
      </header>
      {data ? <Settings data={data} /> : <PageSkeleton />}
    </div>
  );
}

function Settings({ data }: { data: MockData }) {
  return (
    <div className="flex flex-col gap-5 md:grid md:grid-cols-2 md:items-start md:gap-6">
      <div className="flex min-w-0 flex-col gap-5">
        <AccountCard />
        <Preferences />
        <AppCard />
      </div>
      <div className="flex min-w-0 flex-col gap-5">
        <DataCard data={data} />
        <DangerZone data={data} />
        <PrototypeCard />
      </div>
    </div>
  );
}

/* ---------- shared row ---------- */

function Row({ icon, tone, title, hint, children, className }: { icon?: LucideIcon; tone?: string; title: string; hint?: React.ReactNode; children?: React.ReactNode; className?: string }) {
  return (
    <div className={cn("flex items-center gap-3 px-4 py-3", className)}>
      {icon && <IconTile icon={icon} color={tone ?? "var(--muted-foreground)"} size="sm" />}
      <div className="min-w-0 flex-1">
        <p className="font-medium text-sm">{title}</p>
        {hint && <p className="text-muted-foreground text-xs">{hint}</p>}
      </div>
      {children}
    </div>
  );
}

/* ---------- account ---------- */

function AccountCard() {
  const [out, setOut] = useState(false);
  return (
    <WidgetCard title="Account" list>
      <div className="flex items-center gap-3 px-4 py-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/15 font-semibold text-primary">{EMAIL[0].toUpperCase()}</span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-sm">{EMAIL}</p>
          <p className="text-muted-foreground text-xs">Signed in with Google</p>
        </div>
        <Button size="sm" variant="outline" onClick={() => setOut(true)}>
          <LogOut />
          Sign out
        </Button>
      </div>
      <AlertDialog open={out} onOpenChange={setOut}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Sign out?</AlertDialogTitle>
            <AlertDialogDescription>Your data stays in your account. You&apos;ll need to sign in again on this device.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="ghost" />}>Cancel</AlertDialogClose>
            <Button
              onClick={() => {
                setOut(false);
                toastManager.add({ title: "Signed out (prototype — nothing happened)", type: "info" });
              }}
            >
              Sign out
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </WidgetCard>
  );
}

/* ---------- preferences ---------- */

const localeItems = LOCALES.map((l) => ({ value: l.id, label: l.label }));

function Segments<T extends string>({ value, options, onChange, label }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void; label: string }) {
  return (
    <SegmentedControl className="w-full" aria-label={label}>
      {options.map((o) => (
        <SegmentedControlItem key={o.value} className="flex-1" data-checked={value === o.value ? "" : undefined} aria-pressed={value === o.value} onClick={() => onChange(o.value)}>
          {o.label}
        </SegmentedControlItem>
      ))}
    </SegmentedControl>
  );
}

function Preferences() {
  const prefs = usePrefs();
  return (
    <WidgetCard title="Preferences" className="flex flex-col gap-5 p-4">
      <div>
        <p className="mb-2 font-medium text-sm">Base currency</p>
        <Segments label="Base currency" value={prefs.baseCurrency} options={CURRENCIES.map((c) => ({ value: c, label: c }))} onChange={(baseCurrency) => setPrefs({ baseCurrency })} />
        <p className="mt-1.5 text-muted-foreground text-xs">Totals on Home, Analytics and Runway are shown in it. Accounts keep their own currency.</p>
      </div>
      <div>
        <p className="mb-2 font-medium text-sm">Theme</p>
        <Segments<Theme>
          label="Theme"
          value={prefs.theme}
          options={[
            { value: "dark", label: "Dark" },
            { value: "light", label: "Light" },
          ]}
          onChange={(theme) => setPrefs({ theme })}
        />
      </div>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-medium text-sm">Number format</p>
          <p className="text-muted-foreground text-xs">How amounts are written.</p>
        </div>
        <Select items={localeItems} value={prefs.locale} onValueChange={(v) => setPrefs({ locale: v as LocaleId })}>
          <SelectTrigger className="w-36" aria-label="Number format">
            <SelectValue />
          </SelectTrigger>
          <SelectPopup>
            {localeItems.map((i) => (
              <SelectItem key={i.value} value={i.value}>
                {i.label}
              </SelectItem>
            ))}
          </SelectPopup>
        </Select>
      </div>
    </WidgetCard>
  );
}

/* ---------- app ---------- */

type InstallPrompt = Event & { prompt: () => Promise<void>; userChoice: Promise<{ outcome: string }> };

/** Same states as prod: the browser offers install → button; already installed → label; otherwise a hint. */
function useInstall() {
  const [prompt, setPrompt] = useState<InstallPrompt | null>(null);
  const [installed, setInstalled] = useState(false);
  useEffect(() => {
    setInstalled(window.matchMedia("(display-mode: standalone)").matches);
    const onPrompt = (e: Event) => (e.preventDefault(), setPrompt(e as InstallPrompt));
    const onInstalled = () => setInstalled(true);
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, []);
  return { prompt, installed };
}

function AppCard() {
  const { prompt, installed } = useInstall();
  return (
    <WidgetCard title="App" list>
      <Row
        icon={MonitorSmartphone}
        tone="var(--primary)"
        title="Install Tinex"
        hint={installed ? "Installed on this device." : prompt ? "Opens like an app, works offline." : "In your browser menu choose “Add to Home Screen” or “Install”."}
      >
        {!installed && prompt && (
          <Button size="sm" onClick={() => prompt.prompt()}>
            Install
          </Button>
        )}
      </Row>
      <Row icon={Info} title={`Version ${RELEASE.version}`} hint={`Updated ${RELEASE.date}`}>
        <Button size="sm" variant="ghost" onClick={openWhatsNew}>
          What&apos;s new
        </Button>
      </Row>
    </WidgetCard>
  );
}

/* ---------- data ---------- */

function exportBackup(data: MockData) {
  const day = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify({ app: "tinex", exportedAt: new Date().toISOString(), data }, null, 2)], { type: "application/json" });
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob);
  a.download = `tinex-backup-${day}.json`;
  a.click();
  URL.revokeObjectURL(a.href);
  toastManager.add({ title: "Backup saved", description: a.download, type: "success" });
}

type Backup = { exportedAt: string; data: MockData };

function readBackup(text: string): Backup | null {
  try {
    const j = JSON.parse(text);
    const d = j?.data;
    if (j?.app !== "tinex" || !Array.isArray(d?.accounts) || !Array.isArray(d?.transactions) || !Array.isArray(d?.categories)) return null;
    return { exportedAt: String(j.exportedAt ?? ""), data: d };
  } catch {
    return null;
  }
}

const longDate = (iso: string) => (iso ? dateFmt({ day: "numeric", month: "long", year: "numeric" }).format(new Date(iso)) : "an unknown date");

function DataCard({ data }: { data: MockData }) {
  const input = useRef<HTMLInputElement>(null);
  const [backup, setBackup] = useState<Backup | null>(null);
  return (
    <WidgetCard title="Data" list>
      <Row icon={Download} tone="var(--primary)" title="Export backup" hint={`One JSON file with everything: ${counts(data)}.`}>
        <Button size="sm" variant="outline" onClick={() => exportBackup(data)}>
          Export
        </Button>
      </Row>
      <Row icon={Upload} title="Restore from backup" hint="Replaces all your data with a Tinex backup file.">
        <Button size="sm" variant="outline" onClick={() => input.current?.click()}>
          Restore…
        </Button>
        <input
          ref={input}
          type="file"
          accept=".json,application/json"
          className="sr-only"
          aria-label="Backup file"
          onChange={async (e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (!f) return;
            const b = readBackup(await f.text());
            if (b) setBackup(b);
            else toastManager.add({ title: "Not a Tinex backup", description: "Choose a file made with Export backup.", type: "error" });
          }}
        />
      </Row>
      <AlertDialog open={!!backup} onOpenChange={(o) => !o && setBackup(null)}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace your data with this backup?</AlertDialogTitle>
            <AlertDialogDescription>
              Backup from {longDate(backup?.exportedAt ?? "")}: {backup && counts(backup.data)}. What you have now ({counts(data)}) will be replaced.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="ghost" />}>Cancel</AlertDialogClose>
            <Button variant="outline" onClick={() => exportBackup(data)}>
              Export current first
            </Button>
            <Button
              variant="destructive"
              onClick={() => {
                if (backup) mockActions.restoreBackup(backup.data);
                setBackup(null);
                toastManager.add({ title: "Backup restored", type: "success" });
              }}
            >
              Replace
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </WidgetCard>
  );
}

/* ---------- danger zone ---------- */

const PHRASE = "delete";

function DangerZone({ data }: { data: MockData }) {
  const [which, setWhich] = useState<"tx" | "all" | null>(null);
  const [typed, setTyped] = useState("");
  const tx = data.transactions.length + data.transfers.length;
  const close = () => (setWhich(null), setTyped(""));
  return (
    <WidgetCard title="Danger zone" list>
      <Row icon={Trash2} tone="var(--destructive)" title="Delete all transactions" hint={tx ? `${plural(tx, "transaction")} and transfers. Accounts, categories and budgets stay.` : "Nothing to delete."}>
        <Button size="sm" variant="destructive-outline" disabled={!tx} onClick={() => setWhich("tx")}>
          Delete
        </Button>
      </Row>
      <Row icon={TriangleAlert} tone="var(--destructive)" title="Delete all data" hint="Everything goes; you start like a new user.">
        <Button size="sm" variant="destructive-outline" onClick={() => setWhich("all")}>
          Delete
        </Button>
      </Row>

      <AlertDialog open={which !== null} onOpenChange={(o) => !o && close()}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>{which === "all" ? "Delete all data?" : `Delete ${plural(tx, "transaction")}?`}</AlertDialogTitle>
            <AlertDialogDescription>
              {which === "all"
                ? `${counts(data)}, budgets, scheduled payments and wishlists will be deleted. Categories go back to the defaults. This can't be undone.`
                : "Transactions, transfers and import history will be deleted. Account balances go back to their starting balance. This can't be undone."}
            </AlertDialogDescription>
          </AlertDialogHeader>
          {which === "all" && (
            <div className="px-6 pb-2">
              <label className="mb-1.5 block text-muted-foreground text-xs" htmlFor="confirm-delete">
                Type <span className="font-mono text-foreground">{PHRASE}</span> to confirm
              </label>
              <Input id="confirm-delete" autoComplete="off" value={typed} onChange={(e) => setTyped(e.target.value)} />
            </div>
          )}
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="ghost" />}>Cancel</AlertDialogClose>
            <Button variant="outline" onClick={() => exportBackup(data)}>
              Export backup first
            </Button>
            <Button
              variant="destructive"
              disabled={which === "all" && typed.trim().toLowerCase() !== PHRASE}
              onClick={() => {
                if (which === "all") mockActions.deleteAllData();
                else mockActions.deleteAllTransactions();
                toastManager.add({ title: which === "all" ? "All data deleted" : "Transactions deleted", type: "success" });
                close();
              }}
            >
              {which === "all" ? "Delete everything" : "Delete transactions"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </WidgetCard>
  );
}

/* ---------- prototype only ---------- */

function PrototypeCard() {
  return (
    <WidgetCard title="Prototype" list>
      <Row icon={RotateCcw} title="Reset to demo data" hint="Not in the app: brings back the seed accounts and transactions.">
        <Button
          size="sm"
          variant="ghost"
          onClick={() => {
            mockActions.resetToSeed();
            toastManager.add({ title: "Demo data restored", type: "success" });
          }}
        >
          Reset
        </Button>
      </Row>
    </WidgetCard>
  );
}
