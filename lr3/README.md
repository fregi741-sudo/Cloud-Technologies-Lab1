# Лабораторна робота 3. Від функції до контейнера

Супрун Єгор Леонідович, ПЗ-24-2. Варіант 22: «Облік тварин у заповіднику».

Версія ЛР2: коміт 802368f репозиторію https://github.com/fregi741-sudo/Cloud-Technologies-Lab1.
Worker ЛР2: https://reserve-counts-v22.suprun-v22.workers.dev.
Render: адресу фактичного сервісу вписати після першого розгортання.
Firebase: попередній проєкт reserve-counts-v22.

API та SQL-схеми взято з ЛР2 без змін. Доступ власника і модератора,
маршрути counts/sightings та перевірка ID token збережені. Адаптер
server.mjs, db-sqlite.js, remote-config.js, Dockerfile, rc.mjs, cold.mjs
і key2env.mjs взято з офіційного архіву спрощеної ЛР3 (гілка d1/JavaScript).
Значення картки задані в config.env. У спрощеній версії Dockerfile slim
однаковий для всіх, стовпець образу distroless не використовується.
У check2.mjs повернено готовий режим --token з архіву коду ЛР2: він
потрібен rc.mjs і seed.mjs. Усі 24 перевірки доступу залишено без змін.

## 1. Підготовка на Windows

Розпакувати ZIP у корінь попереднього репозиторію, щоб lr1, lr2 і lr3
були сусідніми каталогами. Не замінювати файли lr1 або lr2.
Відкрити VS Code та PowerShell:

```powershell
cd "D:\DNU\Хмарні технології та сервіси\Lab1_Suprun_V22"
git rev-parse --show-toplevel
git remote -v
if (Test-Path .\lr2\.test-users.json) {
    Copy-Item .\lr2\.test-users.json .\lr3\.test-users.json
} elseif (Test-Path ..\Lab2_Suprun_V22\lr2\.test-users.json) {
    Copy-Item ..\Lab2_Suprun_V22\lr2\.test-users.json .\lr3\.test-users.json
} else {
    Write-Host "Знайдіть і скопіюйте .test-users.json зі своєї фактичної теки ЛР2."
}
cd lr3
npm ci
$firebaseKey = (Get-Content config.env | Where-Object { $_ -like 'FIREBASE_API_KEY=*' }) -replace '^FIREBASE_API_KEY=', ''
git check-ignore --verbose .dev.vars .test-users.json data/lr3.sqlite
```

Файл .test-users.json містить паролі вже створених тестових користувачів.
Не відкривати його на записі екрана і не додавати до Git. Якщо файл
відсутній, спочатку знайти його в локальній теці ЛР2. Якщо він остаточно
втрачений, знадобиться відновити саме тестові акаунти у Firebase; не
видаляти інші акаунти. В config.env вже записано публічний веб-API ключ
того самого Firebase, не приватний ключ адміністратора.

## 2. Firebase Admin SDK та локальна перевірка

У Firebase Console відкрити проєкт reserve-counts-v22.
Settings, Project settings, Service accounts, Firebase Admin SDK,
Generate new private key, Generate key. Завантажений JSON залишити
в Downloads, не переносити до репозиторію та нікому не надсилати.

У терміналі lr3 виконати, підставивши точну назву завантаженого файлу:

```powershell
node key2env.mjs "$HOME\Downloads\НАЗВА_ФАЙЛУ.json"
```

Скрипт записує ключ в .dev.vars і видаляє саме вказаний завантажений
файл. Перш ніж виконати команду, перевірити назву та проєкт. Після
виконання побачиш ID проєкту, але не значення приватного ключа.

Для того самого модератора, який вже використовувався в ЛР2,
можна взяти UID зі старого check2-local.txt (з першого рядка):
 
```powershell
$modUid = ((Get-Content .\check2-local.txt -TotalCount 1) -split ': ')[-1].Trim()
if ($modUid -notmatch '^[A-Za-z0-9_-]{8,128}$') { throw "Перевірте UID модератора" }
Add-Content -Path .dev.vars -Value "MODERATOR_UIDS=$modUid" -Encoding UTF8
node --env-file=config.env --env-file=.dev.vars server.mjs
```

Очікуваний запуск: lr3-api: порт 3001, перевірка стану /livez.
У новому терміналі VS Code (перший не зупиняти), в lr3:

```powershell
[Console]::OutputEncoding = [System.Text.Encoding]::UTF8
$OutputEncoding = [System.Text.Encoding]::UTF8
$local = "http://localhost:3001"
$firebaseKey = (Get-Content config.env | Where-Object { $_ -like 'FIREBASE_API_KEY=*' }) -replace '^FIREBASE_API_KEY=', ''
curl.exe -i "$local/livez" | Tee-Object check3-health-local.txt
node check2.mjs $local $firebaseKey | Tee-Object check3-local.txt
```

Потрібно отримати HTTP 200, {"ok":true}, і «Пройшло 24 з 24».
Якщо модератор не отримав свої права, перевір UID, який надрукував
check2.mjs; заміни лише рядок MODERATOR_UIDS у .dev.vars, зупини
сервер Ctrl+C та запусти знову. Не виконуй SQL-команду wrangler,
яку друкує check2.mjs: вона для D1 ЛР2, а не для SQLite контейнера.

## 3. GitHub і Render

З кореня репозиторію:

```powershell
cd ..
git status --short
git add lr3
git diff --cached --name-only
```

Переконайся, що серед файлів, які додаються, немає .dev.vars,
.test-users.json, data/, node_modules/, файлів приватних ключів.
Не додавай ці файли навіть примусово.

```powershell
git commit -m "Lab 3: Container deployment"
git push
```

На dashboard.render.com увійти через GitHub. New, Web Service,
Git Provider, GitHub, Connect репозиторію Cloud-Technologies-Lab1.
Налаштування:
- Name: reserve-counts-v22-lr3 (якщо зайнято, інша доступна назва).
- Language / Runtime: Docker.
- Branch: main.
- Region: Frankfurt.
- Root Directory: lr3.
- Dockerfile Path: ./Dockerfile (відносно Root Directory).
- Instance Type: Free.
- Advanced, Health Check Path: /livez.
- Environment Variables: GCP_SA_KEY і MODERATOR_UIDS.
  PORT не додавати: платформа передає порт 10000.

Для перенесення GCP_SA_KEY в поле Value Render, в PowerShell з lr3
скопіювати тільки значення в буфер обміну, НЕ виводити його на екран:

```powershell
$keyLine = Get-Content .dev.vars | Where-Object { $_ -like 'GCP_SA_KEY=*' }
Set-Clipboard -Value $keyLine.Substring('GCP_SA_KEY='.Length).Trim("'")
```

Вставити в Value змінної GCP_SA_KEY в Render. Після цього
`Set-Clipboard -Value ""` очистить буфер. MODERATOR_UIDS має містити
фактичний UID mod із check3-local.txt. Не показувати на скріншотах
вкладку зі значенням секрету.

Натиснути Deploy Web Service. Дочекатися Live. З Logs переписати
рядок «lr3-api: порт 10000, перевірка стану /livez». Скопіювати
фактичну адресу onrender.com і вписати її в цей README (перший розділ).
Коміт README зробити ДО експерименту Remote Config і дочекатися Live.

У PowerShell, в lr3:

```powershell
$render = Read-Host "Вставте адресу сервісу Render (https://...onrender.com)"
$render = $render.TrimEnd('/')
$firebaseKey = (Get-Content config.env | Where-Object { $_ -like 'FIREBASE_API_KEY=*' }) -replace '^FIREBASE_API_KEY=', ''
curl.exe -i "$render/livez" | Tee-Object check3-health-render.txt
node check2.mjs $render $firebaseKey | Tee-Object check3-render.txt
```

Якщо перевірки модератора не пройшли, Render: Environment, Edit,
MODERATOR_UIDS = актуальний UID із виводу. Save, rebuild and deploy.
Дочекатися Live і повторити перевірку. Потрібно 24 з 24.

## 4. Remote Config

Firebase Console, той самий проєкт reserve-counts-v22, DevOps & Engagement,
Remote Config, перемикач Server (НЕ Client), Create configuration
або Add parameter.

- Parameter name: show_sightings_count.
- Data type: Boolean.
- Default value: false.
- Add new, Conditional value, Create new condition.
- Condition name: english_language.
- Custom signal, language, Exactly matches, en.
- Conditional value: true.
- Save, Publish changes, підтвердити публікацію.

Параметр додає до запису списку поле sightings_count, якщо істинний.
Права доступу не змінюються, тому без токена API й далі повертає 401.

У PowerShell, в lr3, після успішних 24/24, заповнити SQLite записами
alice. Для цього логічного параметра достатньо п'яти записів;
seed.mjs створює по 3 зустрічі для кожного. Запит списку використовує
реальний вид тварин із seed.mjs, а не випадковий тестовий вид check2.mjs.

```powershell
$list = "/api/counts?species=Козуля%20європейська&method=маршрутний"
$env:ID_TOKEN = node check2.mjs $render $firebaseKey --token alice
node seed.mjs $render 5 | Tee-Object seed3-render.txt
node rc.mjs $render $list en | Tee-Object rc-before.txt
node req.mjs GET "$render$list" | Tee-Object rc-body-before.txt
```

Зберегти скріншот вкладки Server із параметром та умовою, а також
час останнього розгортання з вкладки Events у Render. Додатково
можна подивитися відповідь із умовою en (не показуй токен на екрані):

```powershell
curl.exe -sS -H "Authorization: Bearer $env:ID_TOKEN" -H "Accept-Language: en" "$render$list" | Tee-Object rc-body-en.txt
```

До зміни: x-rc містить false для базового запиту і true для en,
source=remote. У базовій відповіді немає sightings_count; відповідь
для en містить це поле, у створених seed.mjs записах воно дорівнює 3.
Кількість записів списку при цьому не змінюється.

У Firebase Remote Config змінити тільки Default value з false на true,
умову та conditional value залишити як є. Publish changes.
Не натискати Deploy у Render, не робити push між вимірюваннями.
Почекати 35 секунд, щоб кеш серверного шаблону оновився:

```powershell
Start-Sleep -Seconds 35
node rc.mjs $render $list en | Tee-Object rc-after.txt
node req.mjs GET "$render$list" | Tee-Object rc-body-after.txt
Remove-Item Env:ID_TOKEN
```

Після зміни: базовий запит і en мають x-rc зі значенням true та
source=remote. У звичайному GET з'являється sightings_count.
Перевірити, що останній deploy у Render Events не змінився.
Якщо бачиш source=static або error, перевір Server template, Publish,
проєкт ключа і логи Render (не показуючи приватний ключ).

## 5. Холодний та теплий запити

Після всіх перевірок закрити вкладки з API, не надсилати запитів до
Render щонайменше 20 хвилин. Не виконувати seed/check2/rc перед cold,
бо вони розбудять сервіс. Render Free засинає після 15 хвилин без
вхідних запитів, при засинанні дані SQLite можуть втратитися.

```powershell
node cold.mjs $render /livez | Tee-Object cold-render.txt
node cold.mjs https://reserve-counts-v22.suprun-v22.workers.dev /login | Tee-Object cold-worker.txt
```

У звіт ідуть фактичні мілісекунди першого запиту, п'яти теплих запитів
і медіана для обох платформ. Не підставляти приклад з методички.
Якщо перший Render-запит менше 5 с, перевір, чи він справді заснув,
і повтори після нової паузи.

## 6. Результати та здача

Зберегти check3-health-local.txt, check3-local.txt,
check3-health-render.txt, check3-render.txt, seed3-render.txt,
rc-before.txt, rc-after.txt, rc-body-before.txt, rc-body-en.txt,
rc-body-after.txt, cold-render.txt, cold-worker.txt.
Для звіту потрібні також фактична адреса Render, скріншот Server
Remote Config, рядок Logs з портом та час Events останнього
розгортання до і після Remote Config. Із секретами скріншоти не робити.
Файли check2-local.txt і check2-remote.txt у копії належать ЛР2.

Код src/ і готові модулі адаптера перевірено в ізольованому локальному
стенді: 24/24, /livez повернув 200, встановлення виробничих залежностей
і запуск з PORT=10000 працюють. Цей стенд використовував імітатор
Identity Toolkit, а не справжній Firebase. Результат реального Firebase,
Render, Remote Config та холодного старту визначається після виконання
кроків вище. Не вважати стендову перевірку остаточним результатом ЛР3.

Після захисту (не раніше) видалити саме сервіс Render для ЛР3,
відкликати щойно створений Firebase Admin SDK key і видалити тільки
тестові акаунти alice@example.com, bob@example.com, mod@example.com.
Не видаляти Firebase проєкт, Worker або базу D1 ЛР2.
