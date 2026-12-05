// Until release, v2 shares the production Firebase project with v1 (CLAUDE.md, Epic harness).
// Bulk actions that delete or rewrite data (Settings: Delete all transactions, Delete all data, Restore from backup)
// are off on the v2 preview (Vercel sets NEXT_PUBLIC_APP_CHANNEL=v2); they stay on in v1 and locally (emulators).

/**
 * True on the v2 preview deploy. The env var is read with its literal name so Next inlines it at build time;
 * `channel` is only passed by tests.
 */
export function isV2Preview(channel: string | undefined = process.env.NEXT_PUBLIC_APP_CHANNEL): boolean {
  return channel?.trim().toLowerCase() === "v2";
}

export const V2_PREVIEW_NOTE = "Disabled on v2 preview: shares production data";
