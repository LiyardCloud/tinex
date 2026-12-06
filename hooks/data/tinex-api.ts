'use client';

import { auth } from '@/lib/firebase';

/**
 * The Tinex server (TNX-113): API tokens and connected apps live there, in collections the browser never sees; the
 * app asks the server with the signed-in user's Firebase ID token. Production: api.tinex.liyard.cloud; with the
 * emulators the local server (`npm run server:dev`, port 8790). NEXT_PUBLIC_TINEX_API_URL overrides both.
 */
export const API_URL =
  process.env.NEXT_PUBLIC_TINEX_API_URL ||
  (process.env.NEXT_PUBLIC_USE_FIREBASE_EMULATORS === 'true' ? 'http://127.0.0.1:8790' : 'https://api.tinex.liyard.cloud');

export class ApiError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

/** A call to the Tinex server as the signed-in user; the server's `message` becomes the error text. */
export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const user = auth.currentUser;
  if (!user) throw new ApiError(401, 'Not signed in');
  const res = await fetch(`${API_URL}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${await user.getIdToken()}`, 'Content-Type': 'application/json', ...init.headers },
  });
  if (res.status === 204) return undefined as T;
  const body = await res.json().catch(() => ({}));
  if (!res.ok) throw new ApiError(res.status, typeof body.message === 'string' ? body.message : `Request failed (${res.status})`);
  return body as T;
}
