import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { CallToolResult } from '@modelcontextprotocol/sdk/types.js';
import { APP_VERSION } from '@/shared/config/version';
import type { Caller } from '../auth';
import type { Confirmations } from './confirm';
import { DELETES, TOOLS, type ApiCall } from './tools';

/** Runs a /v1 call as the caller, inside this process (same routes, checks and rules as the public API). */
export type CallApi = (caller: Caller, call: ApiCall) => Promise<{ status: number; body: unknown }>;

const INSTRUCTIONS = `Tinex is the person's personal finance app: accounts, income and expenses, transfers between accounts, budgets, scheduled payments and wishlists.
- For «how much did I spend / earn» use get_analytics (the Analytics screen numbers) and give the amount in its currency.
- Look ids up with the list_ tools before adding or changing anything; never invent ids.
- Deleting is two steps: the first call returns what would be deleted and a code; ask the person, and only after a clear yes call again with confirm.`;

const text = (value: unknown, isError = false): CallToolResult => ({
  content: [{ type: 'text', text: typeof value === 'string' ? value : JSON.stringify(value, null, 2) }],
  ...(isError ? { isError: true } : {}),
});

/** An API answer as a tool result: errors keep their code and message so the model can fix the call. */
function answer(res: { status: number; body: unknown }, done?: string): CallToolResult {
  if (res.status >= 400) return text({ status: res.status, ...(res.body as object) }, true);
  if (res.status === 204) return text(done ?? 'Done.');
  return text(res.body);
}

/**
 * One MCP server per request (stateless Streamable HTTP): the caller's tools. A read-only connection gets only the
 * reading tools; /v1 refuses writes for it anyway.
 */
export function buildMcpServer(caller: Caller, callApi: CallApi, confirmations: Confirmations): McpServer {
  const server = new McpServer({ name: 'tinex', title: 'Tinex', version: APP_VERSION }, { instructions: INSTRUCTIONS });
  const canWrite = caller.scope === 'write';

  for (const t of TOOLS) {
    if (t.write && !canWrite) continue;
    server.registerTool(
      t.name,
      {
        title: t.title,
        description: t.description,
        inputSchema: t.input,
        annotations: t.write ? { readOnlyHint: false, destructiveHint: false, openWorldHint: false } : { readOnlyHint: true, openWorldHint: false },
      },
      async (args: Record<string, unknown>) => answer(await callApi(caller, t.call(args ?? {}))),
    );
  }

  if (!canWrite) return server;

  for (const d of DELETES) {
    server.registerTool(
      d.name,
      {
        title: d.title,
        description: d.description,
        inputSchema: d.input,
        annotations: { readOnlyHint: false, destructiveHint: true, idempotentHint: true, openWorldHint: false },
      },
      async (args: Record<string, unknown>) => {
        const a = args ?? {};
        const key = d.key(a);
        // Read first: the thing must exist and be the person's, and the description shows what goes.
        const current = await callApi(caller, d.read(a));
        if (current.status >= 400) return answer(current);
        const code = typeof a.confirm === 'string' ? a.confirm : '';
        if (!code) {
          return text({
            confirmationRequired: true,
            willDelete: { kind: d.kind, ...(current.body as object) },
            confirm: confirmations.issue(caller.uid, d.kind, key),
            message: `Nothing is deleted yet. Show the person this ${d.kind} and ask whether to delete it. Only if they agree, call ${d.name} again with the same ids and confirm set to this code (valid 10 minutes).`,
          });
        }
        if (!confirmations.check(caller.uid, d.kind, key, code)) {
          return text({ error: 'confirmation_invalid', message: `The confirmation code is wrong, expired or for another ${d.kind}. Nothing was deleted. Call ${d.name} without confirm to get a new one.` }, true);
        }
        return answer(await callApi(caller, d.remove(a)), `Deleted the ${d.kind}.`);
      },
    );
  }
  return server;
}
