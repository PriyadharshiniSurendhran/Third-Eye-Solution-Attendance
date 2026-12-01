import { Readable } from 'node:stream';
import { readFileSync } from 'node:fs';
import { createApp } from '../../app.mjs';
import { openRemoteDatabase } from '../../lib/database.mjs';

let app;
function getApp() {
  if (!app) app = createApp({
    hosted: true,
    db: openRemoteDatabase({ url: process.env.TURSO_DATABASE_URL, authToken: process.env.TURSO_AUTH_TOKEN }),
    readMigration(number) {
      const path = number === 1 ? '../../migrations/001.sql' : '../../migrations/002.sql';
      return readFileSync(new URL(path, import.meta.url), 'utf8');
    },
  });
  return app;
}

export const config = { path: '/api/v1/:route*' };

export default async function api(request, context) {
  let handleRequest;
  try { ({ handleRequest } = getApp()); }
  catch (error) {
    console.error('Staff portal configuration is unavailable:', error.message);
    return Response.json({ error: 'The hosted staff portal is not configured.' }, { status: 503 });
  }
  const input = request.body ? Readable.fromWeb(request.body) : Readable.from([]);
  const url = new URL(request.url);
  input.url = url.pathname + url.search;
  input.method = request.method;
  input.headers = Object.fromEntries(request.headers);
  input.socket = { remoteAddress: context?.ip || 'unknown' };

  const headers = new Headers();
  let response;
  let status = 200;
  const output = {
    headersSent: false,
    writableEnded: false,
    setHeader: (key, value) => headers.set(key, value),
    writeHead(code, values) {
      status = code;
      for (const [key, value] of Object.entries(values)) headers.set(key, value);
      this.headersSent = true;
    },
    end(body) {
      response = new Response(body, { status, headers });
      this.headersSent = true;
      this.writableEnded = true;
    },
    destroy() {
      response = new Response('Unexpected server error.', { status: 500 });
    },
  };

  await handleRequest(input, output);
  return response;
}
