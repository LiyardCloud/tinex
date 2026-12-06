/** Server settings, read once from the environment (systemd EnvironmentFile on the VPS). */
export interface ServerConfig {
  host: string;
  port: number;
  projectId: string;
  /** Path to the service-account key on the server; unset when FIRESTORE_EMULATOR_HOST is set. */
  credentialsPath?: string;
  emulator: boolean;
  version: string;
  commit: string;
  /** Public address of the API (OAuth issuer, MCP resource, /openapi.json); unset: taken from the request. */
  publicUrl?: string;
  /** Web push keys (TNX-128); null when VAPID_PUBLIC_KEY / VAPID_PRIVATE_KEY are not set: /v1/push answers 503. */
  vapid: { publicKey: string; privateKey: string; subject: string } | null;
}

export function readConfig(env: Record<string, string | undefined> = process.env): ServerConfig {
  const emulator = Boolean(env.FIRESTORE_EMULATOR_HOST);
  const port = Number(env.PORT ?? 8790);
  if (!Number.isInteger(port) || port <= 0 || port > 65535) throw new Error(`PORT is not a valid port: ${env.PORT}`);
  const projectId = env.FIREBASE_PROJECT_ID ?? (emulator ? 'demo-tinex' : '');
  if (!projectId) throw new Error('FIREBASE_PROJECT_ID is not set');
  const credentialsPath = env.GOOGLE_APPLICATION_CREDENTIALS || undefined;
  if (!emulator && !credentialsPath) throw new Error('GOOGLE_APPLICATION_CREDENTIALS is not set (path to the service-account key)');
  return {
    host: env.HOST ?? '127.0.0.1',
    port,
    projectId,
    credentialsPath,
    emulator,
    version: env.TINEX_SERVER_VERSION ?? 'dev',
    commit: env.TINEX_SERVER_COMMIT ?? 'dev',
    publicUrl: env.TINEX_PUBLIC_URL || undefined,
    vapid:
      env.VAPID_PUBLIC_KEY && env.VAPID_PRIVATE_KEY
        ? { publicKey: env.VAPID_PUBLIC_KEY, privateKey: env.VAPID_PRIVATE_KEY, subject: env.VAPID_SUBJECT || 'https://tinex.liyard.cloud' }
        : null,
  };
}
