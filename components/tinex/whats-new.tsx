"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, ArrowRight, Bug, Gauge, LayoutDashboard, type LucideIcon, PlusCircle, RefreshCw, Sparkles, TrendingUp } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { useUpdateSettings, useUserSettingsQuery } from "@/hooks/data";
import { dateFmt } from "@/lib/date-format";
import { APP_VERSION, CHANGELOG, type ChangelogEntry } from "@/shared/config/version";
import { IconTile } from "./icon-tile";

type ChangeType = ChangelogEntry["changes"][number]["type"];

const CHANGE_LOOK: Record<ChangeType, { icon: LucideIcon; color: string; tag: string }> = {
  feature: { icon: Sparkles, color: "var(--primary)", tag: "New" },
  improvement: { icon: TrendingUp, color: "var(--income)", tag: "Improved" },
  fix: { icon: Bug, color: "var(--warning)", tag: "Fixed" },
  breaking: { icon: RefreshCw, color: "var(--expense)", tag: "Changed" },
};

type ChangeIcon = NonNullable<ChangelogEntry["changes"][number]["icon"]>;

/** Icon tiles a highlighted change can ask for (`icon` in CHANGELOG); others get their type's tile. */
const CHANGE_ICON: Record<ChangeIcon, { icon: LucideIcon; color: string }> = {
  home: { icon: LayoutDashboard, color: "var(--primary)" },
  add: { icon: PlusCircle, color: "var(--income)" },
  transfer: { icon: ArrowLeftRight, color: "var(--saving)" },
  runway: { icon: Gauge, color: "var(--warning)" },
};

const latest = (): ChangelogEntry | null => CHANGELOG[0] ?? null;

/** «28 February 2026» from the changelog's YYYY-MM-DD (read as a local date, so the day never shifts). */
export function releaseDate(entry: ChangelogEntry | null = latest()): string {
  if (!entry) return "";
  const d = new Date(`${entry.date}T00:00:00`);
  return Number.isNaN(d.getTime()) ? entry.date : dateFmt({ day: "numeric", month: "long", year: "numeric" }).format(d);
}

/** Current version and its release date for Settings → App («Version X · Updated <date>»). */
export const RELEASE = { version: APP_VERSION, date: releaseDate() };

const OPEN_EVENT = "tinex:whats-new";

/** Opens the What's new dialog from anywhere (Settings → What's new). */
export const openWhatsNew = () => window.dispatchEvent(new Event(OPEN_EVENT));

type WhatsNewWindow = Window & { __showWhatsNew?: () => void };

/**
 * What's new (L1): shown once per version (userSettings.seenVersion), like prod's popup. Bottom sheet on phones,
 * centred on desktop. Each highlighted change of the latest CHANGELOG entry gets an icon tile and its tag.
 * Opens on `openWhatsNew()`, `window.__showWhatsNew()` (kept from prod) and `?whatsnew` in the URL.
 * Mounted once by the app shell for signed-in users.
 */
export function WhatsNew() {
  const [open, setOpen] = useState(false);
  const settings = useUserSettingsQuery();
  const save = useUpdateSettings();
  const autoShown = useRef(false);
  const entry = latest();

  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("whatsnew")) setOpen(true);
    const show = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, show);
    (window as WhatsNewWindow).__showWhatsNew = show;
    return () => {
      window.removeEventListener(OPEN_EVENT, show);
      delete (window as WhatsNewWindow).__showWhatsNew;
    };
  }, []);

  // Once per version: the user's settings say this version wasn't seen yet (cache is dropped on a new version).
  const seen = settings.data?.seenVersion;
  const loaded = settings.isSuccess;
  useEffect(() => {
    if (!loaded || autoShown.current || !entry || seen === APP_VERSION) return;
    autoShown.current = true;
    setOpen(true);
  }, [loaded, seen, entry]);

  const close = (next: boolean) => {
    setOpen(next);
    if (next || seen === APP_VERSION || !settings.data) return;
    save.mutate({ seenVersion: APP_VERSION }, { onError: (err) => console.error("Failed to save the seen version", err) });
  };

  if (!entry) return null;
  const highlighted = entry.changes.filter((c) => c.isHighlight);
  const items = highlighted.length ? highlighted : entry.changes;

  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogPopup className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>What&apos;s new</DialogTitle>
          <DialogDescription>
            Version {APP_VERSION} · {releaseDate(entry)}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <ul className="flex flex-col gap-4">
            {items.map((c) => {
              const look = CHANGE_LOOK[c.type] ?? CHANGE_LOOK.feature;
              const tile = (c.icon && CHANGE_ICON[c.icon]) || look;
              return (
                <li key={c.text} className="flex gap-3">
                  <IconTile icon={tile.icon} color={tile.color} size="sm" />
                  <div className="min-w-0">
                    {c.title ? (
                      <>
                        <p className="flex items-center gap-2 font-medium text-sm">
                          {c.title}
                          <span className="rounded-full bg-muted px-1.5 py-px font-normal text-[10px] text-muted-foreground">{look.tag}</span>
                        </p>
                        <p className="mt-0.5 text-muted-foreground text-xs">{c.text}</p>
                      </>
                    ) : (
                      <>
                        <p className="text-sm">{c.text}</p>
                        <span className="mt-1 inline-block rounded-full bg-muted px-1.5 py-px text-[10px] text-muted-foreground">{look.tag}</span>
                      </>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </DialogPanel>
        <DialogFooter variant="bare" className="flex-col gap-2 sm:flex-col">
          <Button size="lg" className="w-full" onClick={() => close(false)}>
            Got it
          </Button>
          <Button variant="ghost" className="w-full text-muted-foreground" render={<Link href="/changelog" onClick={() => close(false)} />}>
            All changes
            <ArrowRight />
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
