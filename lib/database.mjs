import { AsyncLocalStorage } from 'node:async_hooks';
import { createClient } from '@libsql/client/web';

export function openRemoteDatabase({ url, authToken }) {
  const endpoint = new URL(url);
  if (!['libsql:', 'https:'].includes(endpoint.protocol) || !authToken) {
    throw new Error('Set a secure TURSO_DATABASE_URL and TURSO_AUTH_TOKEN.');
  }
  const client = createClient({ url, authToken, tls: true });
  const scope = new AsyncLocalStorage();
  const connection = () => scope.getStore() || client;
  const execute = (sql, args) => connection().execute({ sql, args });

  return {
    remote: true,
    async get(sql, ...args) { return (await execute(sql, args)).rows[0]; },
    async all(sql, ...args) { return (await execute(sql, args)).rows; },
    async run(sql, ...args) {
      const result = await execute(sql, args);
      return { changes: result.rowsAffected, lastInsertRowid: Number(result.lastInsertRowid) };
    },
    exec: sql => connection().executeMultiple(sql),
    async transaction(work) {
      const tx = await client.transaction('write');
      try {
        const value = await scope.run(tx, work);
        await tx.commit();
        return value;
      } catch (error) {
        await tx.rollback();
        throw error;
      } finally {
        tx.close();
      }
    },
  };
}
