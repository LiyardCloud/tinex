# Nightly backup (TNX-117)

The VPS backs up Firestore every night. The Spark plan has no managed export, so the job reads every collection of
`FIREBASE_COLLECTIONS` with firebase-admin (`server/src/backup/`, built into `backup.cjs`).

## What is where

```
/var/backups/tinex/                      700, tinex-server
  daily/2026-12-07/                      one folder per night, 14 kept
    users/<uid>.json.gz                  one person's data: the file Settings → Restore from backup reads
    all.json.gz                          every collection as stored (document ids, dates as ISO strings)
    manifest.json                        when, how many people, documents per collection
  weekly/2026-W50/                       the first backup of each ISO week, 8 kept (hard links to the daily files)
```

Files are 600. A folder appears only when complete (written to `daily/.tmp-…`, then renamed).

- **Schedule**: `tinex-backup.timer` at 01:30 UTC, again at 08:20 UTC. The second run writes only if the night's
  folder is missing, e.g. when the night run hit the Firestore read quota (`RESOURCE_EXHAUSTED`; it resets at
  midnight Pacific) or the server was off.
- **Cost**: one Firestore read per document, every night. `manifest.json` / the log line give the count; the free
  tier allows 50 000 reads a day.
- **Space**: before writing, the job checks for twice the last backup's size, at least 200 MB.

**Install**: the units come with `scripts/deploy-server.sh --setup` (safe to run again on the running VPS), not with a
plain deploy; a deploy ships the new `backup.cjs`. A log line `warn … large share of the daily Firestore read quota`
means the database passed 20 000 documents: time to back up less often or move to the Blaze plan's managed export.

## Is it working?

```bash
scripts/deploy-server.sh --status      # timer, last result, next run, newest folder
ssh root@ssh.liyard.cloud journalctl -u tinex-backup -n 20 --no-pager -o cat
scripts/deploy-server.sh --backup      # run it now (skips if today's folder exists)
```

A good night logs `{"level":"info","msg":"backup written","users":…,"documents":…,"bytes":…}`; a failure logs
`"msg":"backup failed"` with the error, and `systemctl status tinex-backup` shows `failed`. To write today's
backup again, remove its folder first: `ssh root@ssh.liyard.cloud 'rm -rf /var/backups/tinex/daily/<today> && systemctl start tinex-backup'`.

## Restore one person (the usual case)

1. Find the uid: Firebase console → Authentication, or `manifest.json` / the file names.
2. Copy the file to your computer and unpack it:
   ```bash
   scp root@ssh.liyard.cloud:/var/backups/tinex/daily/2026-12-07/users/<uid>.json.gz .
   gunzip <uid>.json.gz && mv <uid>.json tinex-backup-2026-12-07.json
   ```
3. The person signs in to Tinex → Settings → Data → **Restore from backup** → picks the file → confirms.

Restore **replaces** all of that person's data (accounts, transactions, categories, tags, budgets, wishlists,
scheduled payments, settings) with the file's, under new document ids, exactly as restoring a file from
«Export backup» does. Not in the file, as in the app's own backups: the import history (`importBatches`,
`importedTransactions`, so a statement imported again shows its rows as new), API tokens and connected apps
(make a new token, connect Claude again).

## Everything is lost

`all.json.gz` holds every collection with its document ids. Restore people one by one as above (each signs in, or
you sign in as them on the emulator to check the file first). The server-only collections (`apiTokens`, `oauth*`)
need no restore: tokens are made again in Settings. There is no script that writes `all.json.gz` back to
production: writing a whole database without the app's rules is the kind of step to do by hand, after checking the
file on the emulator.

## Check a file before restoring

```bash
gunzip -c users/<uid>.json.gz | python3 -c "import json,sys; d=json.load(sys.stdin)['data']; print({k: len(v) if isinstance(v, list) else bool(v) for k, v in d.items()})"
```
