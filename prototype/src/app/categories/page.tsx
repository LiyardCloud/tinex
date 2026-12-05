"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Plus, Receipt } from "lucide-react";
import { CategoryDialog } from "@/components/categories/category-dialog";
import { WidgetCard } from "@/components/dashboard/widget-card";
import { PageSkeleton } from "@/components/page";
import { IconTile } from "@/components/tinex/icon-tile";
import { Button } from "@/components/ui/button";
import { iconByName } from "@/lib/icons";
import { useMockData } from "@/lib/mock/store";
import type { Category, CategoryKind, MockData } from "@/lib/mock/types";

/**
 * Categories (C1 rev2). Prod: Income / Expenses lists of cards (icon, name, type), system Transfer In / Out
 * on top, edit and delete icons on each card, defaults can't be deleted.
 * Here (decisions 01.12): the plain list — icon, name and how many transactions use the category,
 * most used first; a tap opens the category page (02.12 — was Edit in C1 rev2; Edit, merge and delete
 * are the pencil on that page). The "stats" option (averages per month) was dropped after review. No subcategories, no tags, no system transfer categories.
 */
export default function CategoriesPage() {
  const data = useMockData();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-24 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      {data ? <Categories data={data} /> : <PageSkeleton />}
    </div>
  );
}

function Categories({ data }: { data: MockData }) {
  const [dialog, setDialog] = useState<{ kind: CategoryKind } | null>(null);
  const counts = useMemo(() => {
    const m = new Map<string, number>();
    for (const t of data.transactions) m.set(t.categoryId, (m.get(t.categoryId) ?? 0) + 1);
    return m;
  }, [data.transactions]);
  const count = (c: Category) => counts.get(c.id) ?? 0;

  const card = (kind: CategoryKind) => {
    const list = data.categories.filter((c) => c.kind === kind).sort((a, b) => count(b) - count(a) || a.name.localeCompare(b.name));
    return (
      <WidgetCard
        title={kind === "expense" ? "Expenses" : "Income"}
        action={
          <Button size="xs" variant="ghost" onClick={() => setDialog({ kind })} aria-label={`Add ${kind} category`}>
            <Plus />
            Add
          </Button>
        }
        list
      >
        {list.map((c) => (
          <Row key={c.id} category={c} count={count(c)} />
        ))}
        {list.length === 0 && <p className="px-4 py-3 text-muted-foreground text-sm">No {kind} categories yet.</p>}
      </WidgetCard>
    );
  };

  return (
    <>
      <header className="mb-6 flex items-center justify-between gap-3">
        <h1 className="font-heading font-semibold text-2xl tracking-tight">Categories</h1>
        <Button size="sm" variant="outline" onClick={() => setDialog({ kind: "expense" })}>
          <Plus />
          Add category
        </Button>
      </header>

      <div className="flex flex-col gap-5 md:grid md:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] md:items-start md:gap-6">
        {card("expense")}
        {card("income")}
      </div>

      <CategoryDialog open={dialog !== null} onOpenChange={(o) => !o && setDialog(null)} data={data} kind={dialog?.kind} />
    </>
  );
}

/** Icon, name, transaction count (number + receipt icon). A tap opens the category page. */
function Row({ category, count }: { category: Category; count: number }) {
  return (
    <Link
      href={`/transactions/category/${category.id}?from=categories`}
      className="flex w-full items-center gap-3 px-4 py-2.5 text-left outline-none transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <IconTile icon={iconByName(category.icon)} color={category.color} />
      <span className="min-w-0 flex-1 truncate font-medium text-sm">{category.name}</span>
      {count ? (
        <span className="flex items-center gap-1 text-muted-foreground text-sm tabular-nums" aria-label={`${count} transactions`}>
          {count}
          <Receipt aria-hidden className="size-3.5" />
        </span>
      ) : (
        <span className="text-muted-foreground/60 text-xs">Not used</span>
      )}
    </Link>
  );
}
