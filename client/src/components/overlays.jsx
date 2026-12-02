// Ustki qatlamlar: toast, sheet (o'ng panel / pastdan chiqadigan oyna), tasdiqlash oynasi, popover menyu.
// Har qayerdan imperativ chaqiriladi (toast(...), openSheet(...)), <OverlayHost/> esa ularni chizadi.
import { useEffect, useLayoutEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Icon } from './ui.jsx';
import { btn, cn, iconBtn } from '../lib/cn.js';

let seq = 0;
let state = { toasts: [], sheets: [], dialogs: [], menu: null };
const subs = new Set();
const set = (patch) => { state = { ...state, ...patch }; subs.forEach((f) => f()); };
const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };

// ───────────── Toast ─────────────
export function toast(msg, { type = 'ok', sub = '', ms = 3600, action = null } = {}) {
  const id = ++seq;
  set({ toasts: [{ id, msg, type, sub, action, ms: action ? Math.max(ms, 6000) : ms }, ...state.toasts] });
  return id;
}
const dropToast = (id) => set({ toasts: state.toasts.filter((t) => t.id !== id) });

function Toast({ t }) {
  const [out, setOut] = useState(false);
  const kill = () => { setOut(true); setTimeout(() => dropToast(t.id), 320); };
  useEffect(() => { const tm = setTimeout(kill, t.ms); return () => clearTimeout(tm); }, []);
  const ic = t.type === 'err' ? 'alert' : t.type === 'info' ? 'bell' : 'check';
  return (
    <div
      className={cn(
        'pointer-events-auto flex items-center gap-3 py-2.5 pl-2.5 pr-3.5 rounded-[20px] bg-[rgb(24_27_36/0.94)] border border-white/13 glass',
        'shadow-[0_24px_50px_-16px_rgb(0_0_0/0.9)] text-sm cursor-pointer',
        out ? 'animate-toast-out' : 'animate-toast-in',
      )}
      onClick={(e) => { kill(); if (t.action && e.target.closest('[data-toast-act]')) t.action.onClick(); }}
    >
      <span
        className={cn(
          'size-8 flex-none rounded-[11px] grid place-items-center',
          t.type === 'err' ? 'text-absent bg-absent/14' : t.type === 'info' ? 'text-violet bg-violet/15' : 'text-volt bg-volt/13',
        )}
      >
        <Icon name={ic} size={17} sw={2.2} />
      </span>
      <div>
        <b className="font-semibold">{t.msg}</b>
        {t.sub ? <small className="block mt-0.5 text-fg-2 text-[12.5px]">{t.sub}</small> : null}
      </div>
      {t.action ? (
        <button data-toast-act className="ml-1.5 h-8 px-3 rounded-[10px] border border-line-2 bg-white/6 font-sans text-[13px] font-semibold cursor-pointer hover:bg-white/12">
          {t.action.label}
        </button>
      ) : null}
    </div>
  );
}

// ───────────── Sheet ─────────────
/**
 * openSheet({ title, sub, wide, cls, onClose, content })
 * wide — kengroq panel (600px); cls — qo'shimcha klasslar
 * content — React element yoki (sheet) => element. Ichida <SheetBody> va <SheetFoot> ishlatiladi.
 * Qaytaradi: { close(), update(patch) }
 */
export function openSheet({ title, sub = '', wide = false, cls = '', onClose, content }) {
  // Tez-tez bosilsa bir xil oyna ikki marta ochilmasin
  const open = state.sheets.find((s) => !s.closing && s.title === title && s.sub === sub);
  if (open) return open.api;
  const id = ++seq;
  const prevFocus = document.activeElement;
  const api = {
    id,
    close() {
      const sh = state.sheets.find((s) => s.id === id);
      if (!sh || sh.closing) return;
      set({ sheets: state.sheets.map((s) => (s.id === id ? { ...s, closing: true } : s)) });
      setTimeout(() => set({ sheets: state.sheets.filter((s) => s.id !== id) }), 450);
      onClose?.();
      prevFocus?.focus?.({ preventScroll: true });
    },
    update(patch) { set({ sheets: state.sheets.map((s) => (s.id === id ? { ...s, ...patch } : s)) }); },
  };
  set({ sheets: [...state.sheets, { id, title, sub, wide, cls, content, api, closing: false }] });
  return api;
}
export const SheetBody = ({ children, className = '' }) => (
  <div className={cn('flex-1 overflow-y-auto overscroll-contain px-[26px] pt-2 pb-[26px] mobile:px-5 mobile:pt-1 mobile:pb-[22px]', className)}>{children}</div>
);
/** Pastki tugmalar qatori. Mobil ekranda tugmalardagi matn (<span>) yashiriladi — `data-keep` bilan saqlanadi */
export const SheetFoot = ({ children }) => (
  <footer className="flex items-center gap-2.5 py-3.5 pr-[18px] pl-[22px] border-t border-line mobile:[&_button>span:not([data-keep])]:hidden mobile:[&_a>span:not([data-keep])]:hidden">
    {children}
  </footer>
);

const BACKDROP = 'fixed inset-0 bg-[rgb(2_3_5/0.62)] backdrop-blur-[5px] transition-opacity duration-350';

function Sheet({ s }) {
  const [open, setOpen] = useState(false);
  const ref = useRef(null);
  const drag = useRef(null);
  useEffect(() => { const r = requestAnimationFrame(() => setOpen(true)); return () => cancelAnimationFrame(r); }, []);
  const shown = open && !s.closing;
  const body = typeof s.content === 'function' ? s.content(s.api) : s.content;

  // pastga sudrab yopish (mobil)
  const onDown = (e) => { drag.current = e.clientY; e.currentTarget.setPointerCapture(e.pointerId); ref.current.style.transition = 'none'; };
  const onMove = (e) => { if (drag.current != null) ref.current.style.transform = `translateY(${Math.max(0, e.clientY - drag.current)}px)`; };
  const onUp = (e) => {
    ref.current.style.transition = '';
    ref.current.style.transform = '';
    if (drag.current != null && e.clientY - drag.current > 110) s.api.close();
    drag.current = null;
  };

  return (
    <>
      <div className={cn(BACKDROP, 'z-70', shown ? 'opacity-100' : 'opacity-0')} onClick={s.api.close} />
      <section
        ref={ref}
        className={cn(
          'fixed z-71 top-3 right-3 bottom-3 flex flex-col rounded-[30px] border border-white/10',
          'bg-[linear-gradient(180deg,#12151d,#0b0d12_60%)] shadow-[-40px_0_100px_-30px_rgb(0_0_0/0.9),inset_0_1px_0_rgb(255_255_255/0.07)]',
          'transition-transform duration-600 ease-spring-soft',
          s.wide ? 'w-[min(600px,calc(100vw-24px))]' : 'w-[min(520px,calc(100vw-24px))]',
          shown ? 'translate-none' : 'translate-x-[calc(100%+30px)]',
          // mobil: pastdan chiqadigan oyna
          'mobile:top-auto mobile:left-0 mobile:right-0 mobile:bottom-0 mobile:w-full mobile:max-h-[94dvh] mobile:rounded-t-[28px] mobile:rounded-b-none mobile:pb-[env(safe-area-inset-bottom)]',
          !shown && 'mobile:translate-x-0 mobile:translate-y-[105%]',
          s.cls,
        )}
        role="dialog"
        aria-modal="true"
        aria-label={s.title}
      >
        <div
          className="hidden mobile:block h-[26px] -mb-3.5 cursor-grab touch-none before:content-[''] before:block before:w-11 before:h-[5px] before:mx-auto before:mt-2.5 before:rounded-[5px] before:bg-white/20"
          onPointerDown={onDown}
          onPointerMove={onMove}
          onPointerUp={onUp}
        />
        <header className="flex items-start justify-between gap-3.5 pt-6 pr-[22px] pb-3.5 pl-[26px] mobile:pt-3.5 mobile:pr-4 mobile:pb-2.5 mobile:pl-5">
          <div>
            <h2 className="m-0 font-display text-[21px] font-semibold leading-[1.15] tracking-[-0.03em]">{s.title}</h2>
            {s.sub ? <p className="mt-1.5 text-fg-2 text-[13.5px]">{s.sub}</p> : null}
          </div>
          <button className={iconBtn()} onClick={s.api.close} aria-label="Close"><Icon name="x" size={20} /></button>
        </header>
        {body}
      </section>
    </>
  );
}

// ───────────── Tasdiqlash oynasi ─────────────
export function confirmDialog({ title, text = '', ok = 'Confirm', danger = false }) {
  return new Promise((resolve) => {
    const id = ++seq;
    set({ dialogs: [...state.dialogs, { id, title, text, ok, danger, resolve }] });
  });
}

function Dialog({ d }) {
  const [open, setOpen] = useState(false);
  const yes = useRef(null);
  const done = (v) => {
    setOpen(false);
    setTimeout(() => set({ dialogs: state.dialogs.filter((x) => x.id !== d.id) }), 300);
    d.resolve(v);
  };
  useEffect(() => {
    const r = requestAnimationFrame(() => setOpen(true));
    yes.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') { e.stopPropagation(); done(false); } };
    addEventListener('keydown', onKey, true);
    return () => { cancelAnimationFrame(r); removeEventListener('keydown', onKey, true); };
  }, []);
  return (
    <>
      <div className={cn(BACKDROP, 'z-74', open ? 'opacity-100' : 'opacity-0')} onClick={() => done(false)} />
      <div
        className={cn(
          'fixed z-75 left-1/2 top-1/2 w-[min(420px,calc(100vw-32px))] -translate-1/2 pt-7 px-[26px] pb-[22px] rounded-card text-center',
          'bg-[linear-gradient(180deg,#151923,#0d1016)] border border-white/12 shadow-[0_50px_100px_-30px_rgb(0_0_0/0.95)]',
          'transition-[opacity,scale] duration-300 [transition-timing-function:ease,var(--ease-spring)]',
          open ? 'opacity-100 scale-100' : 'opacity-0 scale-90',
        )}
        role="alertdialog"
        aria-modal="true"
      >
        <div className={cn('size-[54px] mx-auto mb-3.5 rounded-[18px] grid place-items-center', d.danger ? 'text-absent bg-absent/12' : 'text-volt bg-volt/10')}>
          <Icon name={d.danger ? 'alert' : 'sparkle'} size={22} />
        </div>
        <h3 className="m-0 font-display text-[19px] font-semibold leading-tight tracking-[-0.02em]">{d.title}</h3>
        {d.text ? <p className="mt-2.5 text-fg-2 text-sm">{d.text}</p> : null}
        <div className="flex gap-2.5 justify-center mt-[22px]">
          <button className={btn({}, 'flex-1')} onClick={() => done(false)}>Cancel</button>
          <button ref={yes} className={btn({ variant: d.danger ? 'danger' : 'primary' }, 'flex-1')} onClick={() => done(true)}>{d.ok}</button>
        </div>
      </div>
    </>
  );
}

// ───────────── Popover menyu ─────────────
/** items: [{ icon, label, danger, onClick } | '-'] */
export function popMenu(anchor, items) {
  set({ menu: { id: ++seq, anchor, items } });
}
const closeMenu = () => set({ menu: null });

function PopMenu({ m }) {
  const ref = useRef(null);
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const close = () => { setClosing(true); setTimeout(closeMenu, 200); };

  useLayoutEffect(() => {
    const el = ref.current;
    const r = m.anchor.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let top = r.bottom + 8;
    if (top + h > innerHeight - 10) top = r.top - h - 8;
    el.style.left = Math.min(innerWidth - w - 10, Math.max(10, r.right - w)) + 'px';
    el.style.top = top + 'px';
    const raf = requestAnimationFrame(() => setOpen(true));
    const outside = (e) => { if (!el.contains(e.target) && !m.anchor.contains(e.target)) close(); };
    addEventListener('pointerdown', outside, true);
    return () => { cancelAnimationFrame(raf); removeEventListener('pointerdown', outside, true); };
  }, []);

  return (
    <div
      ref={ref}
      className={cn(
        'fixed z-80 min-w-[230px] p-1.5 rounded-[18px] bg-[rgb(22_25_33/0.96)] border border-white/12 glass shadow-[0_30px_60px_-16px_rgb(0_0_0/0.9)]',
        'origin-top-right transition-[opacity,transform] duration-300 [transition-timing-function:ease,var(--ease-spring)]',
        open && !closing ? 'opacity-100' : 'opacity-0 -translate-y-1.5 scale-97',
      )}
      role="menu"
    >
      {m.items.map((it, i) => (it === '-' ? <hr key={i} className="border-0 h-px bg-line mx-1 my-[5px]" /> : (
        <button
          key={i}
          role="menuitem"
          className={cn(
            'flex items-center gap-[11px] w-full h-[42px] px-3 rounded-tile bg-transparent font-sans text-sm font-medium text-left cursor-pointer hover:bg-white/7',
            it.danger ? 'text-absent' : 'text-fg [&>svg]:text-fg-3',
          )}
          onClick={() => { close(); it.onClick?.(); }}
        >
          <Icon name={it.icon} size={17} /><span>{it.label}</span>
        </button>
      )))}
    </div>
  );
}

// ───────────── Host ─────────────
export function OverlayHost() {
  const s = useSyncExternalStore(subscribe, () => state);

  useEffect(() => {
    const onKey = (e) => {
      if (e.key !== 'Escape' || state.dialogs.length) return;
      if (state.menu) { closeMenu(); return; }
      const open = state.sheets.filter((x) => !x.closing);
      open[open.length - 1]?.api.close();
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  return (
    <>
      {s.sheets.map((sh) => <Sheet key={sh.id} s={sh} />)}
      {s.dialogs.map((d) => <Dialog key={d.id} d={d} />)}
      {s.menu ? <PopMenu key={s.menu.id} m={s.menu} /> : null}
      <div
        className="fixed top-[max(14px,env(safe-area-inset-top))] left-1/2 -translate-x-1/2 z-90 grid gap-2 justify-items-center pointer-events-none w-max max-w-[calc(100vw-24px)]"
        aria-live="polite"
      >{s.toasts.map((t) => <Toast key={t.id} t={t} />)}</div>
    </>
  );
}

/** Ochiq oyna (sheet yoki dialog) bormi — ekran saqlovchi uchun */
export const hasOpenOverlay = () => state.sheets.some((x) => !x.closing) || state.dialogs.length > 0;
/** Chiqishda barcha oynalarni yopish */
export function closeAllOverlays() {
  state.sheets.forEach((x) => x.api.close());
  set({ menu: null });
}
