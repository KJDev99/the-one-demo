// Server bilan aloqa.
// Ikki rejim (sahifalar uchun farqi yo'q — hamma joyda api.get('/api/...') ishlatiladi):
//  • Express (standart): cookie sessiya, /api → server/index.js
//  • Supabase: VITE_SUPABASE_URL berilgan bo'lsa. Kirish/chiqish — Supabase Auth, qolgan so'rovlar
//    Bearer token bilan /api → Supabase Edge Function `api` (hosting yoki Vite proksi yo'naltiradi).
//  • Demo (VITE_DEMO=1): so'rovlar brauzer ichidagi API'ga (client/src/demo) — tarmoq yo'q.
import { supabase, loginEmail, authPass } from './supabase.js';
import { demo } from '@demo';

const API_BASE = (import.meta.env.VITE_API_URL || '').replace(/\/$/, '');
/** '/api/...' → to'liq manzil (Supabase rejimida to'g'ridan-to'g'ri Edge Function — Vercel proksisiz, ~1–2 s tezroq) */
export const apiUrl = (url) => {
  if (demo && url.startsWith('/api/qr?')) return demo.qrUrl(new URLSearchParams(url.slice(8)).get('text'));
  return API_BASE && url.startsWith('/api') ? API_BASE + url.slice(4) : url;
};

const fail = (message, status, data) => Object.assign(new Error(message), { status, data });

async function request(method, url, body) {
  if (supabase) {
    if (url === '/api/auth/login') return supabaseLogin(body);
    if (url === '/api/auth/logout') {
      await supabase.auth.signOut().catch(() => {});
      return { ok: true };
    }
  }

  const headers = { 'x-requested-with': 'theone', ...(body !== undefined ? { 'content-type': 'application/json' } : {}) };
  if (supabase) {
    const { data } = await supabase.auth.getSession();
    if (data.session) headers.authorization = `Bearer ${data.session.access_token}`;
  }

  let res;
  try {
    res = demo ? await demo.request(method, url, body, headers) : await fetch(apiUrl(url), {
      method,
      credentials: 'same-origin',
      headers,
      body: body !== undefined ? JSON.stringify(body) : undefined,
    });
  } catch {
    throw fail("Can't reach the server. Check your internet connection.", 0);
  }
  const data = (res.headers.get('content-type') || '').includes('json') ? await res.json() : null;
  if (res.status === 401 && !url.includes('/auth/')) {
    dispatchEvent(new CustomEvent('theone:logout', { detail: { expired: true } }));
  }
  if (!res.ok) throw fail(data?.error || 'Something went wrong', res.status, data);
  return data;
}

/** Supabase Auth orqali kirish → eski /api/auth/login javobi bilan bir xil (sessiya) */
async function supabaseLogin({ login, password } = {}) {
  const l = String(login || '').trim().toLowerCase();
  if (!l || !password) throw fail('Enter your username and password', 400);
  const { error } = await supabase.auth.signInWithPassword({ email: loginEmail(l), password: authPass(password) });
  if (error) {
    if (error.status === 429) throw fail('Too many attempts. Please try again in a moment', 429, { wait: 60 });
    if (error.status === 0 || error.name === 'AuthRetryableFetchError') throw fail("Can't reach the server. Check your internet connection.", 0);
    throw fail('Incorrect username or password', 401, {});
  }
  try {
    return await request('GET', '/api/me');
  } catch (e) {
    // Auth'da bor, lekin profili yo'q yoki o'chirilgan
    await supabase.auth.signOut().catch(() => {});
    throw e.status === 401 ? fail('Incorrect username or password', 401, {}) : e;
  }
}

export const api = {
  get: (u) => request('GET', u),
  post: (u, b = {}) => request('POST', u, b),
  put: (u, b = {}) => request('PUT', u, b),
  del: (u) => request('DELETE', u, {}),
};
