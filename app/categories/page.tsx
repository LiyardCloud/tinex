"use client";

import { useMemo, useState } from "react";
import { Plus } from "lucide-react";
import { LoadError, ScreenSkeleton } from "@/components/tinex/states";
import { WidgetCard } from "@/components/tinex/widget-card";
import { Button } from "@/components/ui/button";
import type { CategoryType } from "@/core/models";
import { useFinanceData } from "@/hooks/data";
import { CategoryDialog, CategoryListRow } from "@/modules/categories";
import { categoryCounts, type FinanceData, pickableCategories } from "@/modules/finance";

/**
 * Categories (C1 rev2). Prod: Income / Expenses lists of cards (icon, name, type), system Transfer In / Out
 * on top, edit and delete icons on each card, defaults can't be deleted, nested categories.
 * Here (decisions 01.12): the plain list — icon, name and how many transactions use the category,
 * most used first; a tap opens the category page (02.12; Edit, merge and delete are the pencil on that page).
 * Flat list (no nesting), no system transfer categories. Desktop: Expenses and Income side by side.
 */
export default function CategoriesPage() {
  const { data, error, retry } = useFinanceData();
  return (
    <div className="mx-auto w-full max-w-3xl px-4 pt-6 pb-28 md:max-w-6xl md:px-8 md:pt-10 md:pb-10">
      {error ? <LoadError onRetry={retry} /> : data ? <Categories data={data} /> : <ScreenSkeleton rows={6} />}
    </div>
  );
}

function Categories({ data }: { data: FinanceData }) {
  const [dialog, setDialog] = useState<{ kind: CategoryType } | null>(null);
  const counts = useMemo(() => categoryCounts(data), [data]);
  const categories = useMemo(() => pickableCategories(data.categories), [data.categories]);
  const count = (id: string) => counts.get(id) ?? 0;

  const card = (kind: CategoryType) => {
    const list = categories.filter((c) => c.type === kind).sort((a, b) => count(b.id) - count(a.id) || a.name.localeCompare(b.name));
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
          <CategoryListRow key={c.id} category={c} count={count(c.id)} />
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
