"use client";

import { useState } from "react";
import Link from "next/link";
import { CircleAlert, Info, Link2, ShieldCheck } from "lucide-react";
import { useAuth } from "@/app/_providers/AuthProvider";
import { Segmented } from "@/components/tinex/segmented";
import { LoadError } from "@/components/tinex/states";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardDescription, CardHeader, CardPanel, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import type { ApiTokenScope, OAuthConsentRequest } from "@/core/models";
import { ApiError, useAnswerConsent, useConsentRequestQuery } from "@/hooks/data";
import { signInToConnectPath } from "./logic";

const ACCESS = [
  ["write", "Read & write"],
  ["read", "Read only"],
] as const satisfies readonly (readonly [ApiTokenScope, string])[];

const CAN: Record<ApiTokenScope, string[]> = {
  read: ["See your accounts, balances and transactions", "See budgets, scheduled payments and wishlists"],
  write: ["See your accounts, balances and transactions", "See budgets, scheduled payments and wishlists", "Add, edit and delete your data"],
};

function ConsentCard({ children }: { children: React.ReactNode }) {
  return <Card className="w-full max-w-md">{children}</Card>;
}

/**
 * OAuth consent (TNX-115): an app such as the Claude connector asks for access to the person's Tinex data. The
 * request comes from the Tinex server (`/oauth/authorize` → /connect?request=…); the answer sends the browser back
 * to the app with a one-time code, or with «access denied».
 */
export function ConsentScreen({ requestId }: { requestId: string | null }) {
  const { user, authLoading } = useAuth();
  const request = useConsentRequestQuery(user ? requestId : null);

  if (!requestId) return <Problem title="Nothing to connect" text="This page opens from an app that connects to Tinex. Start again from that app." />;
  if (authLoading || (user && request.isPending)) return <Loading />;
  if (!user) return <SignInFirst requestId={requestId} />;
  if (request.isError) {
    if (request.error instanceof ApiError && request.error.status === 404) {
      return <Problem title="This link has expired" text="Requests to connect last 10 minutes and work once. Go back to the app and connect again." />;
    }
    return (
      <ConsentCard>
        <LoadError onRetry={() => void request.refetch()} />
      </ConsentCard>
    );
  }
  return <Decide request={request.data!} email={user.email} />;
}

function Loading() {
  return (
    <ConsentCard>
      <CardPanel className="flex flex-col gap-4" aria-busy="true" aria-label="Loading">
        <Skeleton className="mx-auto h-7 w-3/4" />
        <Skeleton className="h-16 w-full" />
        <Skeleton className="h-10 w-full" />
      </CardPanel>
    </ConsentCard>
  );
}

function Problem({ title, text }: { title: string; text: string }) {
  return (
    <ConsentCard>
      <CardHeader>
        <CardTitle className="text-center text-xl">{title}</CardTitle>
        <CardDescription className="text-center">{text}</CardDescription>
      </CardHeader>
    </ConsentCard>
  );
}

function SignInFirst({ requestId }: { requestId: string }) {
  return (
    <ConsentCard>
      <CardHeader>
        <CardTitle className="text-center text-xl">Sign in to connect</CardTitle>
        <CardDescription className="text-center">An app wants to connect to your Tinex account. Sign in first, then you can allow or decline it.</CardDescription>
      </CardHeader>
      <CardPanel>
        <Button className="w-full" render={<Link href={signInToConnectPath(requestId)} />}>
          Sign in
        </Button>
      </CardPanel>
    </ConsentCard>
  );
}

function Decide({ request, email }: { request: OAuthConsentRequest; email: string }) {
  const answer = useAnswerConsent();
  const [scope, setScope] = useState<ApiTokenScope>(request.scope);
  const [leaving, setLeaving] = useState<"allow" | "deny" | null>(null);
  const host = request.clientHost ?? request.redirectHost;

  const send = (allow: boolean) => {
    setLeaving(allow ? "allow" : "deny");
    answer.mutate(
      { requestId: request.id, allow, scope: allow ? scope : undefined },
      {
        onSuccess: ({ redirectTo }) => window.location.assign(redirectTo),
        onError: (error) => {
          console.error("Failed to answer the connect request", error);
          setLeaving(null);
        },
      },
    );
  };

  if (answer.isSuccess) {
    return <Problem title={leaving === "allow" ? `Connected to ${request.clientName}` : "Declined"} text={`Taking you back to ${request.clientName}…`} />;
  }

  return (
    <ConsentCard>
      <CardHeader>
        <div className="mx-auto mb-2 flex size-12 items-center justify-center rounded-xl bg-primary/10 text-primary">
          <Link2 className="size-6" aria-hidden />
        </div>
        <CardTitle className="text-center text-xl">Connect {request.clientName} to Tinex?</CardTitle>
        <CardDescription className="text-center">
          <span className="font-medium text-foreground">{host}</span> asks for access to the Tinex account of <span className="font-medium text-foreground">{email}</span>.
        </CardDescription>
      </CardHeader>
      <CardPanel className="flex flex-col gap-5">
        {request.scope === "write" ? (
          <div>
            <Segmented options={ACCESS} value={scope} onChange={setScope} label="Access" />
          </div>
        ) : null}
        <ul className="flex flex-col gap-2 text-sm" aria-label={`${request.clientName} will be able to`}>
          {CAN[scope].map((line) => (
            <li key={line} className="flex items-start gap-2">
              <ShieldCheck className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden />
              {line}
            </li>
          ))}
        </ul>
        {request.alreadyConnected ? (
          <Alert variant="info">
            <Info />
            <AlertDescription>{request.clientName} is already connected. Allowing again replaces its access.</AlertDescription>
          </Alert>
        ) : null}
        {answer.isError ? (
          <Alert variant="error">
            <CircleAlert />
            <AlertTitle>Couldn&apos;t send your answer</AlertTitle>
            <AlertDescription>{answer.error.message}</AlertDescription>
          </Alert>
        ) : null}
        <div className="flex flex-col gap-2">
          <Button size="xl" onClick={() => send(true)} loading={leaving === "allow"} disabled={leaving !== null}>
            Allow
          </Button>
          <Button size="xl" variant="outline" onClick={() => send(false)} loading={leaving === "deny"} disabled={leaving !== null}>
            Cancel
          </Button>
        </div>
        <p className="text-center text-muted-foreground text-xs">You can disconnect it any time in Settings · Connected apps.</p>
      </CardPanel>
    </ConsentCard>
  );
}
