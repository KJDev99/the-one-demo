// Kutish animatsiyasi (ekran saqlovchi): 20 soniya hech narsa bosilmasa — katta soat, keyingi dars
// va zarrachalardan yasalgan "shou" (Hello, globus, kitob, atom, 8.0 ...). Istalgan harakat — darhol qaytadi.
import { useEffect, useRef, useState } from 'react';
import { api } from './lib/api.js';
import { daysLabel, hm, idleSeconds, isoWeekday, isTouch, longDate, nowMin, reducedMotion, todayISO, toMin } from './lib/format.js';
import { useIdle, useNow } from './app.jsx';
import { Letters } from './components/ui.jsx';
import { cn, eyebrow } from './lib/cn.js';
import { hasOpenOverlay } from './components/overlays.jsx';

export default function Saver({ cosmos }) {
  const [on, setOn] = useState(false);
  const [cap, setCap] = useState(null);
  const [next, setNext] = useState(null);
  const [idleMs, setIdleMs] = useState(() => idleSeconds() * 1000);
  const onRef = useRef(false);
  const stopTimer = useRef(null);
  const now = useNow(on ? 1000 : 60000);

  // Sozlamalarda vaqt o'zgarsa — qayta o'qish
  useEffect(() => {
    const upd = () => setIdleMs(idleSeconds() * 1000);
    addEventListener('theone:idle-changed', upd);
    return () => removeEventListener('theone:idle-changed', upd);
  }, []);

  const start = async () => {
    if (onRef.current || reducedMotion() || hasOpenOverlay() || document.hidden || document.body.classList.contains('stage')) return;
    onRef.current = true;
    clearTimeout(stopTimer.current);
    setOn(true);
    setCap(null);
    setNext(null);
    document.activeElement?.blur?.();
    document.body.classList.add('saving');
    cosmos.layout = 'saver';
    cosmos.start();
    let k = 0;
    cosmos.startShow((idx, text, total) => setCap({ idx, text, total, k: ++k }));
    try {
      const { groups } = await api.get('/api/groups');
      const m = nowMin();
      const wd = isoWeekday(todayISO());
      const g = groups
        .filter((x) => x.days.includes(wd) && x.time && toMin(x.time) + (x.duration || 90) > m)
        .sort((a, b) => toMin(a.time) - toMin(b.time))[0];
      if (g && onRef.current) setNext({ ...g, live: toMin(g.time) <= m });
    } catch { /* */ }
  };

  const stop = (e) => {
    if (!onRef.current) return;
    onRef.current = false;
    // Uyg'otgan bosish/tugma sahifadagi biror narsani tasodifan bosib yubormasin
    if (e?.type === 'keydown' && e.cancelable) e.preventDefault();
    if (e?.type === 'pointerdown' || e?.type === 'touchstart') {
      const swallow = (ev) => { ev.preventDefault(); ev.stopPropagation(); };
      addEventListener('click', swallow, { capture: true, once: true });
      setTimeout(() => removeEventListener('click', swallow, { capture: true }), 500);
    }
    setOn(false);
    document.body.classList.remove('saving');
    cosmos.stopShow();
    stopTimer.current = setTimeout(() => { if (!onRef.current) cosmos.stop(); }, 900);
  };

  useIdle({ ms: idleMs, onIdle: start, onActive: stop });

  // Komponent yo'qolsa (chiqish) — tozalash
  useEffect(() => () => {
    clearTimeout(stopTimer.current);
    if (onRef.current) { document.body.classList.remove('saving'); cosmos.stopShow(); }
  }, []);

  const kid = on && 'absolute z-2'; // eski: body.saving .saver > * { position: absolute; z-index: 2 }

  return (
    <div
      className={cn(
        'fixed inset-0 z-88 pointer-events-none transition-opacity duration-1200 ease-smooth',
        'bg-[radial-gradient(900px_600px_at_50%_45%,#0a0c12,#030406_75%)]',
        on ? 'opacity-100' : 'opacity-0',
      )}
      aria-hidden="true"
    >
      <div className={cn('top-[7vh] inset-x-0 grid justify-items-center', kid)}>
        <b className="font-display text-[clamp(70px,12vw,170px)] font-extralight leading-[0.9] tracking-[-0.06em] tnum">{hm(now)}</b>
        <small className="mt-2.5 text-[14px] tracking-[0.2em] uppercase text-fg-2">{longDate(now)}</small>
      </div>
      <div className={cn('top-[7vh] right-[4vw] grid gap-1.5 text-right laptop:hidden', kid)}>
        {next ? (
          <>
            <span className={eyebrow}>{next.live ? 'Happening now' : 'Next class'}</span>
            <b className="font-display text-[22px] font-semibold leading-[normal] text-[hsl(var(--hue)_95%_72%)]" style={{ '--hue': next.hue }}>{next.name}</b>
            <small className="[font-size:smaller] text-fg-2">{next.time} · {daysLabel(next.days)}</small>
          </>
        ) : null}
      </div>
      <div
        className={cn(
          'absolute inset-x-0 bottom-[clamp(80px,13vh,140px)] z-7 px-5 text-center pointer-events-none transition-opacity duration-800',
          on ? 'opacity-100 z-2' : 'opacity-0',
        )}
      >
        <span className="font-sans text-[11px] font-semibold leading-none tracking-[0.32em] text-volt">
          {cap ? `${String(cap.idx + 1).padStart(2, '0')} / ${String(cap.total).padStart(2, '0')}` : ''}
        </span>
        <p className="mt-3.5 mb-0 font-display text-[clamp(21px,3.1vw,38px)] font-light leading-[1.22] tracking-[-0.02em]" key={cap?.k || 0}>
          {cap ? <Letters text={cap.text} /> : null}
        </p>
      </div>
      <div
        className={cn(
          'absolute left-1/2 bottom-[max(26px,env(safe-area-inset-bottom))] -translate-x-1/2 z-7 whitespace-nowrap opacity-80 transition-opacity duration-1000',
          'font-sans text-[10.5px] font-semibold leading-none tracking-[0.26em] uppercase text-fg-3',
          kid,
        )}
      >
        {isTouch() ? 'Tap the screen to continue' : 'Press any key to continue'}
      </div>
    </div>
  );
}
