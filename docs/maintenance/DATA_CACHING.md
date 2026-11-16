# Frontend data caching

The shared Axios client in `frontend/src/api.js` installs the in-memory response
cache in `frontend/src/dataCache.js`. All existing `api.get`, `api.request`, and
callable `api(...)` reads use it, including requests with query parameters or
authorization headers. No Django schema, permissions, or calculations change.

## Policy

- Successful JSON reads are reused for up to five minutes, or less when the
  server specifies a shorter `max-age`. The next visit after expiry fetches again.
- The cache is limited to 200 responses and approximately 20 MiB of serialized
  response data. Least recently used entries are evicted first.
- Identical simultaneous reads share one network request. Callers receive
  independent data copies. Cancellable reads retain their own network requests.
- A POST, PUT, PATCH, or DELETE clears cached reads before and after the request,
  including failed writes whose server-side outcome may be uncertain. A generation
  check prevents older in-flight reads from repopulating the invalidated cache.
- Cache keys separate the access token, role, selected barangay, full URL, query
  parameters, request headers, response type, and credential mode. Account changes
  clear the cache; expired tokens must go through the normal authentication flow.
- Mutations and manual invalidation notify other same-origin tabs through a
  storage event. Only an invalidation marker is stored, never response data.
- Responses stay in JavaScript memory and disappear on reload, sign-out, or page
  exit. Browser reload always fetches fresh data.
- Notifications, record-access checks, grant-to-operate checks, file downloads,
  and responses marked `no-store` or `no-cache` are not cached. Existing live
  notification polling is preserved. Django continues to authorize every network
  request and every write.

## Refresh and opt-out

Existing Refresh buttons wrap their loaders with `refreshData(loader)` from
`dataCache.js`. This invalidates cached reads before running the original loader,
so refreshing also updates dependent summaries on the next visit.
Network GET requests also revalidate the browser HTTP cache.

```js
// Force a fresh read and replace its cached value.
await api.get('/dashboard/', { cache: 'reload' });
// Never read or store a cached response, for authorization-sensitive checks.
await api.get('/children/record-context/', { cache: false });
// Override a read's maximum age in milliseconds if needed.
await api.get('/dashboard/', { cacheTtlMs: 30000 });
```

Changes from another device or user become visible on manual refresh or the
next fetch after expiry. This is a temporary cache, not a real-time synchronization
service. Mutations in this browser invalidate immediately. Mounted forms are not
remounted on invalidation, preserving unsaved edits and existing save workflows.

## Verification

`dataCache.test.js` and `api.test.js` cover revisit reuse, concurrent reads, expiry,
eviction, account isolation, writes, late responses, refresh, server cache rules,
downloads, expired tokens, errors, and JWT renewal. The existing frontend page
and workflow tests verify that the shared cache does not alter their API contracts.
