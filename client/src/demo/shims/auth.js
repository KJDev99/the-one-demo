// Demo: server/auth.js o'rnida. Parollar faqat brauzer xotirasida (haqiqiy hisoblar yo'q).
export const hashPassword = (p) => `demo:${p}`;
export const verifyPassword = (p, hash) => hash === `demo:${p}`;
export function publicUser(u) {
  return u && { id: u.id, login: u.login, name: u.name, role: u.role, phone: u.phone };
}

const KEY = 'theone-demo-uid';

/** createApi({ auth }) uchun obyekt: sessiya sessionStorage'da (sahifa yangilanganda ham kirgan holat qoladi) */
export function createDemoAuth(db) {
  return {
    attempts: new Map(),
    checkLock: () => 0,
    fail: () => 5,
    setCookie: (req, res, u) => sessionStorage.setItem(KEY, String(u.id)),
    clearCookie: () => sessionStorage.removeItem(KEY),
    requireUser(req, res, next) {
      const id = Number(sessionStorage.getItem(KEY));
      const u = id ? db.get('SELECT * FROM users WHERE id = ? AND active = 1', id) : null;
      if (!u) return res.status(401).json({ error: 'Please sign in first' });
      req.user = u;
      next();
    },
    requireAdmin(req, res, next) {
      if (req.user?.role !== 'admin') return res.status(403).json({ error: 'Only the director can do this' });
      next();
    },
  };
}
