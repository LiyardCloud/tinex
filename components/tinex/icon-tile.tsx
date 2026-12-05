import type { LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

const SIZES = {
  sm: "size-7 rounded-md [&_svg]:size-3.5",
  md: "size-10 rounded-lg [&_svg]:size-5",
  lg: "size-9 rounded-lg [&_svg]:size-[18px]",
} as const;

/**
 * Colored square with an icon — the prod signature for categories, accounts and stats.
 * Background is the color at ~14%. No glow halo (A1 comment): the tile stays a flat rounded square.
 */
export function IconTile({
  icon: Icon,
  color,
  size = "md",
  className,
}: {
  icon: LucideIcon;
  color: string;
  size?: keyof typeof SIZES;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn("flex shrink-0 items-center justify-center", SIZES[size], className)}
      style={{
        backgroundColor: `color-mix(in srgb, ${color} 14%, transparent)`,
        color,
      }}
    >
      <Icon />
    </span>
  );
}
