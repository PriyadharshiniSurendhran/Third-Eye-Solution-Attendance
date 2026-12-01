export class ApiError extends Error {
  constructor(message, status) {
    super(message);
    this.status = status;
  }
}
export function createApi(address, transport = fetch) {
  return async function request(path, { token, body } = {}) {
    if (!address) throw new Error('Set EXPO_PUBLIC_API_URL and restart Expo.');
    const origin = new URL(address);
    const localEmulator = origin.hostname === '127.0.0.1' || origin.hostname === '10.0.2.2';
    if (origin.username || origin.password || origin.pathname !== '/' || origin.search || origin.hash ||
        (origin.protocol !== 'https:' && !(localEmulator && origin.protocol === 'http:' && __DEV__))) {
      throw new Error('Use the HTTPS address of the Staff Management server.');
    }
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30000);
    let response;
    try {
      response = await transport(origin.origin + '/api/v1' + path, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          Accept: 'application/json',
          ...(body === undefined ? {} : { 'Content-Type': 'application/json' }),
          ...(token ? { Authorization: 'Bearer ' + token } : {}),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: 'omit',
        redirect: 'error',
        signal: controller.signal,
      });
    } catch {
      throw new Error('Could not reach Staff Management. Check the server address and your connection.');
    } finally {
      clearTimeout(timeout);
    }
    const data = await response.json().catch(() => null);
    if (!response.ok) throw new ApiError(data?.error || 'The server could not complete the request.', response.status);
    if (!data) throw new Error('The server returned an unexpected response.');
    return data;
  };
}
