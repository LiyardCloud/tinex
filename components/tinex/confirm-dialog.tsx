"use client";

import { createContext, useCallback, useContext, useRef, useState } from "react";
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
import { Field, FieldLabel } from "@/components/ui/field";
import { Input } from "@/components/ui/input";

export interface ConfirmOptions {
  title: string;
  description?: React.ReactNode;
  confirmLabel?: string;
  /** Red confirm button for deletions. */
  destructive?: boolean;
  /** The confirm button stays disabled until this exact text is typed (bulk deletions). */
  typeToConfirm?: string;
  /** Extra button between Cancel and confirm that keeps the dialog open (e.g. «Export backup first»). */
  secondaryAction?: { label: string; onClick: () => void };
}

type Confirm = (options: ConfirmOptions) => Promise<boolean>;

const ConfirmContext = createContext<Confirm | null>(null);

/**
 * Promise-based confirmation in the kit's AlertDialog — the replacement for `window.confirm` / `prompt`
 * (G1: no native dialogs). `const ok = await askConfirm({ title: "Delete budget?", destructive: true })` with `const askConfirm = useConfirm()`.
 */
export function ConfirmProvider({ children }: { children: React.ReactNode }) {
  const [options, setOptions] = useState<ConfirmOptions | null>(null);
  const [typed, setTyped] = useState("");
  const resolver = useRef<((ok: boolean) => void) | null>(null);

  const confirm = useCallback<Confirm>((next) => {
    resolver.current?.(false);
    setTyped("");
    setOptions(next);
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve;
    });
  }, []);

  const finish = (ok: boolean) => {
    resolver.current?.(ok);
    resolver.current = null;
    setOptions(null);
  };

  const blocked = !!options?.typeToConfirm && typed.trim().toLowerCase() !== options.typeToConfirm.toLowerCase();

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <AlertDialog open={options !== null} onOpenChange={(open) => !open && finish(false)}>
        <AlertDialogPopup>
          <AlertDialogHeader>
            <AlertDialogTitle>{options?.title}</AlertDialogTitle>
            {options?.description && <AlertDialogDescription>{options.description}</AlertDialogDescription>}
          </AlertDialogHeader>
          {options?.typeToConfirm && (
            <Field className="px-6">
              <FieldLabel>
                Type <span className="font-mono font-semibold">{options.typeToConfirm}</span> to confirm
              </FieldLabel>
              <Input value={typed} onChange={(e) => setTyped(e.target.value)} autoComplete="off" autoFocus />
            </Field>
          )}
          <AlertDialogFooter>
            <AlertDialogClose render={<Button variant="ghost" />}>Cancel</AlertDialogClose>
            {options?.secondaryAction && (
              <Button variant="outline" onClick={options.secondaryAction.onClick}>
                {options.secondaryAction.label}
              </Button>
            )}
            <Button variant={options?.destructive ? "destructive" : "default"} disabled={blocked} onClick={() => finish(true)}>
              {options?.confirmLabel ?? "Confirm"}
            </Button>
          </AlertDialogFooter>
        </AlertDialogPopup>
      </AlertDialog>
    </ConfirmContext.Provider>
  );
}

export function useConfirm(): Confirm {
  const confirm = useContext(ConfirmContext);
  if (!confirm) throw new Error("useConfirm needs <ConfirmProvider>");
  return confirm;
}
