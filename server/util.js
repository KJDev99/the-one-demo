// Kichik yordamchi funksiyalar: telefon, sana, matn.

const TZ = process.env.TZ_NAME || 'Asia/Tashkent';

/** Telefon raqamini faqat raqamlarga keltiradi: "+998 90 123-45-67" → "998901234567". Noto'g'ri bo'lsa "". */
export function normPhone(input) {
  if (input == null) return '';
  let d = String(input).replace(/\D/g, '');
  if (d.length === 9) d = '998' + d;
  if (/^998\d{9}$/.test(d)) return d;
  if (d.length >= 10 && d.length <= 15 && !d.startsWith('998')) return d; // xorijiy raqamlar
  return '';
}

export function fmtPhone(d) {
  if (!d) return '';
  if (/^998\d{9}$/.test(d)) return `+998 ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8, 10)} ${d.slice(10)}`;
  return '+' + d;
}

/** Toshkent vaqti bo'yicha bugungi sana: "2026-12-01" */
export function todayISO(date = new Date()) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
}

export function isISODate(s) {
  if (typeof s !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(s + 'T00:00:00Z');
  return !isNaN(d) && d.toISOString().slice(0, 10) === s;
}

export function addDays(iso, n) {
  const d = new Date(iso + 'T00:00:00Z');
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

const MONTHS = ['yanvar', 'fevral', 'mart', 'aprel', 'may', 'iyun', 'iyul', 'avgust', 'sentabr', 'oktabr', 'noyabr', 'dekabr'];
const WEEKDAYS = ['yakshanba', 'dushanba', 'seshanba', 'chorshanba', 'payshanba', 'juma', 'shanba'];
// Ota-onalarga boradigan xabarlar o'zbekcha: "2026-12-01" → "1-dekabr (seshanba)"

/** "2026-12-01" → "1-dekabr (seshanba)" */
export function fmtDate(iso) {
  const d = new Date(iso + 'T00:00:00Z');
  return `${d.getUTCDate()}-${MONTHS[d.getUTCMonth()]} (${WEEKDAYS[d.getUTCDay()]})`;
}

/** ISO kunning hafta kuni: 1=Du … 7=Ya */
export function isoWeekday(iso) {
  const w = new Date(iso + 'T00:00:00Z').getUTCDay();
  return w === 0 ? 7 : w;
}

export function escHtml(s) {
  return String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}

/**
 * Xabar shabloni → Telegram HTML.
 * Shablon oddiy matn: *qalin*, _kursiv_, {name} kabi o'rinbosarlar.
 * Eski (o'zbekcha) o'rinbosarlar ham qabul qilinadi: {ism}, {guruh}, {sana}, {ball}, {izoh}, {markaz}.
 */
const LEGACY_VARS = { ism: 'name', guruh: 'group', sana: 'date', ball: 'score', izoh: 'note', markaz: 'center' };
const LEGACY_REVERSE = Object.fromEntries(Object.entries(LEGACY_VARS).map(([a, b]) => [b, a]));

export function renderTemplate(tpl, vars) {
  let out = escHtml(tpl)
    .replace(/\*([^*\n]+)\*/g, '<b>$1</b>')
    .replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s.,!?)])/gm, '$1<i>$2</i>');
  out = out.replace(/\{(\w+)\}/g, (m, k) => {
    for (const key of [k, LEGACY_VARS[k], LEGACY_REVERSE[k]]) {
      if (key && key in vars) return escHtml(vars[key]);
    }
    return m;
  });
  return out;
}

export function randomCode(len = 10) {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789';
  let s = '';
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  for (const b of bytes) s += abc[b % abc.length];
  return s;
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function clampStr(v, max = 200) {
  if (v == null) return null;
  const s = String(v).trim();
  return s ? s.slice(0, max) : null;
}
