import { Hono } from 'hono';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import type { AuthEnv } from '../auth';
import { log } from '../log';
import type { RateLimiter } from '../rate-limit';
import type { Confirmations } from './confirm';
import { buildMcpServer, type CallApi } from './server';

/**
 * /mcp — the Tinex MCP server over Streamable HTTP, stateless: every POST carries one JSON-RPC message or batch and
 * gets a JSON answer; no sessions, no server-sent stream (GET → 405, as the transport allows). The caller is
 * already known (requireOAuth: an OAuth connection or an API token).
 */
export function mcpRoutes(deps: { callApi: CallApi; confirmations: Confirmations; limiter: RateLimiter }): Hono<AuthEnv> {
  const r = new Hono<AuthEnv>();

  r.post('/', async (c) => {
    const caller = c.var.caller;
    const rate = deps.limiter.hit(caller.grantId ?? caller.tokenId ?? `uid:${caller.uid}`);
    if (!rate.ok) {
      return c.json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Too many requests, try again shortly' } }, 429, { 'Retry-After': String(rate.resetIn) });
    }
    const server = buildMcpServer(caller, deps.callApi, deps.confirmations);
    const transport = new WebStandardStreamableHTTPServerTransport({ sessionIdGenerator: undefined, enableJsonResponse: true });
    try {
      await server.connect(transport);
      return await transport.handleRequest(c.req.raw);
    } catch (err) {
      log('error', 'mcp request failed', { error: (err as Error).message });
      return c.json({ jsonrpc: '2.0', id: null, error: { code: -32603, message: 'Internal error' } }, 500);
    } finally {
      void server.close().catch(() => undefined);
    }
  });

  r.on(['GET', 'DELETE'], '/', (c) =>
    c.json({ jsonrpc: '2.0', id: null, error: { code: -32000, message: 'Method not allowed: this server is stateless, send POST' } }, 405, { Allow: 'POST' }),
  );

  return r;
}
