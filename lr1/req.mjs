const [method, url, body] = process.argv.slice(2);
if (!method || !url) throw new Error('Використання: node req.mjs GET "http://..."');
const headers = {};
if (process.env.ADMIN_TOKEN) headers.Authorization = 'Bearer ' + process.env.ADMIN_TOKEN;
if (body) headers['Content-Type'] = 'application/json';
const r = await fetch(url, { method, headers, body });
console.log(r.status, 'cache-control:', r.headers.get('cache-control'), 'x-read-count:', r.headers.get('x-read-count') ?? '-');
console.log(await r.text());
