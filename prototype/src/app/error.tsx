"use client";

import Link from "next/link";
import { TriangleAlert } from "lucide-react";
import { EmptyState } from "@/components/tinex/states";
import { Button } from "@/components/ui/button";

/** G1: a page that crashed keeps the menu and offers a retry (prod: Next's default error screen). */
export default function ErrorPage({ reset }: { error: Error; reset: () => void }) {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-16 pb-24 md:px-8">
      <EmptyState
        icon={TriangleAlert}
        title="Something went wrong"
        description="This page couldn't load. Your data is safe — try again, or go back Home."
        className="py-16"
        action={
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button onClick={reset}>Try again</Button>
            <Button variant="outline" render={<Link href="/" />}>
              Go to Home
            </Button>
          </div>
        }
      />
    </div>
  );
}
