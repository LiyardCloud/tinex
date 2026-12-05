// Made-up sample values for the /design catalog (dev only). Not user data.
import type { AccountView, CategoryRowData, CategoryView, DayGroupData, TransactionRowData, UpcomingItem } from "@/lib/view-types";

const iso = (daysFromNow: number, time = "09:00") => {
  const d = new Date();
  d.setDate(d.getDate() + daysFromNow);
  const [h, m] = time.split(":").map(Number);
  d.setHours(h, m, 0, 0);
  return d.toISOString();
};

export const DEMO_CATEGORIES: CategoryView[] = [
  { id: "groceries", name: "Groceries", type: "expense", icon: "ShoppingCart", color: "#22c55e" },
  { id: "cafes", name: "Cafes", type: "expense", icon: "Coffee", color: "#f97316" },
  { id: "transport", name: "Transport", type: "expense", icon: "Bus", color: "#0ea5e9" },
  { id: "subscriptions", name: "Subscriptions", type: "expense", icon: "Repeat", color: "#8b5cf6" },
  { id: "salary", name: "Salary", type: "income", icon: "Briefcase", color: "#16a34a" },
];

export const DEMO_ACCOUNTS: (AccountView & { isDefault?: boolean })[] = [
  { id: "a1", name: "Main card", type: "bank", currency: "UAH", balance: 24180.5, color: "#6366f1", isDefault: true },
  { id: "a2", name: "Cash", type: "cash", currency: "UAH", balance: 3150, color: "#14b8a6" },
  { id: "a3", name: "USD card", type: "credit_card", currency: "USD", balance: -120.4, color: "#2563eb" },
  { id: "a4", name: "Savings", type: "bank", currency: "EUR", balance: 2600, isSaving: true },
];

export const DEMO_ROWS: TransactionRowData[] = [
  { id: "r1", date: iso(0, "08:40"), title: "Supermarket", meta: ["Main card", "Groceries"], color: "#22c55e", icon: "ShoppingCart", amount: -412.6, currency: "UAH" },
  { id: "r2", date: iso(-1, "10:00"), title: "Salary", meta: ["Main card", "Salary"], color: "#16a34a", icon: "Briefcase", amount: 52000, currency: "UAH" },
  { id: "r3", date: iso(-1, "13:00"), title: "USD card → Main card", meta: ["Transfer"], isTransfer: true, amount: 300, currency: "USD", received: { amount: 12180, currency: "UAH" }, marketDeltaPct: -2.1 },
  { id: "r4", date: iso(3, "09:00"), title: "Yoga class", meta: ["Main card", "Subscriptions"], color: "#8b5cf6", icon: "Repeat", amount: -650, currency: "UAH" },
];

export const DEMO_DAYS: DayGroupData[] = [
  { key: "d0", date: iso(0), items: [DEMO_ROWS[0], { ...DEMO_ROWS[0], id: "r5", title: "Coffee", meta: ["Cash", "Cafes"], color: "#f97316", icon: "Coffee", amount: -95 }], total: -507.6, currency: "UAH" },
  { key: "d1", date: iso(-1), items: [DEMO_ROWS[1], DEMO_ROWS[2]], total: 52000, currency: "UAH" },
];

export const DEMO_UPCOMING: UpcomingItem[] = [
  { id: "u1", kind: "expense", name: "Internet", date: iso(2), amount: 350, currency: "UAH", categoryId: "subscriptions", accountId: "a1", source: "scheduled" },
  { id: "u2", kind: "expense", name: "Metro pass", date: iso(5), amount: 840, currency: "UAH", categoryId: "transport", accountId: "a1", source: "scheduled" },
  { id: "u3", kind: "income", name: "Freelance", date: iso(9), amount: 400, currency: "USD", categoryId: "salary", accountId: "a3", source: "scheduled" },
];

export const DEMO_BREAKDOWN: CategoryRowData[] = [
  { category: DEMO_CATEGORIES[0], amount: 8420, previous: 7900, share: 0.42, count: 18 },
  { category: DEMO_CATEGORIES[1], amount: 3150, previous: 3600, share: 0.16, count: 11 },
  { category: DEMO_CATEGORIES[2], amount: 1240, previous: 0, share: 0.06, count: 7 },
];

export const DEMO_BALANCE = Array.from({ length: 30 }, (_, i) => ({ label: String(i + 1), value: 21000 + Math.round(Math.sin(i / 4) * 2500 + i * 120) }));
export const DEMO_MONTHS = ["Jul", "Aug", "Sep", "Oct", "Nov", "Dec"].map((label, i) => ({ label, income: 50000 + i * 800, expense: 31000 + ((i * 3700) % 9000) }));
export const DEMO_PROJECTION = Array.from({ length: 7 }, (_, i) => ({ label: `M${i}`, value: 27000 - i * 4100 }));
