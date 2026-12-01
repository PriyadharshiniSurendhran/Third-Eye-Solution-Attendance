import assert from 'node:assert/strict';
import { test } from 'node:test';
import { ApiError, createApi } from './api.js';

test('native calls target the configured API and send bearer sessions without cookies', async () => {
  const api = createApi('https://staff.example.com', async (url, options) => {
    assert.equal(url, 'https://staff.example.com/api/v1/requests');
    assert.equal(options.method, 'POST');
    assert.equal(options.headers.Authorization, 'Bearer test-token');
    assert.equal(options.credentials, 'omit');
    assert.equal(options.redirect, 'error');
    assert.deepEqual(JSON.parse(options.body), { reason: 'Test' });
    return new Response('{"ok":true}');
  });
  assert.deepEqual(await api('/requests', { token: 'test-token', body: { reason: 'Test' } }), { ok: true });
});

test('server errors preserve status and insecure origins are rejected before sending credentials', async () => {
  const api = createApi('https://staff.example.com', async () =>
    new Response('{"error":"Sign in to continue."}', { status: 401 }));
  await assert.rejects(api('/me'), error => error instanceof ApiError && error.status === 401);
  const insecure = createApi('http://staff.example.com', async () => assert.fail('Unexpected network request'));
  await assert.rejects(insecure('/login', { body: { password: 'test' } }), /HTTPS/);
});
