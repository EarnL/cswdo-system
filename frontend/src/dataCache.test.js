import axios from 'axios';
import { installDataCache } from './dataCache';
import { getPendingRequests } from './requestActivity';

jest.mock('axios', () => jest.requireActual('../node_modules/axios/dist/browser/axios.cjs'));
let client, cache, transport, owner;
const tick = () => new Promise((resolve) => setTimeout(resolve, 0));
const response = (config, data = { records: [1, 2] }, headers = {}) => ({ config, data, status: 200, headers: { 'content-type': 'application/json', ...headers } });
beforeEach(() => {
  owner = 'user-a';
  transport = jest.fn(async (config) => response(config));
  client = axios.create({ baseURL: '/api', adapter: transport });
  cache = installDataCache(client, () => owner, { ttlMs: 1000, maxEntries: 2 });
});
afterEach(() => { cache.dispose(); jest.restoreAllMocks(); expect(getPendingRequests()).toBe(0); });

test('reuses data through all Axios entry points without sharing mutable objects', async () => {
  const first = await client.get('/children/', { params: { page: 1, cdc: 2 } });
  first.data.records.push(99);
  const second = await client.request({ url: '/children/?cdc=2&page=1', method: 'get' });
  expect(second.fromCache).toBe(true);
  expect(second.data.records).toEqual([1, 2]);
  const third = await client('/children/?page=1&cdc=2');
  expect(third.fromCache).toBe(true);
  expect(transport).toHaveBeenCalledTimes(1);
});

test('expires entries and evicts least recently used records', async () => {
  let now = Date.now();
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  await client.get('/one/'); await client.get('/two/'); await client.get('/one/');
  await client.get('/three/'); await client.get('/two/');
  expect(transport).toHaveBeenCalledTimes(4);
  now += 1001;
  await client.get('/two/');
  expect(transport).toHaveBeenCalledTimes(5);
});

test('refreshes explicitly and does not cache failed requests', async () => {
  await client.get('/records/');
  await client.get('/records/', { cache: 'reload' });
  expect(transport.mock.calls[1][0].headers.get('Cache-Control')).toBe('no-cache');
  await client.get('/records/');
  expect(transport).toHaveBeenCalledTimes(2);
  transport.mockRejectedValueOnce(new Error('Offline'));
  await expect(client.get('/failed/')).rejects.toThrow('Offline');
  await client.get('/failed/');
  expect(transport).toHaveBeenCalledTimes(4);
});

test('isolates accounts, authorization headers and filters', async () => {
  await client.get('/records/', { headers: { Authorization: 'Bearer a' } });
  await client.get('/records/', { headers: { Authorization: 'Bearer b' } });
  owner = 'user-b';
  await client.get('/records/', { headers: { Authorization: 'Bearer b' } });
  await client.get('/records/?year=2026');
  expect(transport).toHaveBeenCalledTimes(4);
});

test('invalidates all related data after writes and on another tab changing data', async () => {
  await client.get('/children/'); await client.get('/dashboard/');
  await client.patch('/children/1/', { name: 'Updated' });
  await client.get('/children/'); await client.get('/dashboard/');
  expect(transport).toHaveBeenCalledTimes(5);
  window.dispatchEvent(new StorageEvent('storage', { key: 'cswdo:data-invalidated', newValue: 'changed' }));
  await client.get('/dashboard/');
  expect(transport).toHaveBeenCalledTimes(6);
});

test('late pre-write responses cannot overwrite the new cache', async () => {
  let finishOld;
  transport.mockImplementationOnce((config) => new Promise((resolve) => { finishOld = () => resolve(response(config, { revision: 'old' })); }));
  const old = client.get('/records/');
  await tick();
  await client.post('/records/', {});
  transport.mockImplementation(async (config) => response(config, { revision: 'new' }));
  await client.get('/records/');
  finishOld(); await old;
  expect((await client.get('/records/')).data.revision).toBe('new');
  expect(transport).toHaveBeenCalledTimes(3);
});

test('does not cache live permission checks or notifications, and preserves file downloads', async () => {
  for (const url of ['/notifications/', '/children/record-context/']) { await client.get(url); await client.get(url); }
  const file = new Blob(['file'], { type: 'application/pdf' });
  transport.mockImplementation(async (config) => response(config, file, { 'content-type': 'application/pdf' }));
  expect((await client.get('/download/', { responseType: 'blob' })).data).toBe(file);
  await client.get('/download/', { responseType: 'blob' });
  expect(transport).toHaveBeenCalledTimes(6);
});

test.each(['no-store', 'private, no-cache', 'max-age=0'])('honors server cache control: %s', async (control) => {
  transport.mockImplementation(async (config) => response(config, {}, { 'cache-control': control }));
  await client.get('/records/'); await client.get('/records/');
  expect(transport).toHaveBeenCalledTimes(2);
});

test('never serves cached data with an expired access token', async () => {
  let now = Date.now();
  const token = `header.${btoa(JSON.stringify({ exp: Math.floor(now / 1000) + 1 }))}.signature`;
  jest.spyOn(Date, 'now').mockImplementation(() => now);
  const options = { headers: { Authorization: `Bearer ${token}` }, cacheTtlMs: 60000 };
  await client.get('/records/', options);
  now += 1001;
  await client.get('/records/', options);
  expect(transport).toHaveBeenCalledTimes(2);
});

test('caches raw JSON transport responses while preserving Axios parsing', async () => {
  transport.mockImplementation(async (config) => response(config, '{"records":[3]}'));
  expect((await client.get('/raw/')).data.records).toEqual([3]);
  expect((await client.get('/raw/')).data.records).toEqual([3]);
  expect(transport).toHaveBeenCalledTimes(1);
});

test('does not retain responses larger than the memory budget', async () => {
  cache.dispose();
  cache = installDataCache(client, () => owner, { maxBytes: 30 });
  transport.mockImplementation(async (config) => response(config, { data: 'x'.repeat(100) }));
  await client.get('/large/'); await client.get('/large/');
  expect(transport).toHaveBeenCalledTimes(2);
});
