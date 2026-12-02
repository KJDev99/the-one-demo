// Ilova konteksti: sessiya (foydalanuvchi, sozlamalar, bot), kosmos dvigateli, "saqlanmagan o'zgarishlar" himoyasi
import { createContext, useContext, useEffect, useRef, useState } from 'react';

export const AppCtx = createContext(null);
/** { user, settings, bot, solo, cosmos, setSettings, refreshBadge, logout, dirty } */
export const useApp = () => useContext(AppCtx);

/** Sahifada saqlanmagan o'zgarishlar bo'lsa, boshqa sahifaga o'tishda so'raladi */
export function useDirtyGuard(isDirty) {
  const app = useApp();
  const fn = useRef(isDirty);
  fn.current = isDirty;
  useEffect(() => {
    const check = () => !!fn.current();
    app.dirty.current = check;
    return () => { if (app.dirty.current === check) app.dirty.current = () => false; };
  }, []);
}

// ───────────── Hash marshrutlash ─────────────
export function parseHash(hash = location.hash) {
  const h = hash || '#/';
  const [path, qs] = (h.slice(1) || '/').split('?');
  return { hash: h, path, query: Object.fromEntries(new URLSearchParams(qs || '')) };
}
export const go = (hash) => { location.hash = hash; };

/** Har soniyada (yoki berilgan oraliqda) yangilanuvchi joriy vaqt */
export function useNow(ms = 1000) {
  const [now, setNow] = useState(() => new Date());
  useEffect(() => {
    const t = setInterval(() => setNow(new Date()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}

// ───────────── Kutish (idle) aniqlagich ─────────────
const IDLE_EVENTS = ['pointermove', 'pointerdown', 'keydown', 'wheel', 'touchstart', 'scroll'];

/**
 * Foydalanuvchi `ms` millisoniya davomida hech narsa qilmasa, onIdle() chaqiriladi.
 * Faollik qaytsa — onActive(). ms = 0 yoki Infinity → o'chiq.
 * Kichik sichqoncha titrashlari (≤ 6px) faollik hisoblanmaydi.
 */
export function useIdle({ ms, onIdle, onActive, enabled = true }) {
  const cb = useRef({ onIdle, onActive });
  cb.current = { onIdle, onActive };
  useEffect(() => {
    if (!enabled || !ms || !Number.isFinite(ms)) return;
    let idle = false;
    let timer = null;
    let lastPt = null;
    const arm = () => {
      clearTimeout(timer);
      timer = setTimeout(() => { idle = true; cb.current.onIdle?.(); }, ms);
    };
    const bump = (e) => {
      if (e.type === 'pointermove') {
        const p = { x: e.clientX, y: e.clientY };
        const moved = !lastPt || Math.hypot(p.x - lastPt.x, p.y - lastPt.y) > 6;
        lastPt = p;
        if (!moved) return;
      }
      if (idle) { idle = false; cb.current.onActive?.(e); }
      arm();
    };
    const onVis = () => { if (!document.hidden) arm(); };
    IDLE_EVENTS.forEach((e) => addEventListener(e, bump, { passive: e !== 'keydown', capture: true }));
    document.addEventListener('visibilitychange', onVis);
    arm();
    return () => {
      clearTimeout(timer);
      IDLE_EVENTS.forEach((e) => removeEventListener(e, bump, { capture: true }));
      document.removeEventListener('visibilitychange', onVis);
    };
  }, [ms, enabled]);
}
