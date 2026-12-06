"use client";

import { useState } from "react";
import { Bell, BellOff, Send, Share } from "lucide-react";
import { errorToast } from "@/components/tinex/error-toast";
import { WidgetCard } from "@/components/tinex/widget-card";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { toastManager } from "@/components/ui/toast";
import { notificationPrefs, type NotificationPrefs } from "@/core/models";
import { useSendTestPush, useUpdateSettings, useUserSettingsQuery } from "@/hooks/data";
import { SettingsRow } from "./settings-cards";
import { usePush } from "./use-push";

const KINDS: { id: keyof NotificationPrefs; title: string; hint: string }[] = [
  { id: "budgets", title: "Budgets", hint: "When a budget reaches 80% and 100%." },
  { id: "scheduled", title: "Scheduled payments", hint: "The day before, at 9:00." },
  { id: "weekly", title: "Weekly summary", hint: "Sundays at 20:00: what you spent this week." },
];

/**
 * Notifications (TNX-128): web push on this device (Turn on / Send a test / Turn off) and which kinds the account wants
 * (userSettings.notifications, all on by default). On an iPhone in a Safari tab push can't work: the card says to add
 * Tinex to the Home Screen first.
 */
export function NotificationsCard() {
  const push = usePush();
  const test = useSendTestPush();
  const settings = useUserSettingsQuery();
  const update = useUpdateSettings();
  const [busy, setBusy] = useState(false);
  const prefs = notificationPrefs(settings.data?.notifications);

  const run = async (what: string, action: () => Promise<unknown>) => {
    setBusy(true);
    try {
      await action();
    } catch (error) {
      console.error(`Failed to ${what}`, error);
      errorToast(`Couldn't ${what}`, () => void run(what, action));
    } finally {
      setBusy(false);
    }
  };

  const turnOn = () =>
    run("turn on notifications", async () => {
      if ((await push.turnOn()) === "denied") toastManager.add({ type: "info", title: "Notifications are blocked", description: "Allow them for Tinex in the browser or system settings." });
      else toastManager.add({ type: "success", title: "Notifications are on" });
    });

  const sendTest = () =>
    test.mutate(undefined, {
      onSuccess: (r) =>
        r.sent > 0
          ? toastManager.add({ type: "success", title: "Test sent", description: r.sent === 1 ? "It should appear in a moment." : `To ${r.sent} devices.` })
          : toastManager.add({ type: "info", title: "No device got it", description: "Turn notifications on again on this device." }),
      onError: (error) => {
        console.error("Failed to send a test notification", error);
        errorToast("Couldn't send a test", sendTest);
      },
    });

  const setKind = (id: keyof NotificationPrefs, on: boolean) => {
    const input = { notifications: { ...prefs, [id]: on } };
    update.mutate(input, {
      onError: (error) => {
        console.error("Failed to save the notification settings", error);
        errorToast("Couldn't save the notification settings", () => setKind(id, on));
      },
    });
  };

  const status =
    push.support === "ios-tab"
      ? "On iPhone, add Tinex to the Home Screen first (Share → Add to Home Screen), then open it from there."
      : push.support === "unsupported"
        ? "This browser can't show notifications from Tinex."
        : push.support === "denied"
          ? "Blocked for Tinex. Allow notifications in the browser or system settings."
          : push.on
            ? "On for this device."
            : "Off for this device.";

  return (
    <WidgetCard title="Notifications" list>
      <SettingsRow icon={push.support === "ios-tab" ? Share : push.on ? Bell : BellOff} tone={push.on ? "var(--primary)" : undefined} title="This device" hint={push.support === null ? " " : status}>
        {push.support === "ready" &&
          (push.on ? (
            <Button size="sm" variant="outline" disabled={busy} onClick={() => void run("turn off notifications", push.turnOff)}>
              Turn off
            </Button>
          ) : (
            <Button size="sm" disabled={busy} onClick={() => void turnOn()}>
              Turn on
            </Button>
          ))}
      </SettingsRow>
      {push.on && (
        <SettingsRow icon={Send} title="Send a test" hint="Checks that this device and your others get notifications.">
          <Button size="sm" variant="outline" disabled={test.isPending} onClick={sendTest}>
            Send
          </Button>
        </SettingsRow>
      )}
      {KINDS.map((k) => (
        <SettingsRow key={k.id} title={k.title} hint={k.hint}>
          <Switch aria-label={k.title} checked={prefs[k.id]} disabled={!settings.data} onCheckedChange={(on) => setKind(k.id, on)} />
        </SettingsRow>
      ))}
    </WidgetCard>
  );
}
