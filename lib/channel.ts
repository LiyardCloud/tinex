// Until release, v2 shares the production Firebase project with v1 (CLAUDE.md, Epic harness).
// Bulk actions that delete or rewrite data are off on the v2 channel (Vercel v2 preview sets
// NEXT_PUBLIC_APP_CHANNEL=v2); they stay on in v1 and locally (emulators).
export const APP_CHANNEL = process.env.NEXT_PUBLIC_APP_CHANNEL ?? "v1";

export const destructiveActionsDisabled = APP_CHANNEL === "v2";

export const DESTRUCTIVE_DISABLED_NOTE = "Turned off in the v2 preview: it shares data with the live app.";
