import axios from 'axios';
import { beginRequest, endRequest } from './requestActivity';

const INVALIDATION_KEY = 'cswdo:data-invalidated';
const liveRead = /\/(notifications|record-context|media-session)(\/|\?|$)/;
const clone = (data) => {
  if (data === undefined) return data;
  if (typeof structuredClone === 'function') return structuredClone(data);
  return JSON.parse(JSON.stringify(data));
};
const expiredToken = (authorization = '') => {
  try {
    const payload = authorization.replace(/^Bearer /i, '').split('.')[1];
    const encoded = payload.replace(/-/g, '+').replace(/_/g, '/');
    const { exp } = JSON.parse(atob(encoded));
    return typeof exp === 'number' && exp * 1000 <= Date.now();
  } catch { return false; }
};

// Intercept the transport, rather than replacing Axios's bound request aliases.
// This covers get(), request(), and callable-instance requests equally.
export function installDataCache(client, getIdentity, {
  ttlMs = 5 * 60 * 1000, maxEntries = 200, maxBytes = 20 * 1024 * 1024,
} = {}) {
  const entries = new Map();
  const pending = new Map();
  let bytes = 0;
  let version = 0;
  let writes = 0;
  let identity = getIdentity();
  const remove = (key) => {
    bytes -= entries.get(key)?.bytes || 0;
    entries.delete(key);
  };
  const invalidate = ({ broadcast = true } = {}) => {
    version += 1;
    entries.clear();
    pending.clear();
    bytes = 0;
    if (broadcast) {
      try { localStorage.setItem(INVALIDATION_KEY, `${Date.now()}:${Math.random()}`); } catch { /* Memory cache works without storage. */ }
    }
  };
  const storage = (event) => {
    if (event.key === INVALIDATION_KEY || ['access', 'role', 'selected_barangay_id'].includes(event.key) || event.key === null) invalidate({ broadcast: false });
  };
  const accountChanged = () => invalidate();
  window.addEventListener('storage', storage);
  window.addEventListener('cswdo-account-change', accountChanged);
  window.addEventListener('pagehide', accountChanged);

  const interceptor = client.interceptors.request.use((config) => {
    // A 401 retry carries the previous wrapper. Unwrap it before wrapping again.
    const originalAdapter = config.adapter?.cacheTransport || config.adapter || client.defaults.adapter;
    const transport = axios.getAdapter(originalAdapter);
    const cachedAdapter = async (request) => {
      const currentIdentity = getIdentity();
      if (identity !== currentIdentity) {
        identity = currentIdentity;
        invalidate({ broadcast: false });
      }
      const method = String(request.method || 'get').toLowerCase();
      const mutation = !['get', 'head', 'options'].includes(method);
      const headers = request.headers?.toJSON?.() || request.headers || {};
      const authorization = request.headers?.get?.('Authorization') || headers.Authorization || '';
      const uri = new URL(client.getUri(request), window.location.origin);
      uri.searchParams.sort();
      const key = JSON.stringify([identity, uri.href, Object.entries(headers).sort(), request.responseType || '', Boolean(request.withCredentials)]);
      const readable = method === 'get' && !expiredToken(authorization) && !request.data &&
        ['', 'json', undefined].includes(request.responseType) &&
        !request.transformResponse?.some((transform) => !client.defaults.transformResponse?.includes(transform));
      const eligible = readable && request.cache !== false && !liveRead.test(uri.pathname) &&
        !/\b(no-store|no-cache)\b/i.test(request.headers?.get?.('Cache-Control') || '');
      const lifetime = Math.max(0, request.cacheTtlMs ?? ttlMs);
      const canReuse = eligible && lifetime > 0 && writes === 0;
      const cached = entries.get(key);
      if (cached && (cached.expiresAt <= Date.now() || !canReuse)) remove(key);
      if (canReuse && request.cache !== 'reload' && entries.has(key)) {
        const entry = entries.get(key);
        entries.delete(key);
        entries.set(key, entry); // Least-recently-used eviction.
        return { ...entry.response, data: clone(entry.response.data), headers: { ...entry.response.headers }, config: request, fromCache: true };
      }
      const share = readable && writes === 0 && !request.signal && !request.cancelToken;
      if (request.cache === 'reload') remove(key);
      const pendingKey = `${version}:${key}:${request.timeout || 0}:${request.cache === 'reload' ? 'reload' : canReuse ? 'normal' : 'fresh'}`;
      let promise = share ? pending.get(pendingKey) : null;
      if (!promise) {
        if (mutation) { writes += 1; invalidate(); }
        const readVersion = version;
        const requestIdentity = identity;
        const activity = request.silent ? null : beginRequest();
        const transportRequest = { ...request, headers: new axios.AxiosHeaders(request.headers) };
        // Revalidate the browser HTTP cache on network reads without changing
        // the memory cache key or the caller's request configuration.
        if (method === 'get' && !transportRequest.headers.has('Cache-Control')) transportRequest.headers.set('Cache-Control', 'no-cache');
        promise = Promise.resolve().then(() => transport(transportRequest)).then((response) => {
          const responseHeaders = response.headers?.toJSON?.() || response.headers || {};
          const contentType = responseHeaders['content-type'] || '';
          const control = responseHeaders['cache-control'] || '';
          const serverAge = control.match(/(?:^|,)\s*max-age=(\d+)/i);
          const effectiveLifetime = Math.min(lifetime, serverAge ? Number(serverAge[1]) * 1000 : lifetime);
          const json = contentType.includes('json') || Array.isArray(response.data) ||
            (response.data !== null && typeof response.data === 'object' && Object.getPrototypeOf(response.data) === Object.prototype);
          if (eligible && effectiveLifetime > 0 && writes === 0 && readVersion === version && requestIdentity === getIdentity() &&
              response.status >= 200 && response.status < 300 && json &&
              !/\b(no-store|no-cache)\b/i.test(control) && !responseHeaders['content-disposition']) {
            const data = clone(response.data);
            const size = JSON.stringify(data)?.length * 2 || 0;
            if (size <= maxBytes) {
              remove(key);
              entries.set(key, { response: { data, status: response.status, statusText: response.statusText, headers: responseHeaders }, expiresAt: Date.now() + effectiveLifetime, bytes: size });
              bytes += size;
              while (entries.size > maxEntries || bytes > maxBytes) remove(entries.keys().next().value);
            }
          }
          return response;
        }).finally(() => {
          if (activity != null) endRequest(activity);
          if (pending.get(pendingKey) === promise) pending.delete(pendingKey);
          // Invalidate on both sides of a write so reads made while it was running
          // cannot leave pre-update results in the cache, even if the request fails.
          if (mutation) { writes -= 1; invalidate(); }
        });
        if (share) pending.set(pendingKey, promise);
      }
      try {
        const response = await promise;
        return readable ? { ...response, config: request, data: clone(response.data), headers: { ...response.headers } } : response;
      } catch (error) {
        // Each caller needs its own retry config, even when the failed transport
        // was shared. Otherwise one caller's JWT retry flag affects another.
        if (!share || axios.isCancel(error)) throw error;
        throw axios.AxiosError.from(error, error.code, request, error.request,
          error.response ? { ...error.response, config: request } : undefined);
      }
    };
    cachedAdapter.cacheTransport = originalAdapter;
    config.adapter = cachedAdapter;
    return config;
  });
  return {
    invalidate,
    dispose() {
      invalidate({ broadcast: false });
      client.interceptors.request.eject(interceptor);
      window.removeEventListener('storage', storage);
      window.removeEventListener('cswdo-account-change', accountChanged);
      window.removeEventListener('pagehide', accountChanged);
    },
  };
}

// Shared by explicit refresh buttons without coupling pages to cache internals.
const invalidators = new Set();
export const registerDataCache = (cache) => { invalidators.add(cache.invalidate); };
export const invalidateDataCache = () => invalidators.forEach((invalidate) => invalidate());
export const refreshData = (load) => (...args) => { invalidateDataCache(); return load(...args); };
