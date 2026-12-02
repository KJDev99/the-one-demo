import crypto from 'node:crypto';

const COOKIE = 'theone_sid';
const SESSION_DAYS = 30;

export function hashPassword(pw) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.scryptSync(String(pw), salt, 64);
  return `scrypt$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(pw, stored) {
  try {
    const [alg, s, h] = String(stored).split('$');
    if (alg !== 'scrypt') return false;
    const expected = Buffer.from(h, 'base64');
    const hash = crypto.scryptSync(String(pw), Buffer.from(s, 'base64'), expected.length);
    return crypto.timingSafeEqual(hash, expected);
  } catch {
    return false;
  }
}

const b64u = (buf) => Buffer.from(buf).toString('base64url');

function sign(payload, secret) {
  const body = b64u(JSON.stringify(payload));
  const mac = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `${body}.${mac}`;
}

function unsign(token, secret) {
  if (!token || typeof token !== 'string') return null;
  const [body, mac] = token.split('.');
  if (!body || !mac) return null;
  const expected = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  const a = Buffer.from(mac);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  try {
    const p = JSON.parse(Buffer.from(body, 'base64url').toString());
    if (!p.exp || p.exp < Date.now()) return null;
    return p;
  } catch {
    return null;
  }
}

function parseCookies(header) {
  const out = {};
  for (const part of String(header || '').split(';')) {
    const i = part.indexOf('=');
    if (i > 0) out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
  }
  return out;
}

export function createAuth({ db, secret }) {
  // Xato urinishlarni cheklash: 5 ta xato → 60 soniya blok
  const attempts = new Map();
  const MAX = 5;
  const LOCK_MS = 60_000;

  function checkLock(key) {
    const a = attempts.get(key);
    if (a && a.until > Date.now()) return Math.ceil((a.until - Date.now()) / 1000);
    return 0;
  }
  function fail(key) {
    const a = attempts.get(key) || { n: 0, until: 0 };
    a.n += 1;
    if (a.n >= MAX) { a.n = 0; a.until = Date.now() + LOCK_MS; }
    attempts.set(key, a);
    return MAX - a.n;
  }

  function setCookie(req, res, user) {
    const token = sign({ uid: user.id, v: user.token_version, exp: Date.now() + SESSION_DAYS * 864e5 }, secret);
    res.cookie(COOKIE, token, {
      httpOnly: true,
      sameSite: 'lax',
      secure: req.secure,
      maxAge: SESSION_DAYS * 864e5,
      path: '/',
    });
  }

  function clearCookie(req, res) {
    res.clearCookie(COOKIE, { path: '/', httpOnly: true, sameSite: 'lax', secure: req.secure });
  }

  function currentUser(req) {
    const p = unsign(parseCookies(req.headers.cookie)[COOKIE], secret);
    if (!p) return null;
    const u = db.get('SELECT id, login, name, role, phone, active, token_version FROM users WHERE id = ?', p.uid);
    if (!u || !u.active || u.token_version !== p.v) return null;
    return u;
  }

  /** Middleware: foydalanuvchini req.user ga yozadi, aks holda 401 */
  function requireUser(req, res, next) {
    const u = currentUser(req);
    if (!u) return res.status(401).json({ error: 'Please sign in first' });
    req.user = u;
    next();
  }

  function requireAdmin(req, res, next) {
    if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Only the director can do this' });
    next();
  }

  return { checkLock, fail, attempts, setCookie, clearCookie, currentUser, requireUser, requireAdmin };
}

export function publicUser(u) {
  return u && { id: u.id, login: u.login, name: u.name, role: u.role, phone: u.phone };
}
