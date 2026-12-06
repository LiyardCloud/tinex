"use client";

import { Plug } from "lucide-react";
import { useConfirm } from "@/components/tinex/confirm-dialog";
import { errorToast } from "@/components/tinex/error-toast";
import { LoadError } from "@/components/tinex/states";
import { WidgetCard } from "@/components/tinex/widget-card";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toastManager } from "@/components/ui/toast";
import type { ConnectedApp } from "@/core/models";
import { useConnectedAppsQuery, useDisconnectApp } from "@/hooks/data";
import { dateFmt } from "@/lib/date-format";
import { SettingsRow } from "./settings-cards";

const day = (d: Date) => dateFmt({ day: "numeric", month: "short", year: "numeric" }).format(d);

/** «claude.ai · Read & write · connected 6 Dec 2026 · used 7 Dec 2026». */
export function connectedAppHint(a: ConnectedApp): string {
  return [a.host, a.scope === "write" ? "Read & write" : "Read only", `connected ${day(a.connectedAt)}`, a.lastUsedAt ? `used ${day(a.lastUsedAt)}` : "never used"].join(" · ");
}

/**
 * Connected apps (TNX-115): apps the person allowed through OAuth, e.g. the Claude connector. Disconnect deletes the
 * connection and all its tokens on the Tinex server at once; the app has to ask again to come back.
 */
export function ConnectedAppsCard() {
  const apps = useConnectedAppsQuery();
  const disconnect = useDisconnectApp();
  const askConfirm = useConfirm();

  const onDisconnect = async (a: ConnectedApp) => {
    const ok = await askConfirm({
      title: `Disconnect ${a.name}?`,
      description: `${a.name} loses access to your Tinex data at once. To use it again, connect it again from ${a.name}.`,
      confirmLabel: "Disconnect",
      destructive: true,
    });
    if (!ok) return;
    disconnect.mutate(a.id, {
      onSuccess: () => toastManager.add({ type: "success", title: "Disconnected", description: a.name }),
      onError: (error) => {
        console.error("Failed to disconnect the app", error);
        errorToast("Couldn't disconnect the app", () => void onDisconnect(a));
      },
    });
  };

  return (
    <WidgetCard title="Connected apps" list>
      <SettingsRow icon={Plug} tone="var(--primary)" title="Apps with access" hint="Apps you allowed to use your Tinex data, such as Claude." />
      {apps.isPending ? (
        <div className="px-4 py-3">
          <Skeleton className="h-9 w-full" />
        </div>
      ) : apps.isError ? (
        <LoadError onRetry={() => void apps.refetch()} />
      ) : apps.data.length === 0 ? (
        <p className="px-4 py-3 text-muted-foreground text-xs">No connected apps.</p>
      ) : (
        apps.data.map((a) => (
          <SettingsRow key={a.id} title={a.name} hint={connectedAppHint(a)}>
            <Button
              size="sm"
              variant="destructive-outline"
              aria-label={`Disconnect ${a.name}`}
              loading={disconnect.isPending && disconnect.variables === a.id}
              disabled={disconnect.isPending}
              onClick={() => void onDisconnect(a)}
            >
              Disconnect
            </Button>
          </SettingsRow>
        ))
      )}
    </WidgetCard>
  );
}
