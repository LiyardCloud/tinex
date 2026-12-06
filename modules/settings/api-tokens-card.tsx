"use client";

import { useId, useState } from "react";
import { Copy, KeyRound, Plus, TriangleAlert } from "lucide-react";
import { useConfirm } from "@/components/tinex/confirm-dialog";
import { errorToast } from "@/components/tinex/error-toast";
import { FormActions, FormLabel } from "@/components/tinex/form-actions";
import { Segmented } from "@/components/tinex/segmented";
import { LoadError } from "@/components/tinex/states";
import { WidgetCard } from "@/components/tinex/widget-card";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Dialog, DialogFooter, DialogHeader, DialogPanel, DialogPopup, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { toastManager } from "@/components/ui/toast";
import type { ApiToken, ApiTokenScope, CreatedApiToken } from "@/core/models";
import { API_URL, useApiTokensQuery, useCreateApiToken, useRevokeApiToken } from "@/hooks/data";
import { dateFmt } from "@/lib/date-format";
import { SettingsRow } from "./settings-cards";

const SCOPES = [
  ["read", "Read only"],
  ["write", "Read & write"],
] as const satisfies readonly (readonly [ApiTokenScope, string])[];

type Expiry = "30" | "90" | "365" | "never";
const EXPIRIES = [
  ["30", "30 days"],
  ["90", "90 days"],
  ["365", "1 year"],
  ["never", "Never"],
] as const satisfies readonly (readonly [Expiry, string])[];

const day = (d: Date) => dateFmt({ day: "numeric", month: "short", year: "numeric" }).format(d);

/** «Read only · tnx_ab12… · expires 5 Mar 2027 · used 6 Dec 2026». */
export function tokenHint(t: ApiToken): string {
  return [
    t.scope === "write" ? "Read & write" : "Read only",
    `${t.prefix}…`,
    t.expiresAt ? `expires ${day(t.expiresAt)}` : "never expires",
    t.lastUsedAt ? `used ${day(t.lastUsedAt)}` : "never used",
  ].join(" · ");
}

/**
 * API tokens (TNX-113): personal tokens for scripts and connectors that call the Tinex API (`API_URL`).
 * The list and the writes go to the Tinex server; a new token is shown once, then only its first characters.
 */
export function ApiTokensCard() {
  const tokens = useApiTokensQuery();
  const revoke = useRevokeApiToken();
  const askConfirm = useConfirm();
  const [creating, setCreating] = useState(false);

  const onRevoke = async (t: ApiToken) => {
    const ok = await askConfirm({
      title: `Revoke «${t.name}»?`,
      description: "Scripts and apps using this token stop working at once. This can't be undone.",
      confirmLabel: "Revoke",
      destructive: true,
    });
    if (!ok) return;
    revoke.mutate(t.id, {
      onSuccess: () => toastManager.add({ type: "success", title: "Token revoked", description: t.name }),
      onError: (error) => {
        console.error("Failed to revoke the API token", error);
        errorToast("Couldn't revoke the token", () => void onRevoke(t));
      },
    });
  };

  return (
    <WidgetCard title="API tokens" list>
      <SettingsRow icon={KeyRound} tone="var(--primary)" title="Personal tokens" hint="Let scripts and apps read or change your data through the Tinex API.">
        <Button size="sm" variant="outline" aria-label="New API token" onClick={() => setCreating(true)} disabled={tokens.isError}>
          <Plus />
          New
        </Button>
      </SettingsRow>
      {tokens.isPending ? (
        <div className="px-4 py-3">
          <Skeleton className="h-9 w-full" />
        </div>
      ) : tokens.isError ? (
        <LoadError onRetry={() => void tokens.refetch()} />
      ) : tokens.data.length === 0 ? (
        <p className="px-4 py-3 text-muted-foreground text-xs">No tokens yet.</p>
      ) : (
        tokens.data.map((t) => (
          <SettingsRow key={t.id} title={t.name} hint={tokenHint(t)}>
            <Button
              size="sm"
              variant="destructive-outline"
              aria-label={`Revoke ${t.name}`}
              loading={revoke.isPending && revoke.variables === t.id}
              disabled={revoke.isPending}
              onClick={() => void onRevoke(t)}
            >
              Revoke
            </Button>
          </SettingsRow>
        ))
      )}
      <NewTokenDialog open={creating} onOpenChange={setCreating} />
    </WidgetCard>
  );
}

/** New token: name, access, expiry → the token once, with Copy. */
function NewTokenDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const [created, setCreated] = useState<CreatedApiToken | null>(null);
  const [footer, setFooter] = useState<HTMLDivElement | null>(null);
  const close = (next: boolean) => {
    onOpenChange(next);
    if (!next) setCreated(null);
  };
  return (
    <Dialog open={open} onOpenChange={close}>
      <DialogPopup className="sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{created ? "Token created" : "New API token"}</DialogTitle>
        </DialogHeader>
        <DialogPanel>{created ? <ShowToken token={created} onDone={() => close(false)} /> : <NewTokenForm target={footer} onCreated={setCreated} />}</DialogPanel>
        <DialogFooter variant="bare" ref={setFooter} className="block in-[[data-slot=dialog-popup]:has([data-slot=dialog-panel])]:pt-5" />
      </DialogPopup>
    </Dialog>
  );
}

function NewTokenForm({ target, onCreated }: { target: HTMLElement | null; onCreated: (t: CreatedApiToken) => void }) {
  const formId = useId();
  const create = useCreateApiToken();
  const [name, setName] = useState("");
  const [scope, setScope] = useState<ApiTokenScope>("read");
  const [expiry, setExpiry] = useState<Expiry>("90");
  const valid = name.trim().length > 0 && name.trim().length <= 60;

  const save = () =>
    create.mutate(
      { name: name.trim(), scope, expiresInDays: expiry === "never" ? null : Number(expiry) },
      {
        onSuccess: onCreated,
        onError: (error) => {
          console.error("Failed to create the API token", error);
          errorToast("Couldn't create the token", save);
        },
      },
    );

  return (
    <form
      id={formId}
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) save();
      }}
      className="flex flex-col gap-5"
    >
      <div>
        <FormLabel>Name</FormLabel>
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Claude, budget script" maxLength={60} aria-label="Token name" autoFocus />
      </div>
      <div>
        <FormLabel>Access</FormLabel>
        <Segmented options={SCOPES} value={scope} onChange={setScope} label="Access" />
        <p className="mt-1.5 text-muted-foreground text-xs">
          {scope === "read" ? "Can read your accounts, transactions and the rest, but not change them." : "Can also add, edit and delete your data."}
        </p>
      </div>
      <div>
        <FormLabel>Expires</FormLabel>
        <Segmented options={EXPIRIES} value={expiry} onChange={setExpiry} label="Expires" />
      </div>
      <FormActions formId={formId} target={target} submitLabel="Create token" disabled={!valid || create.isPending} />
    </form>
  );
}

function ShowToken({ token, onDone }: { token: CreatedApiToken; onDone: () => void }) {
  const copy = async () => {
    try {
      await navigator.clipboard.writeText(token.token);
      toastManager.add({ type: "success", title: "Token copied" });
    } catch {
      errorToast("Couldn't copy: select the token and copy it");
    }
  };
  return (
    <div className="flex flex-col gap-4">
      <Alert variant="warning">
        <TriangleAlert />
        <AlertTitle>Copy it now</AlertTitle>
        <AlertDescription>You won&apos;t see this token again. Anyone with it can {token.scope === "write" ? "read and change" : "read"} your data.</AlertDescription>
      </Alert>
      <div className="flex items-center gap-2">
        <Input readOnly value={token.token} aria-label="API token" className="font-mono" onFocus={(e) => e.currentTarget.select()} />
        <Button type="button" variant="outline" size="icon" aria-label="Copy token" onClick={() => void copy()}>
          <Copy />
        </Button>
      </div>
      <p className="text-muted-foreground text-xs">
        Send it in the <code className="font-mono">Authorization: Bearer</code> header to {new URL(API_URL).host}.
      </p>
      <Button type="button" size="xl" onClick={onDone}>
        Done
      </Button>
    </div>
  );
}
