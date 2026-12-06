"use client";

import { ScreenSkeleton } from "@/components/tinex/states";
import { useAuth } from "@/app/_providers/AuthProvider";
import { ApiTokensCard, AppInfoCard, BankNotificationsCard, ConnectedAppsCard, DangerZoneCard, DataCard, NotificationsCard, PreferencesCard, SignedInCard } from "@/modules/settings";

/**
 * Settings (ST1). Prod: account card (email), Display currency, Install app, Quick actions
 * (Categories / Import), Sign out with a confirmation, and a red developer card open to everyone: export / import JSON,
 * convert account currency, regenerate categories, delete transactions, clear all — each behind typed text.
 * Here (decisions 01.12): one page of cards — Account, Preferences, App | Data, Danger zone (two columns on desktop).
 * Export / restore backup moved to Data; the two deletes to Danger zone with real dialogs; currency conversion
 * lives in Edit account; Regenerate categories and the quick links are gone. On the v2 preview (shared production
 * data) Restore and both deletes are disabled. API tokens (TNX-113): personal tokens for the Tinex API.
 * Notifications (TNX-128): web push on this device and the kinds the account wants. Bank notifications (TNX-132):
 * the Shortcut address, notifications waiting for an account and the account rules.
 */
export default function SettingsPage() {
  const { user, authLoading } = useAuth();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-28 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      <header className="mb-6">
        <h1 className="font-heading font-semibold text-2xl tracking-tight">Settings</h1>
      </header>
      {authLoading || !user ? (
        <ScreenSkeleton rows={6} />
      ) : (
        <div className="flex flex-col gap-5 md:grid md:grid-cols-2 md:items-start md:gap-6">
          <div className="flex min-w-0 flex-col gap-5">
            <SignedInCard />
            <PreferencesCard />
            <NotificationsCard />
            <AppInfoCard />
          </div>
          <div className="flex min-w-0 flex-col gap-5">
            <DataCard />
            <BankNotificationsCard />
            <ApiTokensCard />
            <ConnectedAppsCard />
            <DangerZoneCard />
          </div>
        </div>
      )}
    </div>
  );
}
