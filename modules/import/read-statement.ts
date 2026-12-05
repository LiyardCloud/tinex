/**
 * Reads a statement file (IM1 step 1): finds the bank from the content and parses it. Monobank CSV is parsed in
 * the browser; a PDF goes to /api/detect-bank and, when it is a PrivatBank statement, to /api/parse-pdf.
 * Only Monobank CSV and PrivatBank PDF are accepted (Trustee PDF and HomeBank QIF are out of v2).
 */
import { parseMonobankCSV } from '@/shared/services/monobankParser';
import { type ImportBank, type ParsedRow, sniffStatement } from './logic';

export type ReadError = 'format' | 'empty' | 'failed';

export type ReadResult = { ok: true; bank: ImportBank; rows: ParsedRow[]; currency: string } | { ok: false; reason: ReadError };

async function postFile(url: string, file: File, extra: Record<string, string> = {}): Promise<Record<string, unknown>> {
  const body = new FormData();
  body.append('file', file);
  for (const [k, v] of Object.entries(extra)) body.append(k, v);
  const res = await fetch(url, { method: 'POST', body });
  return (await res.json()) as Record<string, unknown>;
}

export async function readStatement(file: File): Promise<ReadResult> {
  if (file.size === 0) return { ok: false, reason: 'empty' };
  try {
    const kind = sniffStatement(await file.slice(0, 4096).text());
    if (!kind) return { ok: false, reason: 'format' };

    let bank: ImportBank;
    let rows: ParsedRow[];
    if (kind === 'monobank-csv') {
      bank = 'monobank';
      rows = (await parseMonobankCSV(file)).transactions;
    } else {
      const detected = await postFile('/api/detect-bank', file);
      // The route answers 'trustee' for any PDF it can't place: only a PrivatBank statement is read here.
      if (detected.success !== true || detected.bank !== 'privat') return { ok: false, reason: 'format' };
      bank = 'privat';
      const parsed = await postFile('/api/parse-pdf', file, { bankType: 'privat' });
      if (parsed.success !== true) return { ok: false, reason: 'failed' };
      const data = parsed.data as { transactions?: (Omit<ParsedRow, 'date'> & { date: string })[] } | undefined;
      rows = (data?.transactions ?? []).map((t) => ({ ...t, date: new Date(t.date) }));
    }

    rows = rows.filter((r) => !Number.isNaN(r.date.getTime()) && r.amount > 0);
    if (!rows.length) return { ok: false, reason: 'empty' };
    return { ok: true, bank, rows, currency: rows[0].currency || 'UAH' };
  } catch (error) {
    console.error('Failed to read statement:', error);
    return { ok: false, reason: 'failed' };
  }
}

/**
 * A file shared to the app (PWA share target): public/sw.js keeps it in the «shared-files-cache» and opens
 * /import?shared_file=<key>. Returns the file and drops it from the cache; null when it is gone.
 */
export async function takeSharedFile(key: string): Promise<File | null> {
  if (typeof caches === 'undefined') return null;
  const cache = await caches.open('shared-files-cache');
  const res = await cache.match(key);
  if (!res) return null;
  const blob = await res.blob();
  const name = decodeURIComponent(key.split('/').pop()?.split('_').slice(1).join('_') || 'shared-file');
  await cache.delete(key);
  return new File([blob], name, { type: blob.type });
}
