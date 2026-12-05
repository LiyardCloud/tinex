"use client";

import { useEffect, useRef, useState } from "react";
import { WifiOff } from "lucide-react";
import { toastManager } from "@/components/ui/toast";
import { t } from "@/lib/i18n";

/**
 * The app is a PWA, so it says when it works without a network (prototype G1): a strip on top of
 * every page while offline, a toast on reconnect. `?offline=1` shows the strip without cutting the network.
 */
export function OfflineBanner() {
  const [offline, setOffline] = useState(false);
  const was = useRef(false);
  useEffect(() => {
    const forced = new URLSearchParams(window.location.search).has("offline");
    const sync = () => {
      const now = forced || !navigator.onLine;
      if (was.current && !now) toastManager.add({ title: t.shell.backOnline, description: t.shell.backOnlineHint, type: "success" });
      was.current = now;
      setOffline(now);
    };
    sync();
    window.addEventListener("online", sync);
    window.addEventListener("offline", sync);
    return () => {
      window.removeEventListener("online", sync);
      window.removeEventListener("offline", sync);
    };
  }, []);
  if (!offline) return null;
  return (
    <div role="status" className="sticky top-0 z-30 flex items-center gap-2 border-warning/30 border-b bg-warning/15 px-4 py-2 text-xs backdrop-blur-md md:px-8">
      <WifiOff className="size-4 shrink-0 text-warning" />
      <span>
        <span className="font-medium">{t.shell.offlineTitle}</span> <span className="text-muted-foreground">{t.shell.offlineHint}</span>
      </span>
    </div>
  );
}
