"use client";

import Link from "next/link";
import { Receipt } from "lucide-react";
import { IconTile } from "@/components/tinex/icon-tile";
import type { Category } from "@/core/models";
import { iconByName } from "@/lib/icons";

/**
 * A row of the Categories list (C1): icon, name, how many transactions use it (number + receipt icon,
 * «Not used» at 0). A tap opens the category page (decision 02.12); Edit / Merge / Delete live there.
 */
export function CategoryListRow({ category, count }: { category: Pick<Category, "id" | "name" | "icon" | "color">; count: number }) {
  return (
    <Link
      href={`/transactions/category/${category.id}?from=categories`}
      className="flex w-full items-center gap-3 px-4 py-2.5 text-left outline-none transition-colors hover:bg-surface-hover focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-inset"
    >
      <IconTile icon={iconByName(category.icon)} color={category.color} />
      <span className="min-w-0 flex-1 truncate font-medium text-sm">{category.name}</span>
      {count ? (
        <span className="flex items-center gap-1 text-muted-foreground text-sm tabular-nums" aria-label={`${count} transaction${count === 1 ? "" : "s"}`}>
          {count}
          <Receipt aria-hidden className="size-3.5" />
        </span>
      ) : (
        <span className="text-muted-foreground/60 text-xs">Not used</span>
      )}
    </Link>
  );
}
