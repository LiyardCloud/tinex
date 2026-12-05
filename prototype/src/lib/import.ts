/**
 * Statement import, prototype side (IM1). Prod parses Monobank CSV in the browser and PDFs on the
 * server; here a file is never read — its type picks the bank and a fixed synthetic statement is
 * produced. What is real: picking the account, category from history, duplicate check against the
 * transactions already in the account.
 */
import type { CategoryKind, ImportBank, MockData } from "./mock/types";

export const BANK_LABEL: Record<ImportBank, string> = { monobank: "Monobank", privat: "PrivatBank" };
export const BANK_FORMAT: Record<ImportBank, string> = { monobank: "CSV", privat: "PDF" };

export type DetectResult = { ok: true; bank: ImportBank } | { ok: false; reason: "format" | "empty" };

/** Prod: any CSV = Monobank, a PDF is sniffed by text on the server. Here by extension only. */
export function detectBank(file: { name: string; size: number }): DetectResult {
  const ext = file.name.toLowerCase().split(".").pop();
  if (ext !== "csv" && ext !== "pdf") return { ok: false, reason: "format" };
  if (file.size === 0) return { ok: false, reason: "empty" };
  return { ok: true, bank: ext === "csv" ? "monobank" : "privat" };
}

/** The account a statement most likely belongs to: name mentions the bank, else the default UAH bank card. */
export function guessAccount(data: MockData, bank: ImportBank): string {
  const live = data.accounts.filter((a) => !a.archived);
  const word = bank === "monobank" ? "mono" : "privat";
  return (
    live.find((a) => a.name.toLowerCase().includes(word))?.id ??
    live.find((a) => a.currency === "UAH" && a.type === "bank" && a.isDefault)?.id ??
    live.find((a) => a.currency === "UAH")?.id ??
    live[0]?.id ??
    ""
  );
}

export interface StatementRow {
  key: string;
  /** ISO date-time. */
  date: string;
  name: string;
  amount: number;
  kind: CategoryKind;
}

const NEW_ROWS: { day: number; h: number; m: number; name: string; amount: number; kind?: CategoryKind }[] = [
  { day: 0, h: 8, m: 12, name: "Glovo", amount: 386 },
  { day: 1, h: 19, m: 40, name: "Silpo", amount: 1264.3 },
  { day: 1, h: 9, m: 5, name: "Aroma Kava", amount: 145 },
  { day: 2, h: 13, m: 22, name: "LIQPAY*FOP Ivanenko", amount: 950 },
  { day: 2, h: 18, m: 1, name: "Uklon", amount: 214 },
  { day: 3, h: 12, m: 0, name: "Transfer from Olena K.", amount: 1500, kind: "income" },
  { day: 4, h: 10, m: 31, name: "Kyivstar", amount: 300 },
  { day: 4, h: 20, m: 17, name: "Rozetka", amount: 2199 },
  { day: 5, h: 11, m: 46, name: "Pharmacy", amount: 318.5 },
  { day: 6, h: 16, m: 8, name: "Cashback", amount: 184.2, kind: "income" },
];

/**
 * The last 7 days of a statement: 10 new operations plus the 3 latest ones already in the account
 * (exact copies — they come back as duplicates). Same rows for both banks; Privat amounts are rounded.
 */
export function mockStatement(data: MockData, bank: ImportBank, accountId: string, now = new Date()): StatementRow[] {
  const at = (day: number, h: number, m: number) => {
    const d = new Date(now.getFullYear(), now.getMonth(), now.getDate() - day, h, m);
    return (d > now ? new Date(d.getTime() - 86_400_000) : d).toISOString();
  };
  const rows: StatementRow[] = NEW_ROWS.map((r, i) => ({
    key: `new-${i}`,
    date: at(r.day, r.h, r.m),
    name: r.name,
    amount: bank === "privat" ? Math.round(r.amount) : r.amount,
    kind: r.kind ?? "expense",
  }));
  const cutoff = now.toISOString();
  const weekAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString();
  const already = data.transactions
    .filter((t) => t.accountId === accountId && t.date <= cutoff && t.date >= weekAgo)
    .sort((a, b) => (a.date < b.date ? 1 : -1))
    .slice(0, 3);
  for (const t of already) rows.push({ key: `old-${t.id}`, date: t.date, name: t.name, amount: t.amount, kind: t.kind });
  return rows.sort((a, b) => (a.date < b.date ? 1 : -1));
}

/** Same account, same minute, same amount and name = already imported (prod: hash of the same fields). */
export function isDuplicate(data: MockData, accountId: string, r: StatementRow) {
  const minute = r.date.slice(0, 16);
  return data.transactions.some((t) => t.accountId === accountId && t.date.slice(0, 16) === minute && t.amount === r.amount && t.name === r.name && t.kind === r.kind);
}

/** Category the user gave this name before (most used); null when the name is new. Prod: name + fuzzy history match. */
export function categoryFromHistory(data: MockData, name: string, kind: CategoryKind): string | null {
  const counts = new Map<string, number>();
  const key = name.trim().toLowerCase();
  for (const t of data.transactions) if (t.kind === kind && t.name.trim().toLowerCase() === key) counts.set(t.categoryId, (counts.get(t.categoryId) ?? 0) + 1);
  let best: string | null = null;
  let n = 0;
  for (const [id, c] of counts) if (c > n && data.categories.some((x) => x.id === id)) [best, n] = [id, c];
  return best;
}
