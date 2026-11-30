import {
  Briefcase,
  Bus,
  Circle,
  Clapperboard,
  Coffee,
  Gift,
  HeartPulse,
  House,
  Laptop,
  type LucideIcon,
  Percent,
  Repeat,
  ShoppingBag,
  ShoppingCart,
  Zap,
} from "lucide-react";
import type { Category } from "@/lib/mock/types";

const ICONS: Record<string, LucideIcon> = {
  Briefcase,
  Bus,
  Clapperboard,
  Coffee,
  Gift,
  HeartPulse,
  House,
  Laptop,
  Percent,
  Repeat,
  ShoppingBag,
  ShoppingCart,
  Zap,
};

export function CategoryIcon({ category, className }: { category?: Category; className?: string }) {
  const Icon = (category && ICONS[category.icon]) || Circle;
  return (
    <span
      className={className ?? "flex size-9 shrink-0 items-center justify-center rounded-full"}
      style={{ backgroundColor: `${category?.color ?? "#888888"}22`, color: category?.color ?? "#888888" }}
    >
      <Icon className="size-4" />
    </span>
  );
}
