import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
try { process.loadEnvFile(path.join(ROOT, '.env')); } catch { /* .env bo'lmasa — muhit o'zgaruvchilari ishlatiladi */ }

const { default: express } = await import('express');
const { openDb } = await import('./db.js');
const { createAuth, hashPassword } = await import('./auth.js');
const { createBot, createNullBot } = await import('./telegram.js');
const { createNotifier } = await import('./notify.js');
const { createApi } = await import('./api.js');

const PORT = Number(process.env.PORT) || 3000;
const DATA_DIR = path.join(ROOT, 'data');
const DB_FILE = process.env.DB_FILE || path.join(DATA_DIR, 'the-one.db');
const db = openDb(DB_FILE);

// Sessiya kaliti: data/.secret faylida saqlanadi (birinchi ishga tushishda yaratiladi)
function loadSecret() {
  if (process.env.SESSION_SECRET) return process.env.SESSION_SECRET;
  const f = path.join(DATA_DIR, '.secret');
  try { return fs.readFileSync(f, 'utf8').trim(); } catch {
    const s = crypto.randomBytes(32).toString('hex');
    fs.mkdirSync(DATA_DIR, { recursive: true });
    fs.writeFileSync(f, s, { mode: 0o600 });
    return s;
  }
}

// Birinchi direktor hisobi
if (!db.get("SELECT 1 FROM users WHERE role = 'admin'")) {
  const login = (process.env.ADMIN_LOGIN || 'admin').toLowerCase();
  const password = process.env.ADMIN_PASSWORD || crypto.randomBytes(6).toString('base64url');
  db.run("INSERT INTO users(login, pass_hash, name, role) VALUES(?, ?, ?, 'admin')", login, hashPassword(password), process.env.ADMIN_NAME || 'Direktor');
  if (!process.env.ADMIN_PASSWORD) console.log(`\n  Direktor hisobi yaratildi → login: ${login}  parol: ${password}\n`);
}

const getSettings = () => db.getSettings();
const bot = process.env.BOT_TOKEN
  ? createBot({ token: process.env.BOT_TOKEN.trim(), db, getSettings })
  : createNullBot({ db });
const notifier = createNotifier({ db, bot, getSettings });
const auth = createAuth({ db, secret: loadSecret() });

const app = express();
app.disable('x-powered-by');
if (process.env.TRUST_PROXY === '1') app.set('trust proxy', 1);

app.use((req, res, next) => {
  res.set({
    'X-Content-Type-Options': 'nosniff',
    'X-Frame-Options': 'DENY',
    'Referrer-Policy': 'same-origin',
    'Content-Security-Policy':
      "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'",
  });
  next();
});

app.use(express.json({ limit: '300kb' }));
app.use('/api', createApi({ db, auth, bot, notifier }));
// Frontend (React): `npm run build` → dist/
const WEB = path.join(ROOT, 'dist');
if (!fs.existsSync(path.join(WEB, 'index.html'))) console.warn("\n  ⚠ Frontend yig'ilmagan: avval `npm run build` ni ishga tushiring\n");
app.use('/assets', express.static(path.join(WEB, 'assets'), { immutable: true, maxAge: '1y' }));
app.use(express.static(WEB, { maxAge: 0 }));
app.use((req, res) => res.sendFile(path.join(WEB, 'index.html')));

const server = app.listen(PORT, () => {
  console.log(`\n  ◉ The-One ishga tushdi → http://localhost:${PORT}\n`);
  bot.start();
});

function shutdown() {
  bot.stop();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1500).unref();
}
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
