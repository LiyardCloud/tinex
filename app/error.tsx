"use client";

import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { EmptyState } from "@/components/tinex/states";
import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { HOME_HREF } from "@/lib/nav";

/** A page that crashed keeps the menu and offers a retry (G1; prod showed Next's default error screen). */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-16 pb-24 md:px-8">
      <EmptyState
        icon={TriangleAlert}
        title={t.shell.errorTitle}
        description={t.shell.errorHint}
        className="py-16"
        action={
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button onClick={reset}>{t.shell.tryAgain}</Button>
            <Button variant="outline" render={<Link href={HOME_HREF} />}>
              {t.shell.goHome}
            </Button>
          </div>
        }
      />
    </div>
  );
}
