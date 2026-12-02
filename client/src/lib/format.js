// Sana, vaqt, telefon, ball formatlari va umumiy konstantalar (DOMga bog'liq emas)

export const reducedMotion = () =>
  matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.classList.contains('calm');
export const isTouch = () => matchMedia('(hover: none)').matches;
export function haptic(p = 8) { try { navigator.vibrate?.(p); } catch { /* yo'q */ } }

// ───────────── Sana va vaqt ─────────────
export const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
export const MONTHS_S = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
export const WD_S = ['Su', 'Mo', 'Tu', 'We', 'Th', 'Fr', 'Sa'];
export const WD_L = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
export const DAYS = [1, 2, 3, 4, 5, 6, 7].map((v) => ({ v, s: WD_S[v % 7], l: WD_L[v % 7] }));

export const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
export const todayISO = () => iso(new Date());
export function parseISO(s) { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d); }
export function addDays(s, n) { const d = parseISO(s); d.setDate(d.getDate() + n); return iso(d); }
export function isoWeekday(s) { const w = parseISO(s).getDay(); return w === 0 ? 7 : w; }
export function fmtDate(s, { weekday = true, year = false } = {}) {
  const d = parseISO(s);
  return `${weekday ? WD_L[d.getDay()] + ', ' : ''}${d.getDate()} ${MONTHS[d.getMonth()]}${year ? ' ' + d.getFullYear() : ''}`;
}
export const longDate = (d = new Date()) => `${WD_L[d.getDay()]}, ${d.getDate()} ${MONTHS[d.getMonth()]}`;
export function relDay(s) {
  const t = todayISO();
  if (s === t) return 'Today';
  if (s === addDays(t, -1)) return 'Yesterday';
  if (s === addDays(t, 1)) return 'Tomorrow';
  return fmtDate(s, { weekday: false });
}
export function utcDate(s) { return new Date(String(s).replace(' ', 'T') + (String(s).includes('Z') ? '' : 'Z')); }
export function timeAgo(s) {
  const d = utcDate(s);
  const sec = (Date.now() - d) / 1000;
  if (sec < 60) return 'just now';
  if (sec < 3600) return `${plural(Math.floor(sec / 60), 'minute')} ago`;
  if (sec < 86400) return `${plural(Math.floor(sec / 3600), 'hour')} ago`;
  if (sec < 86400 * 7) return `${plural(Math.floor(sec / 86400), 'day')} ago`;
  return fmtDate(iso(d), { weekday: false });
}
export const hm = (d = new Date()) => `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
export const toMin = (t) => { const [h, m] = String(t || '0:0').split(':').map(Number); return h * 60 + m; };
export const fromMin = (m) => `${String(Math.floor(m / 60) % 24).padStart(2, '0')}:${String(m % 60).padStart(2, '0')}`;
export const daysLabel = (days) => (days || []).map((d) => DAYS[d - 1]?.s).filter(Boolean).join(' · ');
export const nowMin = () => { const d = new Date(); return d.getHours() * 60 + d.getMinutes(); };

// ───────────── Telefon ─────────────
export function fmtPhone(d) {
  if (!d) return '';
  if (/^998\d{9}$/.test(d)) return `+998 ${d.slice(3, 5)} ${d.slice(5, 8)} ${d.slice(8, 10)} ${d.slice(10)}`;
  return '+' + d;
}
export function phoneDigits(v) {
  let d = String(v || '').replace(/\D/g, '');
  if (d.length > 9 && d.startsWith('998')) d = d.slice(3);
  return d.slice(0, 9);
}
/** "90 123 45 67" ko'rinishi */
export function phoneMask(v) {
  const d = phoneDigits(v);
  let out = d.slice(0, 2);
  if (d.length > 2) out += ' ' + d.slice(2, 5);
  if (d.length > 5) out += ' ' + d.slice(5, 7);
  if (d.length > 7) out += ' ' + d.slice(7, 9);
  return out;
}
/** Maydon qiymati → "998XXXXXXXXX" | "" | null (noto'g'ri) */
export function phoneValue(v) {
  const d = phoneDigits(v);
  if (!d) return '';
  return d.length === 9 ? '998' + d : null;
}

// ───────────── Avatar ─────────────
export function hashStr(s) { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); }
export function initials(name) {
  const p = String(name || '?').trim().split(/\s+/);
  return ((p[0]?.[0] || '') + (p[1]?.[0] || '')).toUpperCase();
}

export const STATUS = {
  present: { l: 'Present', s: 'Present', icon: 'check', c: 'var(--present)' },
  late: { l: 'Late', s: 'Late', icon: 'clock', c: 'var(--late)' },
  absent: { l: 'Absent', s: 'Absent', icon: 'x', c: 'var(--absent)' },
  excused: { l: 'Excused', s: 'Excused', icon: 'shield', c: 'var(--excused)' },
};

export function scoreColor(score, max) {
  const f = score / max;
  if (f < 0.5) return 'var(--absent)';
  if (f < 0.7) return 'var(--late)';
  if (f < 0.9) return 'var(--present)';
  return 'var(--volt)';
}
export const fmtScore = (v) => (v == null ? '' : Number.isInteger(Number(v)) ? String(Number(v)) : Number(v).toFixed(1));
export const attColor = (pct) => (pct == null ? 'var(--text-3)' : pct >= 85 ? 'var(--present)' : pct >= 70 ? 'var(--late)' : 'var(--absent)');

export function debounce(fn, ms = 200) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

/** Xabarnoma natijasini o'qiladigan matnga aylantirish */
export function notifySummary(n) {
  if (!n) return '';
  if (n.stale) return 'Past date — parents were not notified';
  const parts = [];
  if (n.sent) parts.push(`${plural(n.sent, 'parent')} notified`);
  if (n.no_link) parts.push(`${n.no_link} not linked to the bot`);
  if (n.failed) parts.push(`${n.failed} failed`);
  return parts.join(' · ');
}

export const NTYPE = {
  absent: { l: 'Absent', c: 'var(--absent)', i: 'x' },
  late: { l: 'Late', c: 'var(--late)', i: 'clock' },
  low_grade: { l: 'Low grade', c: 'var(--violet)', i: 'star' },
  custom: { l: 'Message', c: 'var(--cyan)', i: 'send' },
};
export const NSTAT = {
  sent: { l: 'Sent', cls: 'ok', i: 'checks' },
  no_link: { l: 'Not linked', cls: 'warn', i: 'bellOff' },
  failed: { l: 'Failed', cls: 'err', i: 'alert' },
};
export const REL = { ota: 'Father', ona: 'Mother', vasiy: 'Guardian' };

/** localStorage'dagi oddiy sozlamalar (kalitlar "theone:" bilan boshlanadi) */
export const prefs = {
  get: (k, d = null) => { const v = localStorage.getItem('theone:' + k); return v == null ? d : v; },
  set: (k, v) => localStorage.setItem('theone:' + k, String(v)),
};

/** Kutish (idle) animatsiyasi necha soniyadan keyin boshlanadi. 0 = o'chiq. Standart — 20 soniya */
export const IDLE_DEFAULT_SEC = 20;
export const IDLE_OPTIONS = [[0, 'Off'], [20, '20 seconds'], [60, '1 minute'], [180, '3 minutes'], [300, '5 minutes'], [600, '10 minutes']];
export function idleSeconds() {
  const v = prefs.get('idle');
  const n = v == null ? IDLE_DEFAULT_SEC : Number(v);
  return Number.isFinite(n) && n >= 0 ? n : IDLE_DEFAULT_SEC;
}

/** Kriptografik aralashtirish (Fisher–Yates) — lotereya raqamlari hech qachon ketma-ket ko'rinmasin */
export function shuffle(list) {
  const a = [...list];
  const r = new Uint32Array(a.length || 1);
  crypto.getRandomValues(r);
  for (let i = a.length - 1; i > 0; i--) {
    const j = r[i] % (i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** English plural: plural(1, 'student') → "1 student", plural(3, 'student') → "3 students", plural(2, 'class', 'classes') */
export function plural(n, one, many = `${one}s`) {
  return `${n} ${Number(n) === 1 ? one : many}`;
}

// ───────────── Pul (so'm) ─────────────
/** 1250000 → "1 250 000" (bo'shliq — bo'linmaydigan, qatorda uzilmaydi) */
export const thousands = (n) => String(Math.round(Number(n) || 0)).replace(/\B(?=(\d{3})+(?!\d))/g, ' ');
/** 1250000 → "1 250 000 so'm" */
export const money = (n) => `${thousands(n)} so'm`;
/** Maydon matni → faqat raqamlar (boshidagi nollarsiz), 12 tagacha */
export const moneyDigits = (v) => String(v ?? '').replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 12);

// ───────────── Oy (YYYY-MM) ─────────────
export const monthISO = (d = new Date()) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
/** shiftMonth('2026-12', 1) → '2027-01' */
export function shiftMonth(ym, n) {
  const [y, m] = ym.split('-').map(Number);
  return monthISO(new Date(y, m - 1 + n, 1));
}
/** '2026-12' → 'December 2026' */
export function monthLabel(ym) {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTHS[m - 1]} ${y}`;
}
