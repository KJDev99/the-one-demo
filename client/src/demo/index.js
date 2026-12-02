// DEMO rejimi (VITE_DEMO=1): butun backend brauzer ichida ishlaydi.
//  • server/api.js — aynan o'sha kod (Express o'rniga kichik Router shim)
//  • baza — SQLite (sql.js, WebAssembly), har safar sahifa ochilganda soxta ma'lumotlar bilan to'ldiriladi
//  • Telegram — hech narsa yubormaydi, faqat "yuborildi" deb belgilaydi
// Haqiqiy server, Supabase yoki haqiqiy o'quvchi ma'lumotlariga hech qanday ulanish yo'q.
import initSqlJs from 'sql.js';
import wasmUrl from 'sql.js/dist/sql-wasm.wasm?url';
import QRCode from 'qrcode';
import { createApi } from '../../../server/api.js';
import { createNotifier } from '../../../server/notify.js';
import { SCHEMA, DEFAULT_SETTINGS } from '../../../server/schema.js';
import { createRes } from './shims/express.js';
import { createDemoAuth } from './shims/auth.js';
import { seedDemo } from './seed.js';

export const DEMO_LOGIN = { login: 'demo', password: 'demo' };

const clean = (p) => p.map((v) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v));

/** server/db.js bilan bir xil interfeys (get / all / run / tx / getSettings / setSetting) */
function wrapDb(raw) {
  const rows = (sql, params) => {
    const st = raw.prepare(sql);
    try {
      st.bind(clean(params));
      const out = [];
      while (st.step()) out.push(st.getAsObject());
      return out;
    } finally { st.free(); }
  };
  const db = {
    get: (sql, ...p) => rows(sql, p)[0],
    all: (sql, ...p) => rows(sql, p),
    run(sql, ...p) {
      raw.run(sql, clean(p));
      const changes = raw.getRowsModified();
      const lastInsertRowid = raw.exec('SELECT last_insert_rowid()')[0]?.values[0][0] ?? 0;
      return { changes, lastInsertRowid };
    },
    exec: (sql) => raw.exec(sql),
    tx(fn) {
      raw.exec('BEGIN');
      try { const r = fn(); raw.exec('COMMIT'); return r; } catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
    getSettings() {
      const out = { ...DEFAULT_SETTINGS };
      for (const row of db.all('SELECT key, value FROM settings')) {
        try { out[row.key] = JSON.parse(row.value); } catch { /* */ }
      }
      return out;
    },
    setSetting(key, value) {
      db.run('INSERT INTO settings(key, value) VALUES(?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value', key, JSON.stringify(value));
    },
  };
  return db;
}

/** Demo bot: ota-ona ulangan bo'lsa — "yuborildi", aks holda — "ulanmagan". Telegram'ga so'rov yo'q. */
function demoBot(db) {
  const username = 'theone_demo_bot';
  const recipients = (s) => {
    const phones = [s.parent_phone, s.parent2_phone].filter(Boolean);
    if (!phones.length) return [];
    return db.all(`SELECT DISTINCT chat_id FROM parent_links WHERE active = 1 AND phone IN (${phones.map(() => '?').join(',')})`, ...phones).map((r) => r.chat_id);
  };
  return {
    state: { status: 'online', username, error: null },
    link: `https://t.me/${username}`,
    inviteLink: (code) => (code ? `https://t.me/${username}?start=${code}` : null),
    recipients,
    async deliver(student) {
      const n = recipients(student).length;
      return n ? { status: 'sent', sent: n } : { status: 'no_link', sent: 0 };
    },
    start() {}, stop() {}, handleUpdate: async () => {},
  };
}

let booting = null;
function boot() {
  booting ||= (async () => {
    const SQL = await initSqlJs({ locateFile: () => wasmUrl });
    const raw = new SQL.Database();
    raw.exec('PRAGMA foreign_keys = ON;');
    raw.exec(SCHEMA);
    const db = wrapDb(raw);
    seedDemo(db);
    const bot = demoBot(db);
    const notifier = createNotifier({ db, bot, getSettings: () => db.getSettings() });
    return createApi({ db, auth: createDemoAuth(db), bot, notifier });
  })();
  return booting;
}

/** fetch() o'rnida: '/api/...' so'rovini brauzerdagi API'ga beradi va oddiy Response qaytaradi */
export async function request(method, url, body, headers = {}) {
  const api = await boot();
  const u = new URL(url, location.origin);
  const h = Object.fromEntries(Object.entries(headers).map(([k, v]) => [k.toLowerCase(), v]));
  const req = {
    method,
    path: u.pathname.replace(/^\/api/, '') || '/',
    query: Object.fromEntries(u.searchParams),
    body: body ?? {},
    headers: h,
    ip: 'demo',
    get: (name) => h[String(name).toLowerCase()],
  };
  const res = createRes();
  await api.handle(req, res);
  await new Promise((r) => setTimeout(r, 90)); // haqiqiy tarmoqqa o'xshash kichik kechikish
  return new Response(res.body ?? '', { status: res.statusCode, headers: { 'content-type': res.contentType } });
}

/** <img src> uchun QR kod (sinxron, data: URL) */
export function qrUrl(text) {
  const qr = QRCode.create(String(text || ' '), { errorCorrectionLevel: 'M' });
  const n = qr.modules.size;
  const d = qr.modules.data;
  let path = '';
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) if (d[y * n + x]) path += `M${x + 1} ${y + 1}h1v1h-1z`;
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${n + 2} ${n + 2}" shape-rendering="crispEdges"><path fill="#0B0D12" d="${path}"/></svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

export const demo = { request, qrUrl, login: DEMO_LOGIN };
