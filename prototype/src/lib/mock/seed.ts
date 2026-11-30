import type {
  Account,
  Budget,
  Category,
  MockData,
  ScheduledPayment,
  Transaction,
  Transfer,
  Wishlist,
} from "./types";
import { RATES_TO_UAH } from "../rates";

export const SEED_VERSION = 1;

/** Deterministic PRNG so every reset gives the same shape of data. */
function mulberry32(seed: number) {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const round2 = (n: number) => Math.round(n * 100) / 100;

const accounts: Account[] = [
  { id: "acc-mono", name: "Mono Black", type: "card", currency: "UAH", initialBalance: 18500, color: "#6366f1" },
  { id: "acc-cash", name: "Cash", type: "cash", currency: "UAH", initialBalance: 3200, color: "#10b981" },
  { id: "acc-usd", name: "Wise USD", type: "card", currency: "USD", initialBalance: 1450, color: "#0ea5e9" },
  { id: "acc-eur", name: "EUR savings", type: "savings", currency: "EUR", initialBalance: 2600, color: "#f59e0b" },
  { id: "acc-inv", name: "Broker", type: "investment", currency: "USD", initialBalance: 4200, color: "#a855f7" },
];

const categories: Category[] = [
  { id: "cat-groceries", name: "Groceries", kind: "expense", icon: "ShoppingCart", color: "#22c55e" },
  { id: "cat-cafe", name: "Cafes", kind: "expense", icon: "Coffee", color: "#f97316" },
  { id: "cat-transport", name: "Transport", kind: "expense", icon: "Bus", color: "#0ea5e9" },
  { id: "cat-rent", name: "Rent", kind: "expense", icon: "House", color: "#ef4444" },
  { id: "cat-utilities", name: "Utilities", kind: "expense", icon: "Zap", color: "#eab308" },
  { id: "cat-subs", name: "Subscriptions", kind: "expense", icon: "Repeat", color: "#8b5cf6" },
  { id: "cat-health", name: "Health", kind: "expense", icon: "HeartPulse", color: "#ec4899" },
  { id: "cat-fun", name: "Entertainment", kind: "expense", icon: "Clapperboard", color: "#14b8a6" },
  { id: "cat-shopping", name: "Shopping", kind: "expense", icon: "ShoppingBag", color: "#f43f5e" },
  { id: "cat-gifts", name: "Gifts", kind: "expense", icon: "Gift", color: "#d946ef" },
  { id: "cat-salary", name: "Salary", kind: "income", icon: "Briefcase", color: "#16a34a" },
  { id: "cat-freelance", name: "Freelance", kind: "income", icon: "Laptop", color: "#2563eb" },
  { id: "cat-cashback", name: "Cashback", kind: "income", icon: "Percent", color: "#65a30d" },
];

type Pattern = {
  categoryId: string;
  accountId: string;
  names: string[];
  min: number;
  max: number;
  perMonth: number;
};

const expensePatterns: Pattern[] = [
  { categoryId: "cat-groceries", accountId: "acc-mono", names: ["Silpo", "ATB", "Novus", "Fora"], min: 250, max: 1800, perMonth: 12 },
  { categoryId: "cat-cafe", accountId: "acc-mono", names: ["Aroma Kava", "Lviv Croissants", "Blue Cup"], min: 90, max: 420, perMonth: 8 },
  { categoryId: "cat-cafe", accountId: "acc-cash", names: ["Coffee stand", "Bakery"], min: 60, max: 180, perMonth: 3 },
  { categoryId: "cat-transport", accountId: "acc-mono", names: ["Uklon", "Bolt", "Metro top-up"], min: 30, max: 380, perMonth: 7 },
  { categoryId: "cat-health", accountId: "acc-mono", names: ["Pharmacy", "Dentist"], min: 150, max: 2400, perMonth: 1 },
  { categoryId: "cat-fun", accountId: "acc-mono", names: ["Cinema", "Concert tickets", "Bowling"], min: 200, max: 1500, perMonth: 2 },
  { categoryId: "cat-shopping", accountId: "acc-mono", names: ["Rozetka", "Zara", "IKEA"], min: 400, max: 4200, perMonth: 2 },
  { categoryId: "cat-shopping", accountId: "acc-usd", names: ["Amazon", "AliExpress"], min: 12, max: 90, perMonth: 1 },
  { categoryId: "cat-gifts", accountId: "acc-cash", names: ["Birthday gift", "Flowers"], min: 300, max: 1200, perMonth: 0.5 },
];

const MONTHS = 3;

function isoAt(base: Date, dayOffset: number, hour: number, minute: number) {
  const d = new Date(base);
  d.setDate(d.getDate() - dayOffset);
  d.setHours(hour, minute, 0, 0);
  return d.toISOString();
}

export function createSeed(now: Date = new Date()): MockData {
  const rand = mulberry32(20261129);
  const pick = <T,>(xs: T[]) => xs[Math.floor(rand() * xs.length)];
  const days = MONTHS * 30;

  const transactions: Transaction[] = [];
  const transfers: Transfer[] = [];
  let seq = 1;
  let n = 1;

  const pushTx = (t: Omit<Transaction, "id" | "seq">) => {
    transactions.push({ ...t, id: `tx-${n++}`, seq: seq++ });
  };

  for (const p of expensePatterns) {
    const count = Math.round(p.perMonth * MONTHS);
    for (let i = 0; i < count; i++) {
      const dayOffset = Math.floor(rand() * days);
      // Some pairs share the exact same minute to exercise stable ordering.
      const hour = 8 + Math.floor(rand() * 14);
      const minute = rand() < 0.15 ? 0 : Math.floor(rand() * 60);
      pushTx({
        accountId: p.accountId,
        kind: "expense",
        amount: round2(p.min + rand() * (p.max - p.min)),
        name: pick(p.names),
        categoryId: p.categoryId,
        date: isoAt(now, dayOffset, hour, minute),
      });
    }
  }

  // Monthly fixed items.
  for (let m = 0; m < MONTHS; m++) {
    const monthStart = new Date(now.getFullYear(), now.getMonth() - m, 1, 10, 0);
    if (monthStart > now) continue;
    const at = (day: number, h = 10) => {
      const d = new Date(monthStart);
      d.setDate(day);
      d.setHours(h, 0, 0, 0);
      return d <= now ? d.toISOString() : null;
    };
    const rent = at(1, 9);
    if (rent) pushTx({ accountId: "acc-mono", kind: "expense", amount: 16000, name: "Rent", categoryId: "cat-rent", date: rent });
    const util = at(12, 19);
    if (util) pushTx({ accountId: "acc-mono", kind: "expense", amount: round2(1900 + rand() * 900), name: "Utilities", categoryId: "cat-utilities", date: util });
    const spotify = at(5, 8);
    if (spotify) pushTx({ accountId: "acc-usd", kind: "expense", amount: 10.99, name: "Spotify", categoryId: "cat-subs", date: spotify });
    const netflix = at(18, 8);
    if (netflix) pushTx({ accountId: "acc-usd", kind: "expense", amount: 15.49, name: "Netflix", categoryId: "cat-subs", date: netflix });
    const icloud = at(22, 8);
    if (icloud) pushTx({ accountId: "acc-mono", kind: "expense", amount: 99, name: "iCloud+", categoryId: "cat-subs", date: icloud });
    const salary = at(3, 11);
    if (salary) pushTx({ accountId: "acc-usd", kind: "income", amount: 2800, name: "Salary", categoryId: "cat-salary", date: salary });
    const cashback = at(28, 12);
    if (cashback) pushTx({ accountId: "acc-mono", kind: "income", amount: round2(120 + rand() * 260), name: "Cashback", categoryId: "cat-cashback", date: cashback });

    // Salary conversion USD -> UAH with a bank spread.
    const conv = at(4, 13);
    if (conv) {
      const usd = 1500;
      const rate = RATES_TO_UAH.USD * (0.985 + rand() * 0.01);
      transfers.push({ id: `tr-${n++}`, fromAccountId: "acc-usd", toAccountId: "acc-mono", amountFrom: usd, amountTo: round2(usd * rate), fee: 0, date: conv, seq: seq++ });
    }
    const atm = at(15, 18);
    if (atm) transfers.push({ id: `tr-${n++}`, fromAccountId: "acc-mono", toAccountId: "acc-cash", amountFrom: 2000, amountTo: 2000, fee: 0, date: atm, seq: seq++ });
    const save = at(6, 20);
    if (save) {
      const usd = 300;
      const eur = round2((usd * RATES_TO_UAH.USD) / RATES_TO_UAH.EUR * 0.99);
      transfers.push({ id: `tr-${n++}`, fromAccountId: "acc-usd", toAccountId: "acc-eur", amountFrom: usd, amountTo: eur, fee: 1.5, date: save, seq: seq++ });
    }
  }

  // Freelance income, irregular.
  for (let i = 0; i < 3; i++) {
    pushTx({ accountId: "acc-usd", kind: "income", amount: round2(400 + rand() * 900), name: pick(["Client A", "Client B", "Upwork"]), categoryId: "cat-freelance", date: isoAt(now, Math.floor(rand() * days), 15, 30) });
  }

  // One transaction a few days in the future: must not count in the current balance.
  pushTx({ accountId: "acc-mono", kind: "expense", amount: 650, name: "Pre-booked yoga", categoryId: "cat-health", date: isoAt(now, -3, 9, 0) });

  const budgets: Budget[] = [
    { id: "bud-1", categoryId: "cat-groceries", limit: 12000, currency: "UAH", period: "month" },
    { id: "bud-2", categoryId: "cat-cafe", limit: 3000, currency: "UAH", period: "month" },
    { id: "bud-3", categoryId: "cat-transport", limit: 2000, currency: "UAH", period: "month" },
    { id: "bud-4", categoryId: "cat-shopping", limit: 150, currency: "USD", period: "month" },
    { id: "bud-5", categoryId: "cat-fun", limit: 2500, currency: "UAH", period: "month" },
  ];

  const wishlists: Wishlist[] = [
    {
      id: "wl-1",
      name: "Home office",
      items: [
        { id: "wi-1", name: "Standing desk", price: 420, currency: "USD", done: false },
        { id: "wi-2", name: "Monitor arm", price: 3200, currency: "UAH", done: true },
        { id: "wi-3", name: "Desk lamp", price: 1900, currency: "UAH", done: false },
      ],
    },
    {
      id: "wl-2",
      name: "Trip to Lisbon",
      items: [
        { id: "wi-4", name: "Flights", price: 380, currency: "EUR", done: false },
        { id: "wi-5", name: "Hotel, 5 nights", price: 640, currency: "EUR", done: false },
      ],
    },
  ];

  const nextOf = (day: number) => {
    const d = new Date(now.getFullYear(), now.getMonth(), day, 9, 0);
    if (d <= now) d.setMonth(d.getMonth() + 1);
    return d.toISOString();
  };

  const scheduled: ScheduledPayment[] = [
    { id: "sch-1", kind: "expense", name: "Rent", amount: 16000, accountId: "acc-mono", categoryId: "cat-rent", nextDate: nextOf(1), repeat: "monthly" },
    { id: "sch-2", kind: "expense", name: "Spotify", amount: 10.99, accountId: "acc-usd", categoryId: "cat-subs", nextDate: nextOf(5), repeat: "monthly" },
    { id: "sch-3", kind: "expense", name: "Netflix", amount: 15.49, accountId: "acc-usd", categoryId: "cat-subs", nextDate: nextOf(18), repeat: "monthly" },
    { id: "sch-4", kind: "expense", name: "Utilities", amount: 2400, accountId: "acc-mono", categoryId: "cat-utilities", nextDate: nextOf(12), repeat: "monthly" },
    { id: "sch-5", kind: "income", name: "Salary", amount: 2800, accountId: "acc-usd", categoryId: "cat-salary", nextDate: nextOf(3), repeat: "monthly" },
  ];

  return {
    version: SEED_VERSION,
    seededAt: now.toISOString(),
    accounts,
    categories,
    transactions,
    transfers,
    budgets,
    wishlists,
    scheduled,
    nextSeq: seq,
  };
}
