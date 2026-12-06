"use client";

import { Info, LogOut, type LucideIcon, MonitorSmartphone } from "lucide-react";
import { useAuth } from "@/app/_providers/AuthProvider";
import { useConfirm } from "@/components/tinex/confirm-dialog";
import { errorToast } from "@/components/tinex/error-toast";
import { IconTile } from "@/components/tinex/icon-tile";
import { Segmented } from "@/components/tinex/segmented";
import { CurrencyPicker } from "@/components/tinex/pickers";
import { openWhatsNew, RELEASE } from "@/components/tinex/whats-new";
import { WidgetCard } from "@/components/tinex/widget-card";
import { Button } from "@/components/ui/button";
import { Select, SelectItem, SelectPopup, SelectTrigger, SelectValue } from "@/components/ui/select";
import type { Currency, DateFormat, UpdateUserSettingsInput } from "@/core/models";
import { useUpdateSettings } from "@/hooks/data";
import { LOCALES, type LocaleId, setPrefs, type Theme, usePrefs } from "@/lib/prefs";
import { DATE_FORMAT_OPTIONS } from "@/lib/date-format";
import { cn } from "@/lib/utils";
import { useInstallPrompt } from "./use-install-prompt";

/** One row of a Settings card: icon tile, title + hint, the control on the right. */
export function SettingsRow({
  icon,
  tone,
  title,
  hint,
  children,
  className,
}: {
  icon?: LucideIcon;
  tone?: string;
  title: string;
  hint?: React.ReactNode;
  children?: React.ReactNode;
  className?: string;
}) {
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

/** Account: who is signed in and Sign out behind a confirmation. */
export function SignedInCard() {
  const { user, signOut } = useAuth();
  const askConfirm = useConfirm();
  const email = user?.email || "Signed in";

  const out = async () => {
    const ok = await askConfirm({
      title: "Sign out?",
      description: "Your data stays in your account. You'll need to sign in again on this device.",
      confirmLabel: "Sign out",
    });
    if (!ok) return;
    try {
      await signOut();
    } catch (error) {
      console.error("Failed to sign out", error);
      errorToast("Couldn't sign out");
    }
  };

  return (
    <WidgetCard title="Account" list>
      <div className="flex items-center gap-3 px-4 py-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary/15 font-semibold text-primary">
          {email[0]?.toUpperCase()}
        </span>
        <div className="min-w-0 flex-1">
          <p className="truncate font-medium text-sm">{email}</p>
          <p className="text-muted-foreground text-xs">Tinex account</p>
        </div>
        <Button size="sm" variant="outline" onClick={out}>
          <LogOut />
          Sign out
        </Button>
      </div>
    </WidgetCard>
  );
}

/* ---------- preferences ---------- */

const localeItems = LOCALES.map((l) => ({ value: l.id, label: l.label }));
const dateFormatItems = DATE_FORMAT_OPTIONS.map((f) => ({ value: f.id, label: f.label }));

/**
 * Preferences: base currency, number format and date format are the user's settings (userSettings, so they follow the account
 * across sign-ins and devices); theme is per device (local prefs, applied before first paint). The only theme switch in the app.
 */
export function PreferencesCard() {
  const prefs = usePrefs();
  const update = useUpdateSettings();

  // The cached settings change at once (useUpdateSettings is optimistic) and AppDataProvider copies them into
  // the prefs; a failed save puts them back and offers Retry.
  const save = (input: UpdateUserSettingsInput, what: string, revert?: () => void) =>
    update.mutate(input, {
      onError: (error) => {
        console.error(`Failed to save the ${what}`, error);
        revert?.();
        errorToast(`Couldn't save the ${what}`, () => save(input, what, revert));
      },
    });

  const setBase = (baseCurrency: Currency) => {
    if (baseCurrency !== prefs.baseCurrency) save({ baseCurrency }, "base currency");
  };
  const setLocale = (locale: LocaleId) => {
    const before = prefs.locale;
    if (locale === before) return;
    setPrefs({ locale });
    // Accounts that never chose a format have no `numberFormat` to roll back to: restore the device's one.
    save({ numberFormat: locale }, "number format", () => setPrefs({ locale: before }));
  };
  const setDateFormat = (dateFormat: DateFormat) => {
    const before = prefs.dateFormat;
    if (dateFormat === before) return;
    setPrefs({ dateFormat });
    save({ dateFormat }, "date format", () => setPrefs({ dateFormat: before }));
  };

  return (
    <WidgetCard title="Preferences" className="flex flex-col gap-5 p-4">
      <div>
        <p className="mb-2 font-medium text-sm">Base currency</p>
        <CurrencyPicker label="Base currency" value={prefs.baseCurrency} onChange={setBase} />
        <p className="mt-1.5 text-muted-foreground text-xs">Totals on Home, Analytics and Runway are shown in it. Accounts keep their own currency.</p>
      </div>
      <div>
        <p className="mb-2 font-medium text-sm">Theme</p>
        <Segmented<Theme>
          label="Theme"
          value={prefs.theme}
          options={[
            ["dark", "Dark"],
            ["light", "Light"],
          ]}
          onChange={(theme) => setPrefs({ theme })}
        />
      </div>
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-medium text-sm">Number format</p>
          <p className="text-muted-foreground text-xs">How amounts are written.</p>
        </div>
        <Select items={localeItems} value={prefs.locale} onValueChange={(v) => v && setLocale(v as LocaleId)}>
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
      <div className="flex items-center justify-between gap-3">
        <div>
          <p className="font-medium text-sm">Date format</p>
          <p className="text-muted-foreground text-xs">How date fields write a day.</p>
        </div>
        <Select items={dateFormatItems} value={prefs.dateFormat} onValueChange={(v) => v && setDateFormat(v as DateFormat)}>
          <SelectTrigger className="w-36" aria-label="Date format">
            <SelectValue />
          </SelectTrigger>
          <SelectPopup>
            {dateFormatItems.map((i) => (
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

/** App: Install Tinex (PWA) and the version with What's new. */
export function AppInfoCard() {
  const { state, install } = useInstallPrompt();
  return (
    <WidgetCard title="App" list>
      <SettingsRow
        icon={MonitorSmartphone}
        tone="var(--primary)"
        title="Install Tinex"
        hint={
          state === "installed"
            ? "Installed on this device."
            : state === "available"
              ? "Opens like an app, works offline."
              : "In your browser menu choose “Add to Home Screen” or “Install”."
        }
      >
        {state === "available" && (
          <Button size="sm" onClick={() => void install()}>
            Install
          </Button>
        )}
      </SettingsRow>
      <SettingsRow icon={Info} title={`Version ${RELEASE.version}`} hint={RELEASE.date ? `Updated ${RELEASE.date}` : undefined}>
        <Button size="sm" variant="ghost" onClick={openWhatsNew}>
          What&apos;s new
        </Button>
      </SettingsRow>
    </WidgetCard>
  );
}
