"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";
import { useAuth } from "@/app/_providers/AuthProvider";
import { LoadError, ScreenSkeleton } from "@/components/tinex/states";
import { useFinanceData } from "@/hooks/data";
import { t } from "@/lib/i18n";
import { Dashboard } from "@/modules/dashboard";

/** Home: overview only — balance, what needs attention, budgets, shortcuts. Signed-out visitors go to /welcome. */
export default function HomePage() {
  const router = useRouter();
  const { user, authLoading } = useAuth();
  const { data, base, error, retry } = useFinanceData();

  useEffect(() => {
    if (!authLoading && !user) router.replace("/welcome");
  }, [authLoading, user, router]);

  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-28 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      <header className="mb-6">
        <h1 className="font-heading font-semibold text-2xl tracking-tight">{t.nav.dashboard}</h1>
      </header>
      {error ? <LoadError onRetry={retry} /> : data && user ? <Dashboard data={data} base={base} /> : <ScreenSkeleton rows={3} />}
    </div>
  );
}
