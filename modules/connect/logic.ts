/**
 * Where /auth sends the person after signing in: `?next=` when it is a path of this site, else Home. Anything that
 * could leave the site (`//host`, `/\host`, `https://…`) is ignored, so the parameter can't be used to redirect away.
 */
export function safeNextPath(raw: string | null | undefined): string {
  if (!raw || !raw.startsWith('/') || raw.startsWith('//') || raw.startsWith('/\\')) return '/';
  try {
    const u = new URL(raw, 'https://tinex.invalid');
    return u.origin === 'https://tinex.invalid' ? `${u.pathname}${u.search}` : '/';
  } catch {
    return '/';
  }
}

/** The consent screen of an OAuth request, and the sign-in that comes back to it. */
export const connectPath = (requestId: string) => `/connect?request=${encodeURIComponent(requestId)}`;
export const signInToConnectPath = (requestId: string) => `/auth?next=${encodeURIComponent(connectPath(requestId))}`;
