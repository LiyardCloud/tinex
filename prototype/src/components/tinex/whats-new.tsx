"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeftRight, ArrowRight, Gauge, LayoutDashboard, type LucideIcon, PlusCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogDescription, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { IconTile } from "./icon-tile";

/** Prototype release notes: what the rework changes for the user. Prod keeps these in shared/config/version.ts. */
export const RELEASE = {
  version: "2.0",
  date: "1 December 2026",
  items: [
    { icon: LayoutDashboard, color: "var(--primary)", tag: "New", title: "A calmer Home", text: "Balance, runway and only what needs attention. Transactions moved to their own page." },
    { icon: PlusCircle, color: "var(--income)", tag: "Improved", title: "One Add for everything", text: "Expense, income and transfer in one dialog. Press N on desktop." },
    { icon: ArrowLeftRight, color: "var(--saving)", tag: "Improved", title: "Transfers in two currencies", text: "Enter what you sent and what arrived — the loss on the rate is shown." },
    { icon: Gauge, color: "var(--warning)", tag: "New", title: "Runway", text: "How many months your money lasts at your usual spending." },
  ] satisfies { icon: LucideIcon; color: string; tag: "New" | "Improved"; title: string; text: string }[],
};

const OPEN_EVENT = "tinex:whats-new";

/** Opens the What's new dialog from anywhere (Settings → Version). */
export const openWhatsNew = () => window.dispatchEvent(new Event(OPEN_EVENT));

/**
 * What's new (L1): shown once per version. Same dialog as Add — bottom sheet on phones, centered on desktop.
 * Prod's popup had a big sparkle badge and colored chips per line; here each change gets an icon tile and
 * two lines (what + why it matters), one primary button. `?whatsnew=1` opens it on any page.
 */
export function WhatsNew() {
  const [open, setOpen] = useState(false);
  useEffect(() => {
    if (new URLSearchParams(window.location.search).has("whatsnew")) setOpen(true);
    const show = () => setOpen(true);
    window.addEventListener(OPEN_EVENT, show);
    return () => window.removeEventListener(OPEN_EVENT, show);
  }, []);
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogPopup className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>What&apos;s new</DialogTitle>
          <DialogDescription>
            Version {RELEASE.version} · {RELEASE.date}
          </DialogDescription>
        </DialogHeader>
        <DialogPanel>
          <ul className="flex flex-col gap-4">
            {RELEASE.items.map((i) => (
              <li key={i.title} className="flex gap-3">
                <IconTile icon={i.icon} color={i.color} size="sm" />
                <div className="min-w-0">
                  <p className="flex items-center gap-2 font-medium text-sm">
                    {i.title}
                    <span className="rounded-full bg-muted px-1.5 py-px font-normal text-[10px] text-muted-foreground">{i.tag}</span>
                  </p>
                  <p className="mt-0.5 text-muted-foreground text-xs">{i.text}</p>
                </div>
              </li>
            ))}
          </ul>
        </DialogPanel>
        <DialogFooter variant="bare" className="flex-col gap-2 sm:flex-col">
          <Button size="lg" className="w-full" onClick={() => setOpen(false)}>
            Got it
          </Button>
          <Button variant="ghost" className="w-full text-muted-foreground" render={<Link href="/" onClick={() => setOpen(false)} />}>
            All changes
            <ArrowRight />
          </Button>
        </DialogFooter>
      </DialogPopup>
    </Dialog>
  );
}
