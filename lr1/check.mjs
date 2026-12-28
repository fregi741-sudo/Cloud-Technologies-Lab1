import assert from 'node:assert/strict';

const base = (process.argv[2] || 'http://localhost:8787').replace(/\/$/, '');
const species = 'Козуля європейська';
const method = 'маршрутний';
const query = new URLSearchParams({ species, method }).toString();
let passed = 0;

async function call(path, status, options = {}) {
  const r = await fetch(base + path, { cache: 'no-store', ...options });
  const data = await r.json();
  assert.equal(r.status, status, path + ' ' + JSON.stringify(data));
  if (status === 200 && (!options.method || options.method === 'GET'))
    assert.equal(r.headers.get('cache-control'), 'max-age=60');
  else assert.equal(r.headers.get('cache-control'), 'no-store');
  const read = r.headers.get('x-read-count');
  const summary = data.items ? 'items=' + data.items.length +
    (Object.hasOwn(data, 'next_offset') ? ' next_offset=' + data.next_offset : '') +
    (Object.hasOwn(data, 'next_cursor') ? ' next_cursor=' + data.next_cursor : '')
    : JSON.stringify(data);
  console.log('OK', options.method || 'GET', decodeURI(path), '→', r.status,
    'cache=' + r.headers.get('cache-control'), 'read=' + (read ?? '-'), summary);
  passed++;
  return data;
}

const first = await call('/api/counts?' + query, 200);
assert.equal(first.items.length, 20);
assert.equal(first.next_offset, 20);
const second = await call('/api/counts?' + query + '&offset=20', 200);
assert.ok(second.items.length > 0);
const all = first.items.concat(second.items);
assert.equal(new Set(all.map(r => r.id)).size, all.length);
for (let i = 0; i < all.length; i++) {
  assert.equal(all[i].species, species);
  assert.equal(all[i].method, method);
  if (i) assert.ok(all[i - 1].counted_on > all[i].counted_on ||
    (all[i - 1].counted_on === all[i].counted_on && all[i - 1].id > all[i].id));
}
const c1 = await call('/api/counts?' + query + '&pagination=cursor', 200);
const c2 = await call('/api/counts?' + query + '&pagination=cursor&cursor=' +
  encodeURIComponent(c1.next_cursor), 200);
assert.deepEqual(c1.items, first.items);
assert.deepEqual(c2.items, second.items);

const stat = await call('/api/counts/stats?' + new URLSearchParams({ species, year: '2026' }), 200);
assert.ok(stat.count >= all.length && stat.avg_density > 0);
const empty = await call('/api/counts/stats?' + new URLSearchParams({ species, year: '1901' }), 200);
assert.equal(empty.count, 0);
assert.equal(empty.avg_density, null);
const id = first.items[0].id;
const one = await call('/api/counts/' + id, 200);
assert.equal(one.id, id);
const allSightings = await call('/api/counts/' + id + '/sightings', 200);
const filtered = await call('/api/counts/' + id + '/sightings?min_lat=47.5&max_lat=48.5', 200);
assert.ok(filtered.items.length > 0);
assert.deepEqual(filtered.items, allSightings.items.filter(x => x.lat >= 47.5 && x.lat <= 48.5));
await call('/api/counts', 401, { method: 'POST' });
await call('/api/counts/' + id + '/sightings', 401, { method: 'POST' });
await call('/api/counts', 401, { method: 'POST', headers: { Authorization: 'Bearer wrong' } });
await call('/api/counts/999999999', 404);
await call('/api/counts/999999999/sightings', 404);
await call('/api/counts?limit=2', 400);
await call('/api/counts?' + query + '&limit=101', 400);
await call('/api/counts?' + query + '&pagination=cursor&cursor=invalid', 400);
await call('/api/counts/stats?' + new URLSearchParams({ species, year: '202X' }), 400);
await call('/api/counts/' + id + '/sightings?min_lat=52&max_lat=48', 400);
await call('/api/counts/' + id, 405, { method: 'DELETE' });
if (process.env.ADMIN_TOKEN) {
  const headers = { Authorization: 'Bearer ' + process.env.ADMIN_TOKEN, 'Content-Type': 'application/json' };
  const good = { species: 'Тестовий вид', counted_on: '2026-12-01', individuals: 10,
    area_ha: 5, method: 'маршрутний', juveniles: 2 };
  await call('/api/counts', 400, { method: 'POST', headers, body: JSON.stringify({ ...good, individuals: '10' }) });
  await call('/api/counts', 400, { method: 'POST', headers, body: JSON.stringify({ ...good, counted_on: '2026-02-30' }) });
  await call('/api/counts/' + id + '/sightings', 400, { method: 'POST', headers,
    body: JSON.stringify({ at: '2026-01-01T09:00:00Z', lat: 54, lon: 30 }) });
  if (process.argv.includes('--write')) {
    const made = await call('/api/counts', 201, { method: 'POST', headers, body: JSON.stringify(good) });
    await call('/api/counts/' + made.id + '/sightings', 201, { method: 'POST', headers,
      body: JSON.stringify({ at: '2026-12-01T09:00:00Z', lat: 48, lon: 30 }) });
  }
} else console.log('Перевірки з правильним токеном пропущено: ADMIN_TOKEN не задано.');
console.log('Усі виконані перевірки успішні:', passed);
