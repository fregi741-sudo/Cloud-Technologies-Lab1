const [base = 'http://localhost:8787', raw = '25'] = process.argv.slice(2);
const total = Number(raw);
if (!Number.isInteger(total) || total < 1 || total > 200)
  throw new Error('Кількість обліків: 1–200');
if (!process.env.ID_TOKEN) throw new Error('Задайте ID_TOKEN у змінній середовища PowerShell: $env:ID_TOKEN = Get-Clipboard');

async function post(path, data) {
  const r = await fetch(base.replace(/\/$/, '') + path, {
    method: 'POST',
    headers: {
      Authorization: 'Bearer ' + process.env.ID_TOKEN,
      'Content-Type': 'application/json'
    },
    body: JSON.stringify(data)
  });
  const row = await r.json();
  if (r.status !== 201) throw new Error(path + ': ' + r.status + ' ' + JSON.stringify(row));
  return row;
}

let matching = 0;
for (let i = 0; i < total; i++) {
  const other = i % 10 === 9;
  const species = other ? 'Олень благородний' : 'Козуля європейська';
  const method = other ? 'фотопастки' : 'маршрутний';
  const date = new Date(Date.UTC(2026, 0, i + 1)).toISOString().slice(0, 10);
  const individuals = 10 + i % 36;
  const row = await post('/api/counts', {
    species, method, counted_on: date, individuals,
    area_ha: 10 + 5 * (i % 5), juveniles: Math.floor(individuals / 5)
  });
  if (!other) matching++;
  for (let j = 0; j < 3; j++) {
    await post('/api/counts/' + row.id + '/sightings', {
      at: date + 'T' + String(8 + j).padStart(2, '0') + ':00:00Z',
      lat: 46.9 + j * 1.1, lon: 29.1 + (i % 7) * 0.2
    });
  }
}
console.log('Створено обліків:', total, '; зустрічей:', total * 3);
console.log('Обліків козулі маршрутним методом:', matching);
