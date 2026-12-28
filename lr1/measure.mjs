import assert from 'node:assert/strict';
const base = (process.argv[2] || 'http://localhost:8787').replace(/\/$/, '');
const q = new URLSearchParams({ species: 'Козуля європейська', method: 'маршрутний', limit: '20' });
const pages = { offset: [], cursor: [] };
let cursor = null;
console.log('Режим | Сторінка | Рядків результату | x-read-count | D1 запитів/добу | Разом з Workers');
for (const mode of ['offset', 'cursor']) {
  for (let i = 0; i < 5; i++) {
    if (mode === 'cursor' && i && !cursor) throw new Error('Недостатньо записів для 5 сторінок');
    const p = new URLSearchParams(q);
    if (mode === 'offset') p.set('offset', String(i * 20));
    else {
      p.set('pagination', 'cursor');
      if (i) p.set('cursor', cursor);
    }
    const r = await fetch(base + '/api/counts?' + p, { cache: 'no-store' });
    assert.equal(r.status, 200);
    const data = await r.json();
    assert.equal(data.items.length, 20, 'Потрібен набір з 200 записів');
    pages[mode].push(data.items.map(x => x.id));
    const read = Number(r.headers.get('x-read-count'));
    assert.ok(Number.isInteger(read) && read > 0);
    cursor = data.next_cursor;
    const quota = Math.floor(5000000 / read);
    console.log([mode, i + 1, data.items.length, read, quota, Math.min(100000, quota)].join(' | '));
  }
}
assert.deepEqual(pages.offset, pages.cursor);
console.log('Обидва методи повернули однакові 100 записів без повторів.');
