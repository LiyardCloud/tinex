import { test } from 'node:test';
import assert from 'node:assert/strict';
import { isExpectedNotFound, warmUpPaths } from './visual.mjs';

const ERR = 'Failed to load resource: the server responded with a status of 404 (Not Found)';
const ROUTE = 'http://localhost:3200/nonexistent';

test('404 of the route document itself is expected on a not-found page', () => {
  assert.equal(isExpectedNotFound(ERR, ROUTE, ROUTE, 404), true);
  assert.equal(isExpectedNotFound(ERR, ROUTE, ROUTE, null), true);
});

test('404 of another resource, or before the route is loaded, still fails', () => {
  assert.equal(isExpectedNotFound(ERR, 'http://localhost:3200/missing.png', ROUTE, 404), false);
  assert.equal(isExpectedNotFound(ERR, ROUTE, null, null), false);
  assert.equal(isExpectedNotFound(ERR, ROUTE, ROUTE, 200), false);
  assert.equal(isExpectedNotFound('TypeError: x is undefined', ROUTE, ROUTE, 404), false);
});

test('warm-up compiles the login page, extra paths and each route once', () => {
  const app = { login: { path: '/auth' }, warmup: ['/dashboard'] };
  const routes = [{ v2: '/dashboard', prototype: '/' }, { v2: '/design', prototype: '/design' }];
  assert.deepEqual(warmUpPaths('v2', app, routes), ['/auth', '/dashboard', '/design']);
  assert.deepEqual(warmUpPaths('prototype', {}, routes), ['/', '/design']);
});
