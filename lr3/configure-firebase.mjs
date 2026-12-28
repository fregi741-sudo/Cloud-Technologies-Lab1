import { readFileSync, writeFileSync } from 'node:fs';

const [apiKey, authDomain, projectId] = process.argv.slice(2);
if (!apiKey || !authDomain || !projectId ||
    !/^AIza[\w-]+$/.test(apiKey) ||
    !/^[a-z0-9.-]+$/.test(authDomain) ||
    !/^[a-z0-9-]+$/.test(projectId)) {
  console.error('Використання: node configure-firebase.mjs "apiKey" "authDomain" "projectId"');
  process.exit(1);
}

const configFile = new URL('./wrangler.jsonc', import.meta.url);
const loginFile = new URL('./public/login.html', import.meta.url);
const config = JSON.parse(readFileSync(configFile, 'utf8'));
const html = readFileSync(loginFile, 'utf8');
const updated = html.replace(/const firebaseConfig = \{[\s\S]*?\};/,
  'const firebaseConfig = ' + JSON.stringify({ apiKey, authDomain, projectId }, null, 2) + ';');
if (updated === html && !html.includes(JSON.stringify(apiKey))) throw new Error('Не знайдено firebaseConfig');
config.vars ??= {};
config.vars.FIREBASE_API_KEY = apiKey;
writeFileSync(configFile, JSON.stringify(config, null, 2) + '\n');
writeFileSync(loginFile, updated);
console.log('Firebase налаштовано у wrangler.jsonc і public/login.html.');
