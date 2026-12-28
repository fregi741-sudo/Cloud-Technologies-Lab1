// Модуль з прикладу ЛР2: Firebase перевіряє підпис, проєкт і користувача
// через accounts:lookup. Додано обробку некоректних відповідей та JWT.
const AUTH_URL = 'https://identitytoolkit.googleapis.com/v1';

export async function userFromRequest(request, env) {
  const invalid = () => ({ status: 401, error: 'Потрібен дійсний ID token' });
  const idToken = request.headers.get('authorization')?.match(/^Bearer (\S+)$/i)?.[1];
  if (!idToken || idToken.split('.').length !== 3) return invalid();
  try {
    const r = await fetch(`${env.AUTH_URL ?? AUTH_URL}/accounts:lookup?key=${encodeURIComponent(env.FIREBASE_API_KEY)}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ idToken })
    });
    if (!r.ok) return invalid();
    const data = await r.json();
    // Аналіз exp виконується лише після успішної перевірки Firebase.
    const { exp } = JSON.parse(atob(idToken.split('.')[1].replace(/-/g, '+').replace(/_/g, '/')));
    const uid = data.users?.[0]?.localId;
    if (typeof exp !== 'number' || !Number.isFinite(exp) || exp * 1000 <= Date.now() ||
        typeof uid !== 'string' || !uid || data.users[0].disabled) return invalid();
    return { uid };
  } catch {
    return invalid();
  }
}
