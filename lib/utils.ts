import { type ClassValue, clsx } from "clsx"
import { twMerge } from "tailwind-merge"

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs))
}

/** «1 account», «3 accounts» — English plural with an «s». */
export const plural = (n: number, one: string) => `${n} ${one}${n === 1 ? "" : "s"}`
