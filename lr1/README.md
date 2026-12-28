# Лабораторна робота 1 — Облік тварин у заповіднику

**Варіант 22:** Cloudflare Workers + D1, JavaScript, 25 обліків, 20 записів на сторінку, кеш 60 с. Дані навчальні, а не справжні координати спостережень.

- Публічна адреса: додається після `wrangler deploy` (адресу копіювати з виводу).
- Репозиторій: створити у власному GitHub та вставити посилання.
- Стан: локальні тести пройдено; публічний Worker ще не розгорнуто.
- `src/index.js` — Worker, `schema.sql` — дві таблиці й індекси, `seed.mjs` — початкові дані, `check.mjs` — автоматичні перевірки, `measure.mjs` — вимірювання пагінації, `req.mjs` — окремі HTTP-запити.

## Маршрути

| Метод | Адреса | Параметри / результат |
|---|---|---|
| GET | /api/counts | species, method (обов'язкові); limit (1–100, типово 20), offset (типово 0); `{items,next_offset}` |
| GET | /api/counts | Додатковий режим `pagination=cursor`, limit та cursor (формат дата:id, отриманий із next_cursor); `{items,next_cursor}` |
| GET | /api/counts/stats | species, year (YYYY); `{species,year,count,avg_density,unit}` |
| GET | /api/counts/:id | Окремий облік |
| GET | /api/counts/:id/sightings | min_lat, max_lat (необов'язкові, типово 44 та 53); `{items}` |
| POST | /api/counts | Створення обліку |
| POST | /api/counts/:id/sightings | Створення зустрічі |

Список відсортовано за counted_on DESC, id DESC. Якщо сторінка повна, повертається маркер наступної сторінки; у разі точного кратного limit останній додатковий запит може повернути порожню сторінку. Для курсора не передавати offset. Відсутність cursor означає першу сторінку.

Щільність — середнє арифметичне щільностей **окремих** обліків виду за рік: AVG(individuals / area_ha), а не SUM(individuals)/SUM(area_ha). Рік — від 1 січня включно до 1 січня наступного року невключно. Якщо обліків немає, count=0, avg_density=null. Межі широти включні. Без параметрів показано всі зустрічі конкретного обліку.

Запис: заголовок `Authorization: Bearer <ADMIN_TOKEN>`. Статуси: 200, 201, 400, 401, 404, 405, 500. У методичці зміна наявного запису не передбачена: PUT/PATCH/DELETE повертають 405 для наявних маршрутів. POST створює дані. GET 200 має Cache-Control: max-age=60, решта — no-store.

Приклад тіла POST /api/counts:

```json
{
  "species": "Козуля європейська",
  "counted_on": "2026-01-25",
  "individuals": 34,
  "area_ha": 30,
  "method": "маршрутний",
  "juveniles": 6
}
```

POST /api/counts/1/sightings:

```json
{"at":"2026-01-01T09:00:00Z","lat":48,"lon":29.1}
```

## 1. Локальний запуск (PowerShell)

Встановити Node.js 24 LTS, Git. Розпакувати архів; відкрити PowerShell у папці lr1.

```powershell
npm ci
node -e "require('fs').writeFileSync('.dev.vars','ADMIN_TOKEN='+require('crypto').randomBytes(32).toString('base64url')+'\n')"
npx wrangler d1 execute reserve-counts-v22-db --local --file=schema.sql
npm run dev
```

Залишити Worker запущеним. У другому PowerShell у lr1:

```powershell
npm run seed -- http://localhost:8787 25
npm run check -- http://localhost:8787
```

Seed запускати тільки на порожній базі, він додає записи. За необхідності додатково перевірити створення тестових обліку і зустрічі (додає по одному запису):
```powershell
npm run check -- http://localhost:8787 --write
```

## 2. Публікація у Cloudflare (Workers Free)

1. Власний акаунт Cloudflare, увімкнути 2FA, залишитися на Free. GitHub також із 2FA.
2. Виконати `npx wrangler login` і підтвердити доступ Wrangler у браузері. Якщо Cloudflare запропонує створити субдомен workers.dev, створити його в акаунті.
3. Створити D1:

```powershell
npx wrangler d1 create reserve-counts-v22-db
```

У `wrangler.jsonc` замінити нульовий database_id на UUID з виводу (якщо Wrangler сам оновив конфіг, перевірити, що binding=DB). Це ідентифікатор бази, не секрет.

```powershell
npx wrangler d1 execute reserve-counts-v22-db --remote --file=schema.sql
npx wrangler deploy
npx wrangler secret bulk .dev.vars
```

4. Взяти **дійсну** URL з деплою. У PowerShell:

```powershell
$api = Read-Host "Введіть адресу Worker з wrangler deploy"
npm run seed -- $api 25
npm run check -- $api | Tee-Object check-remote.txt
curl.exe -si "$api/api/counts/1"
```

Ніколи не публікувати .dev.vars і не вставляти токен у звіт. Перевірка з правильним токеном виконується npm-скриптом, який читає локальний файл.

5. Зовнішній аналіз:
```powershell
$hostName = ([uri]$api).Host
nslookup $hostName
curl.exe -si "$api/api/counts/1"
```
Записати IPv4, власника через RDAP (https://rdap.org/ip/ІP, підставити дійсну IPv4), server, cf-ray, cache-control. Не копіювати IP або CF-RAY з чужих прикладів.

## 3. Експеримент (тільки локальна D1)

Зупинити dev (Ctrl+C). УВАГА: reset-local.sql видаляє всі дані, тому використовуйте **лише --local**.

```powershell
npx wrangler d1 execute reserve-counts-v22-db --local --file=reset-local.sql
npx wrangler d1 execute reserve-counts-v22-db --local --file=schema.sql
npm run dev
```

В іншому терміналі:
```powershell
npm run seed -- http://localhost:8787 200
npm run measure -- http://localhost:8787
npx wrangler d1 execute reserve-counts-v22-db --local --command="DROP INDEX idx_counts_list; DROP INDEX idx_counts_stats;"
npm run measure -- http://localhost:8787
```

200 обліків, 600 зустрічей; 180 обліків під фільтром. `measure.mjs` робить 5 сторінок кожним методом, порівнює ID і друкує x-read-count, квоти D1 та Workers. Повернути локальний початковий набір: зупинити dev, повторити reset-local.sql, schema.sql, запуск dev і seed на 25.

## 4. Репозиторій

Створити порожній репозиторій на GitHub, скопіювати HTTPS URL. У кореневій папці проекту (на рівень вище lr1):

```powershell
git init -b main
git check-ignore -v lr1/.dev.vars
git add lr1
git status --short
git commit -m "Lab 1: reserve counts API"
git remote add origin (Read-Host "Введіть URL свого GitHub-репозиторію")
git push -u origin main
git log --all -p | Select-String 'ADMIN_TOKEN=|"private_key":'
```

Перед комітом перевірити, що у списку немає .dev.vars, node_modules, .wrangler. У README оновити фактичні URL і статус перевірки; після коміту змін виконати git push. У звіт вставити тільки реальні URL, результати перевірок і DNS/RDAP після публікації.

## 5. Локальна перевірка, виконана при підготовці

25 перевірок успішні, зокрема 401 без токена, 400 із неправильним полем, 201 із правильним токеном, 404 і 405. На 200 записах:
- з індексом offset: 20, 40, 60, 80, 100;
- з індексом cursor: 20, 21, 21, 21, 21;
- без індексів offset: 380, 380, 380, 380, 380;
- без індексів cursor: 380, 360, 340, 320, 300.

Повний вивід — у папці evidence архіву. Лічильники отримано через meta.rows_read локальної D1, не з хмарного акаунта.
