// Ізольований стенд для локальної розробки, НЕ Firebase і НЕ для deploy.
// Синтетичні акаунти в пам'яті. Підпис HMAC лише для тесту підроблених JWT.
import { createServer } from 'node:http';
import { createHmac, randomBytes, timingSafeEqual } from 'node:crypto';

const secret = randomBytes(32);
const users = new Map();
const byUid = new Map();
const b64 = (x) => Buffer.from(JSON.stringify(x)).toString('base64url');
function token(uid) {
  const payload = b64({ sub: uid, user_id: uid, exp: Math.floor(Date.now() / 1000) + 3600 });
  const data = b64({ alg: 'HS256', typ: 'JWT' }) + '.' + payload;
  return data + '.' + createHmac('sha256', secret).update(data).digest('base64url');
}
function verify(value) {
  if (typeof value !== 'string') return null;
  const [h, p, s, extra] = value.split('.');
  if (!h || !p || !s || extra !== undefined) return null;
  const signature = createHmac('sha256', secret).update(h + '.' + p).digest();
  const actual = Buffer.from(s, 'base64url');
  if (actual.length !== signature.length || !timingSafeEqual(actual, signature)) return null;
  const claims = JSON.parse(Buffer.from(p, 'base64url').toString());
  return byUid.get(claims.sub) ?? null;
}
const server = createServer(async (req, res) => {
  const send = (status, json) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(json)); };
  try {
    const raw = [];
    for await (const chunk of req) raw.push(chunk);
    const data = JSON.parse(Buffer.concat(raw).toString());
    const path = new URL(req.url, 'http://localhost').pathname;
    if (req.method !== 'POST') return send(405, {});
    if (path.endsWith('/accounts:lookup')) {
      const user = verify(data.idToken);
      return user ? send(200, { users: [{ localId: user.uid }] }) : send(400, { error: { message: 'INVALID_ID_TOKEN' } });
    }
    if (path.endsWith('/accounts:signUp')) {
      if (users.has(data.email)) return send(400, { error: { message: 'EMAIL_EXISTS' } });
      const user = { uid: 'mock-' + data.email.split('@')[0], password: data.password };
      users.set(data.email, user);
      byUid.set(user.uid, user);
      return send(200, { localId: user.uid, idToken: token(user.uid) });
    }
    if (path.endsWith('/accounts:signInWithPassword')) {
      const user = users.get(data.email);
      return user && user.password === data.password
        ? send(200, { localId: user.uid, idToken: token(user.uid) })
        : send(400, { error: { message: 'INVALID_LOGIN_CREDENTIALS' } });
    }
    return send(404, {});
  } catch { return send(400, { error: { message: 'BAD_REQUEST' } }); }
});
server.listen(Number(process.env.MOCK_PORT || 9099), '127.0.0.1', () => console.log('Локальний імітатор Identity Toolkit готовий.'));
