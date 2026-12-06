import { closeDb, makeApp } from './v1-helpers';

/** Criterion 3 (the server side): /openapi.json describes every /v1 route, /docs serves the page. */
const app = makeApp({ publicUrl: 'https://api.example' });
afterAll(closeDb);

const METHODS = ['GET', 'POST', 'PATCH', 'DELETE'];
/** Managed only by the app's Settings with a Firebase sign-in, not by API tokens: left out of the public docs. */
const INTERNAL = /^\/v1\/(tokens|connect|connected-apps|push)\b/;

describe('OpenAPI', () => {
  it('every /v1 route is in /openapi.json and every described route exists', async () => {
    const res = await app.request('/openapi.json');
    expect(res.status).toBe(200);
    const spec = (await res.json()) as { openapi: string; servers: { url: string }[]; paths: Record<string, Record<string, unknown>> };
    expect(spec.openapi).toBe('3.1.0');
    expect(spec.servers[0].url).toBe('https://api.example');

    const routes = new Set(
      app.routes
        .filter((r) => METHODS.includes(r.method) && r.path.startsWith('/v1/') && !INTERNAL.test(r.path))
        .map((r) => `${r.method} ${r.path.replace(/\/$/, '').replace(/:(\w+)/g, '{$1}')}`),
    );
    const described = new Set(Object.entries(spec.paths).flatMap(([path, ops]) => Object.keys(ops).map((m) => `${m.toUpperCase()} ${path}`)));
    expect([...routes].filter((r) => !described.has(r))).toEqual([]);
    expect([...described].filter((r) => !routes.has(r))).toEqual([]);
    expect(routes.size).toBeGreaterThanOrEqual(40);
  });

  it('every $ref points to a schema', async () => {
    const text = await (await app.request('/openapi.json')).text();
    const spec = JSON.parse(text) as { components: { schemas: Record<string, unknown> } };
    const refs = [...text.matchAll(/"\$ref":"#\/components\/schemas\/(\w+)"/g)].map((m) => m[1]);
    expect(refs.length).toBeGreaterThan(50);
    expect(refs.filter((r) => !spec.components.schemas[r])).toEqual([]);
  });

  it('/docs is the Swagger UI page over /openapi.json, without a token', async () => {
    const res = await app.request('/docs');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toMatch(/text\/html/);
    const html = await res.text();
    expect(html).toContain("url: '/openapi.json'");
    expect(html).toMatch(/swagger-ui-dist@\d+\.\d+\.\d+\/swagger-ui-bundle\.js/);
    // The page takes a token: the CDN files must match their hashes.
    expect(html.match(/integrity="sha384-[A-Za-z0-9+/=]{64}"/g)).toHaveLength(2);
  });

  it('the server url keeps the scheme the client used behind the proxy', async () => {
    const spec = await (await makeApp().request('http://api.example.test/openapi.json', { headers: { 'X-Forwarded-Proto': 'https' } })).json();
    expect(spec.servers).toEqual([{ url: 'https://api.example.test' }]);
  });
});
