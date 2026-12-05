import Link from "next/link";
import { SearchX } from "lucide-react";
import { EmptyState } from "@/components/tinex/states";
import { Button } from "@/components/ui/button";

/** G1: prod had Next's default black 404 without the app around it. */
export default function NotFound() {
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-16 pb-24 md:px-8">
      <EmptyState
        icon={SearchX}
        title="Page not found"
        description="The link may be old, or the account, budget or list was deleted."
        className="py-16"
        action={
          <div className="flex flex-col gap-2 sm:flex-row">
            <Button render={<Link href="/" />}>Go to Home</Button>
            <Button variant="outline" render={<Link href="/transactions" />}>
              Transactions
            </Button>
          </div>
        }
      />
    </div>
  );
}
