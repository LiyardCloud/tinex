import Link from "next/link";
import { SearchX } from "lucide-react";
import { EmptyState } from "@/components/tinex/states";
import { Button } from "@/components/ui/button";
import { t } from "@/lib/i18n";
import { HOME_HREF } from "@/lib/nav";

/** 404 inside the app chrome (prod showed Next's default black page — G1). */
export default function NotFound() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-16 pb-24 md:px-8">
      <EmptyState
        icon={SearchX}
        title={t.shell.notFoundTitle}
        description={t.shell.notFoundHint}
        className="py-16"
        action={
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button render={<Link href={HOME_HREF} />}>{t.shell.goHome}</Button>
            <Button variant="outline" render={<Link href="/transactions" />}>
              {t.nav.transactions}
            </Button>
          </div>
        }
      />
    </div>
  );
}
