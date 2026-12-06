import type { Context } from 'hono';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { z, type ZodTypeAny } from 'zod';

/**
 * Errors of the public API: every failure answers `{ error, message, details? }` with its status. `error` is a
 * stable code for scripts; `message` is for people. Handlers throw ApiError; app.onError turns it into the answer.
 */
export class ApiError extends Error {
  constructor(
    readonly status: ContentfulStatusCode,
    readonly code: string,
    message: string,
    readonly details?: unknown,
  ) {
    super(message);
  }
}

export const notFound = (what: string) => new ApiError(404, 'not_found', `No such ${what}`);
export const conflict = (code: string, message: string, details?: unknown) => new ApiError(409, code, message, details);
export const badRequest = (message: string, details?: unknown) => new ApiError(400, 'bad_request', message, details);

export function errorBody(err: ApiError) {
  return { error: err.code, message: err.message, ...(err.details !== undefined ? { details: err.details } : {}) };
}

/** Reads the JSON body and checks it against `schema`; 400 with the field problems otherwise. */
export async function parseBody<S extends ZodTypeAny>(c: Context, schema: S): Promise<z.output<S>> {
  const raw = await c.req.json().catch(() => undefined);
  if (raw === undefined) throw badRequest('Send a JSON body');
  return check(schema, raw);
}

/** Checks query parameters against `schema` (all values are strings). */
export function parseQuery<S extends ZodTypeAny>(c: Context, schema: S): z.output<S> {
  return check(schema, c.req.query());
}

function check<S extends ZodTypeAny>(schema: S, value: unknown): z.output<S> {
  const r = schema.safeParse(value);
  if (r.success) return r.data;
  const details = r.error.issues.map((i) => ({ field: i.path.join('.') || '(body)', message: i.message }));
  throw badRequest(details.map((d) => `${d.field}: ${d.message}`).join('; '), details);
}

/** A Date as the API writes it: ISO 8601 in UTC. */
export const iso = (d: Date | null | undefined): string | null => (d ? d.toISOString() : null);
