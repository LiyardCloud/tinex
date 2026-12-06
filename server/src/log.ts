/** One JSON line per event on stdout (journald on the VPS). Never pass tokens, keys or request bodies. */
type Level = 'info' | 'warn' | 'error';

export type LogFields = Record<string, string | number | boolean | null | undefined>;

export function log(level: Level, msg: string, fields: LogFields = {}): void {
  if (process.env.TINEX_LOG === 'silent') return;
  const line = JSON.stringify({ t: new Date().toISOString(), level, msg, ...fields });
  if (level === 'error') process.stderr.write(line + '\n');
  else process.stdout.write(line + '\n');
}
