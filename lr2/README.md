# Лабораторна робота 2. Ідентичність і доступ

Супрун Єгор Леонідович, ПЗ-24-2, варіант 22 — облік тварин у заповіднику.

- Worker: `reserve-counts-v22`
- D1: `reserve-counts-v22-db`, ID `cc83f687-91eb-4b92-972e-51159d639d0b` (той самий ресурс ЛР1).
- API після розгортання ЛР2: https://reserve-counts-v22.suprun-v22.workers.dev
- Вхід після розгортання ЛР2: https://reserve-counts-v22.suprun-v22.workers.dev/login
- Репозиторій: https://github.com/fregi741-sudo/Cloud-Technologies-Lab1
- JavaScript / Cloudflare Workers / Cloudflare D1 / Firebase Authentication.
- Модель доступу: **власник + модератор**.
- Стан на момент підготовки: локальний ізольований тест з імітатором Identity Toolkit — 24/24. Реальний Firebase та нове хмарне розгортання ще треба налаштувати у власному акаунті.

## Маршрути та доступ

Для всіх відповідей API, включно з помилками, заголовок `Cache-Control: no-store`.

| Метод та маршрут | Без токена | Власник | Інший користувач | Модератор |
|---|---:|---|---|---|
| GET /api/counts?species=…&method=… | 401 | 200, свої | 200, свої | 200, усі |
| POST /api/counts | 401 | 201, свій новий | 201, свій новий | 201, свій новий |
| GET /api/counts/stats?species=…&year=… | 401 | 200, свої | 200, свої | 200, усі |
| GET /api/counts/:id | 401 | 200 | 403 | 200 |
| GET /api/counts/:id/sightings | 401 | 200 | 403 | 200 |
| POST /api/counts/:id/sightings | 401 | 201 | 403 | 201 |
| POST /api/counts з чужим owner_uid | 401 | 403 | 403 | 403 |
| GET /api/counts/:відсутній_id | 401 | 404 | 404 | 404 |
| POST /api/roles | 401 | 404 | 404 | 404 |
| GET /login | 200 | 200 | 200 | 200 |

Коди 400 — помилка полів або параметрів, 405 — непідтримуваний метод на доступному чинному маршруті. В22 ЛР1 не передбачає PATCH / DELETE, отже нові маршрути зміни або видалення не додаються. Під час створення `owner_uid` береться тільки з підтвердженого `uid`, навіть для модератора. Дочірні зустрічі успадковують доступ за `count_id → counts.id`, не мають незалежного власника. Старі записи ЛР1 з `owner_uid = NULL` доступні модератору, інші їх не бачать.

GET списку: `species`, `method` обов'язкові, `limit` 1–100 (20 типово), `offset` або `pagination=cursor&cursor=…`. Сортування за `counted_on DESC, id DESC`. GET статистики: `species`, `year`, середнє арифметичне `individuals / area_ha`. GET зустрічей: `min_lat`, `max_lat`, необов'язкові. Перевірки полів та структури ЛР1 залишено. Раніше відкритий GET тепер потребує токена.

## 0. Підготовка (Windows, PowerShell)

Цей каталог lr2 вже є готовою адаптацією lr1. Розпакувати ZIP у корінь репозиторію ЛР1, щоб папки lr1 і lr2 були сусідніми. Не замінювати lr1. Команди для цього студента:

```powershell
cd "D:\DNU\Хмарні технології та сервіси\Lab1_Suprun_V22"
git status
# Якщо локальна база ЛР1 існує, скопіювати її (після зупинки wrangler dev).
# Якщо lr2\.wrangler вже існує, НЕ копіювати повторно.
if ((Test-Path lr1\.wrangler) -and !(Test-Path lr2\.wrangler)) {
    Copy-Item lr1\.wrangler lr2\.wrangler -Recurse
}
cd lr2
npm install
```

На https://console.firebase.google.com/ створити новий проєкт, наприклад `reserve-counts-v22` або доступну унікальну назву. Відключити Analytics/Gemini, якщо запитують. Залишитися на Spark. У Authentication → Get started → Sign-in method ввімкнути Google (обрати контактну особисту пошту) і Email/Password (перший перемикач). В Authentication → Settings → Authorized domains додати `localhost` (якщо відсутній) і `reserve-counts-v22.suprun-v22.workers.dev` (без https і /login).

У Project settings → General → Your apps → Web (</>) зареєструвати вебзастосунок `lr2-login`, без Firebase Hosting. З отриманого firebaseConfig взяти тільки apiKey, authDomain, projectId. Вони є публічними ідентифікаторами, не ключем сервісного акаунта.

У терміналі lr2 вставити свої три значення замість тексту у лапках:
```powershell
node configure-firebase.mjs "ВАШ_API_KEY" "ВАШ_ПРОЄКТ.firebaseapp.com" "ВАШ_PROJECT_ID"
```
Скрипт оновлює обидва файли: `wrangler.jsonc` та `public/login.html`. Можна змінити їх вручну. Назву Worker й ID D1 не змінювати. Не потрібні Firebase service account, картка чи нова D1.

## 1. Локальне налаштування

Виконати в lr2:

```powershell
npx wrangler d1 execute reserve-counts-v22-db --local --file=schema.sql
npx wrangler d1 execute reserve-counts-v22-db --local --file=schema-lr2.sql
npx wrangler dev
```

Перша SQL-команда створює базову схему, якщо її немає (IF NOT EXISTS). Друга додає owner_uid, roles та індекси — **лише один раз**. Якщо отримано duplicate column name, перевірити `PRAGMA table_info(counts)` та наявність roles, не видаляти базу.

Відкрити http://localhost:8787/login. Увійти через Google. Натиснути «Викликати API»: очікується 200 cache-control: no-store. До створення власного запису список може бути порожнім. Можна також увійти або зареєструватись через Email/Password.

Для ручної перевірки, за потреби, натиснути «Копіювати ID token», у другому вікні PowerShell:
```powershell
$env:ID_TOKEN = Get-Clipboard
node req.mjs GET "http://localhost:8787/api/counts?species=Козуля%20європейська&method=маршрутний"
node seed.mjs http://localhost:8787 2
Remove-Item Env:ID_TOKEN
Set-Clipboard -Value ""
```
Не вставляти сам токен у команди, звіт, Git або чат.

## 2. Локальна перевірка

Не закривати wrangler dev. У другому терміналі VS Code у папці lr2:
```powershell
$firebaseKey = (Get-Content wrangler.jsonc -Raw | ConvertFrom-Json).vars.FIREBASE_API_KEY
node check2.mjs http://localhost:8787 $firebaseKey
```

Перший запуск сам реєструє alice@example.com, bob@example.com, mod@example.com; зберігає випадкові паролі тільки у локальному `.test-users.json`. У модератора спочатку немає ролі, тому 5 модераторських перевірок можуть не пройти (19/24). Не видаляти цей файл, бо ті ж користувачі потрібні для хмари і ЛР3.

Скопіювати з виводу check2 **цілий рядок команди після «Додати в roles:»** (із реальним UID та --local). Виконати його у lr2. Повторити:

```powershell
node check2.mjs http://localhost:8787 $firebaseKey | Tee-Object check2-local.txt
```

Очікується `Пройшло 24 з 24`. Результат записати у звіт. Тестова статистика В22 перевіряє двох користувачів на спільному синтетичному виді з окремими щільностями 3 і 5, модератор бачить середню 4. Унікальна назва виду кожного запуску не дає попереднім тестовим записам спотворити статистику. Перевірка підробленого JWT не видає доступу, а кожна відповідь перевіряється на no-store.

## 3. Хмара (після захисту ЛР1)

Увага: розгортання ЛР2 **замінює відкритий API ЛР1** — та сама адреса й D1; записи ЛР1 не видаляються. Спершу захистити ЛР1, якщо ще не захищено.

Зупинити локальний Wrangler Ctrl+C. Переконатися, що реальний ключ Firebase уже вказано у wrangler.jsonc та обидва локальні провайдери працюють. У lr2 (не lr1):
```powershell
npx wrangler whoami
npx wrangler d1 execute reserve-counts-v22-db --remote --file=schema-lr2.sql
npx wrangler deploy
npx wrangler secret delete ADMIN_TOKEN
```
Підтвердити операції Y. Міграція --remote теж одноразова. Якщо deploy вже видалив старий секрет, перевірити `npx wrangler secret list`: ADMIN_TOKEN не має бути. Не запускати reset-local.sql з --remote і не створювати нову D1.

Відкрити https://reserve-counts-v22.suprun-v22.workers.dev/login, увійти через Google, натиснути «Викликати API». Очікується 200 та no-store. Замість скриншота з токеном показати UID, email (можна закрити), код відповіді; токен прихований за замовчуванням.

```powershell
$api = "https://reserve-counts-v22.suprun-v22.workers.dev"
$firebaseKey = (Get-Content wrangler.jsonc -Raw | ConvertFrom-Json).vars.FIREBASE_API_KEY
node check2.mjs $api $firebaseKey
```
Виконати надруковану команду «Додати в roles:» з --remote (локальна роль окремо від хмарної). Далі:
```powershell
node check2.mjs $api $firebaseKey | Tee-Object check2-remote.txt
curl.exe -i "$api/api/counts?species=test&method=test"
```
Автоматичні тести мають дати 24/24, а GET без токена — 401 та no-store. Не повторювати seed без потреби.

## 4. GitHub

Після реальних перевірок уточнити перший абзац README зі станом: локально 24/24, хмара 24/24. Зберегти журнали без токенів/паролів. Виконати з кореня репозиторію:
```powershell
cd ..
git add lr2
git status --short
git diff --cached --name-only
git commit -m "Lab 2: Firebase identity and moderator access"
git push
```
У списку staged не має бути `.test-users.json`, `.dev.vars`, `.wrangler`, `node_modules`, токенів чи ключів. Якщо є — не публікувати, спершу прибрати їх зі staged. Репозиторій лишається тим самим; директорія lr1 не змінюється. Не видаляти Firebase, тестових користувачів, Worker або базу до захисту ЛР3.

## 5. Попередня перевірка без справжнього Firebase

`tests/mock-identity.mjs` — лише локальний імітатор для тесту API, не справжня автентифікація. Готовий журнал `tests/check2-mock.txt` отриманий на окремому локальному D1. Він **не замінює** check2-local.txt і check2-remote.txt з реального Firebase. Не додавати AUTH_URL у production vars, не задавати CHECK2_AUTH_URL при реальній перевірці. Стандартно auth.js викликає https://identitytoolkit.googleapis.com/v1/accounts:lookup.

Джерела: методичні вказівки ЛР2; [Firebase: Google sign-in](https://firebase.google.com/docs/auth/web/google-signin); [Identity Toolkit accounts:lookup](https://cloud.google.com/identity-platform/docs/reference/rest/v1/accounts/lookup).
