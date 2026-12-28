import { userFromRequest } from './auth.js';

const PAGE_SIZE = 20;
const METHODS = ['маршрутний', 'фотопастки', 'з повітря'];

class BadRequest extends Error {}

function fail(message) {
  throw new BadRequest(message);
}

function json(data, status = 200, headers = {}) {
  return Response.json(data, { status, headers });
}

function isDate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const t = new Date(s + 'T00:00:00.000Z');
  return Number.isFinite(+t) && t.toISOString().slice(0, 10) === s;
}

function isDateTime(s) {
  return typeof s === 'string' &&
    /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d{1,3})?Z$/.test(s) &&
    isDate(s.slice(0, 10)) && Number.isFinite(Date.parse(s)) &&
    Number(s.slice(11, 13)) < 24 && Number(s.slice(14, 16)) < 60 &&
    Number(s.slice(17, 19)) < 60;
}

function requireText(value, name) {
  if (typeof value !== 'string' || !value.trim() || value.trim().length > 150)
    fail(name + ': потрібен непорожній рядок до 150 символів');
  return value.trim();
}

function numberField(value, name, min, max, integer = false) {
  if (typeof value !== 'number' || !Number.isFinite(value) ||
      (integer && !Number.isInteger(value)) || value < min || value > max)
    fail(name + ': недопустимий тип або значення (межі ' + min + '–' + max + ')');
  return value;
}

function methodField(value) {
  if (!METHODS.includes(value)) fail('method: невідомий метод обліку');
  return value;
}

async function readBody(request) {
  let b;
  try { b = await request.json(); }
  catch { fail('Очікується коректний JSON'); }
  if (!b || typeof b !== 'object' || Array.isArray(b)) fail('Очікується JSON-об’єкт');
  return b;
}

function countFields(b) {
  const species = requireText(b.species, 'species');
  if (!isDate(b.counted_on)) fail('counted_on: очікується дата YYYY-MM-DD');
  const individuals = numberField(b.individuals, 'individuals', 0, 100000, true);
  const area = numberField(b.area_ha, 'area_ha', 0.1, 100000);
  const method = methodField(b.method);
  const juveniles = numberField(b.juveniles, 'juveniles', 0, 50000, true);
  if (juveniles > individuals) fail('juveniles: не може перевищувати individuals');
  return [species, b.counted_on, individuals, area, method, juveniles];
}

function sightingFields(b) {
  if (!isDateTime(b.at)) fail('at: очікується UTC, наприклад 2026-03-15T10:00:00Z');
  return [
    new Date(b.at).toISOString(),
    numberField(b.lat, 'lat', 44, 53),
    numberField(b.lon, 'lon', 22, 41)
  ];
}

function queryNumber(p, name, fallback, min, max, integer = false) {
  const raw = p.get(name);
  if (raw === null) return fallback;
  if (!raw.trim()) fail(name + ': порожнє значення');
  return numberField(Number(raw), name, min, max, integer);
}

function idValue(s) {
  const n = Number(s);
  return /^\d+$/.test(s) && Number.isSafeInteger(n) && n > 0 ? n : null;
}

// Власника дочірнього запису визначає батьківський облік.
function mayAccess(row, user) {
  return user.moderator || row.owner_uid === user.uid;
}

function checkOwner(body, user) {
  return body.owner_uid === undefined || body.owner_uid === user.uid;
}

async function accessContext(request, env) {
  const identity = await userFromRequest(request, env);
  if (!identity.uid) return identity;
  const role = await env.DB.prepare('SELECT role FROM roles WHERE uid = ?')
    .bind(identity.uid).first();
  return { uid: identity.uid, moderator: role?.role === 'moderator' };
}

async function listCounts(db, p, user) {
  const species = requireText(p.get('species'), 'species');
  const method = methodField(p.get('method'));
  const limit = queryNumber(p, 'limit', PAGE_SIZE, 1, 100, true);
  const offset = queryNumber(p, 'offset', 0, 0, Number.MAX_SAFE_INTEGER, true);
  const mode = p.get('pagination') || 'offset';
  if (mode !== 'offset' && mode !== 'cursor') fail('pagination: offset або cursor');
  if (mode === 'cursor' && p.has('offset')) fail('Для курсора offset не використовується');
  if (mode === 'offset' && p.has('cursor')) fail('Курсор потребує pagination=cursor');

  let sql = 'SELECT * FROM counts WHERE species = ? AND method = ?';
  const args = [species, method];
  if (!user.moderator) {
    sql += ' AND owner_uid = ?';
    args.push(user.uid);
  }
  if (mode === 'cursor' && p.has('cursor')) {
    const parts = p.get('cursor').split(':');
    if (parts.length !== 2 || !isDate(parts[0]) || !idValue(parts[1]))
      fail('cursor: очікується YYYY-MM-DD:id');
    sql += ' AND (counted_on, id) < (?, ?)';
    args.push(parts[0], idValue(parts[1]));
  }

  sql += ' ORDER BY counted_on DESC, id DESC LIMIT ?';
  args.push(limit);
  if (mode === 'offset') {
    sql += ' OFFSET ?';
    args.push(offset);
  }
  const result = await db.prepare(sql).bind(...args).all();
  const items = result.results;
  const full = items.length === limit;
  const last = items.at(-1);
  const answer = mode === 'offset'
    ? { items, next_offset: full ? offset + limit : null }
    : { items, next_cursor: full ? last.counted_on + ':' + last.id : null };
  return json(answer, 200, { 'x-read-count': String(result.meta.rows_read) });
}

async function stats(db, p, user) {
  const species = requireText(p.get('species'), 'species');
  const year = p.get('year');
  if (!year || !/^\d{4}$/.test(year) || Number(year) < 1 || Number(year) > 9998)
    fail('year: очікується чотиризначний рік 0001–9998');
  const end = String(Number(year) + 1).padStart(4, '0') + '-01-01';
  let sql = 'SELECT COUNT(*) AS count, AVG(individuals * 1.0 / area_ha) AS avg_density ' +
    'FROM counts WHERE species = ? AND counted_on >= ? AND counted_on < ?';
  const args = [species, year + '-01-01', end];
  if (!user.moderator) {
    sql += ' AND owner_uid = ?';
    args.push(user.uid);
  }
  const result = await db.prepare(sql).bind(...args).first();
  return json({ species, year: Number(year), ...result, unit: 'особин/га' });
}

async function getCount(db, id) {
  return db.prepare('SELECT * FROM counts WHERE id = ?').bind(id).first();
}

async function listSightings(db, id, p) {
  const min = queryNumber(p, 'min_lat', 44, 44, 53);
  const max = queryNumber(p, 'max_lat', 53, 44, 53);
  if (min > max) fail('min_lat не може бути більшим за max_lat');
  const result = await db.prepare(
    'SELECT * FROM sightings WHERE count_id = ? AND lat BETWEEN ? AND ? ORDER BY at DESC, id DESC'
  ).bind(id, min, max).all();
  return json({ items: result.results });
}

async function dispatch(request, env) {
  const url = new URL(request.url);
  const p = url.searchParams;
  const path = url.pathname.replace(/\/$/, '');
  const db = env.DB;
  const m = request.method;
  const missing = () => json({ error: 'Маршрут або запис не знайдено' }, 404);
  const methodNotAllowed = (allow) =>
    json({ error: 'Метод не підтримується' }, 405, { Allow: allow });

  // Вхід до API потрібен для всіх методів; статичний /login віддає Cloudflare.
  const user = await accessContext(request, env);
  if (!user.uid) return json({ error: user.error || 'Потрібен дійсний ID token' }, user.status || 401);
  const forbidden = () => json({ error: 'Немає доступу до чужого обліку' }, 403);
  const wrongOwner = () => json({ error: 'owner_uid не ваш' }, 403);

  if (path === '/api/counts') {
    if (m === 'GET') return listCounts(db, p, user);
    if (m !== 'POST') return methodNotAllowed('GET, POST');
    const body = await readBody(request);
    if (!checkOwner(body, user)) return wrongOwner();
    const args = countFields(body);
    const row = await db.prepare(
      'INSERT INTO counts (species, counted_on, individuals, area_ha, method, juveniles, owner_uid) ' +
      'VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING *'
    ).bind(...args, user.uid).first();
    return json(row, 201);
  }

  if (path === '/api/counts/stats') {
    return m === 'GET' ? stats(db, p, user) : methodNotAllowed('GET');
  }

  const match = path.match(/^\/api\/counts\/([^/]+)(\/sightings)?$/);
  if (!match) return missing();
  const id = idValue(match[1]);
  if (!id) return missing();
  const parent = await getCount(db, id);
  if (!parent) return missing();
  if (!mayAccess(parent, user)) return forbidden();

  if (!match[2]) {
    if (m !== 'GET') return methodNotAllowed('GET');
    return json(parent);
  }

  if (m === 'GET') return listSightings(db, id, p);
  if (m !== 'POST') return methodNotAllowed('GET, POST');
  const body = await readBody(request);
  if (!checkOwner(body, user)) return wrongOwner();
  const args = sightingFields(body);
  const row = await db.prepare(
    'INSERT INTO sightings (count_id, at, lat, lon) VALUES (?, ?, ?, ?) RETURNING *'
  ).bind(id, ...args).first();
  return json(row, 201);
}

export default {
  async fetch(request, env) {
    let response;
    try {
      response = await dispatch(request, env);
    } catch (e) {
      if (e instanceof BadRequest) response = json({ error: e.message }, 400);
      else {
        console.error(e);
        response = json({ error: 'Внутрішня помилка сервісу' }, 500);
      }
    }
    response.headers.set('Cache-Control', 'no-store');
    return response;
  }
};
