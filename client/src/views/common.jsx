// Guruh bo'limlari uchun umumiy komponentlar: sana tasmasi, saqlash paneli
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { addDays, fmtDate, isoWeekday, MONTHS_S, parseISO, relDay, todayISO, WD_S } from '../lib/format.js';
import { Icon } from '../components/ui.jsx';
import { btn, cn, iconBtn } from '../lib/cn.js';

/**
 * Gorizontal sana tasmasi. Dars kunlari nuqta bilan, belgilangan kunlar yorqin.
 * props: date (ISO), days (hafta kunlari 1..7), marked (ISO sanalar massivi yoki Set), onPick(date)
 */
export function DateStrip({ date, days = [], marked = [], onPick }) {
  const today = todayISO();
  const strip = useRef(null);
  const markedSet = marked instanceof Set ? marked : new Set(marked);

  const list = [];
  for (let i = 34; i >= 0; i--) list.push(addDays(today, -i));
  if (date < list[0]) list.unshift(date);

  // Tanlangan kunni ko'rinadigan joyga keltirish
  useLayoutEffect(() => {
    const s = strip.current;
    const place = () => {
      const on = s?.querySelector('[aria-selected="true"]');
      if (!on || !s.clientWidth) return false;
      const target = on.offsetLeft - s.offsetLeft - s.clientWidth + on.offsetWidth * 2.5;
      s.style.scrollBehavior = 'auto';
      s.scrollLeft = Math.max(0, target);
      s.style.scrollBehavior = '';
      return true;
    };
    if (place()) return;
    const ro = new ResizeObserver(() => { if (place()) ro.disconnect(); });
    ro.observe(s);
    return () => ro.disconnect();
  }, [date]);

  const pick = (d) => { if (d && d !== date && d <= today) onPick(d); };
  const step = (dir) => {
    // keyingi/oldingi dars kuniga sakrash
    let d = date;
    for (let i = 0; i < 14; i++) {
      d = addDays(d, dir);
      if (d > today) return;
      if (!days.length || days.includes(isoWeekday(d))) break;
    }
    pick(d);
  };

  return (
    <>
      <div className="flex items-end justify-between gap-3 mb-2.5">
        <div className="flex items-baseline gap-2.5 flex-wrap">
          <b className="font-display text-[22px] font-semibold leading-[normal] tracking-[-0.03em]">{relDay(date)}</b>
          <span className="text-fg-2 text-[14px]">{fmtDate(date, { weekday: date === today || date === addDays(today, -1) })}</span>
        </div>
        <div className="flex gap-1">
          <button className={iconBtn('border-line')} onClick={() => step(-1)} aria-label="Previous class day"><Icon name="chevL" size={18} /></button>
          <button className={iconBtn('border-line')} onClick={() => step(1)} aria-label="Next class day" disabled={date >= today}><Icon name="chevR" size={18} /></button>
          <label className={iconBtn('border-line relative overflow-hidden')} aria-label="Pick a date">
            <Icon name="calendar" size={18} />
            <input className={CAL_INPUT} type="date" max={today} value={date} onChange={(e) => pick(e.target.value)} />
          </label>
        </div>
      </div>
      <div className={DSTRIP} role="listbox" ref={strip}>
        {list.map((d) => {
          const dt = parseISO(d);
          const lesson = days.includes(isoWeekday(d));
          const on = d === date;
          const m1 = dt.getDate() === 1;
          return (
            <button
              key={d}
              className={cn(DS, on ? DS_ON : DS_HOVER)}
              role="option"
              aria-selected={on}
              title={fmtDate(d)}
              onClick={() => pick(d)}
            >
              <small className={cn(DS_SMALL, on ? 'text-[#0b0d12]' : m1 ? 'text-violet' : d === today && 'text-volt')}>
                {m1 ? MONTHS_S[dt.getMonth()] : WD_S[dt.getDay()]}
              </small>
              <b className={cn(DS_NUM, on ? 'text-[#0b0d12]' : lesson ? 'text-fg' : 'text-fg-2')}>{dt.getDate()}</b>
              <i className={cn(DS_DOT, on ? 'bg-[#0b0d12]' : markedSet.has(d) ? DS_DOT_MARKED : lesson && 'bg-[hsl(var(--hue)_90%_65%/0.55)]')} />
            </button>
          );
        })}
      </div>
    </>
  );
}

// Sana tasmasi klasslari
const CAL_INPUT = cn(
  'absolute inset-0 opacity-0 cursor-pointer',
  '[&::-webkit-calendar-picker-indicator]:absolute [&::-webkit-calendar-picker-indicator]:inset-0 [&::-webkit-calendar-picker-indicator]:w-full',
  '[&::-webkit-calendar-picker-indicator]:h-full [&::-webkit-calendar-picker-indicator]:opacity-0 [&::-webkit-calendar-picker-indicator]:cursor-pointer',
);
const DSTRIP = cn(
  'flex gap-1.5 overflow-x-auto px-0.5 pt-0.5 pb-2 scroll-smooth no-scrollbar',
  '[-webkit-mask-image:linear-gradient(90deg,transparent,#000_40px)] [mask-image:linear-gradient(90deg,transparent,#000_40px)]',
);
const DS = cn(
  'relative flex-none w-[52px] h-[70px] px-1.5 py-px grid place-items-center content-center gap-[3px] rounded-[17px]',
  'border border-line bg-white/2 text-fg-3 cursor-pointer',
  '[transition:background_0.25s,border-color_0.25s,transform_0.3s_var(--ease-spring),color_0.25s]',
);
const DS_HOVER = 'hover:border-line-2 hover:text-fg-2 hover:[transform:translateY(-2px)]';
const DS_ON = 'bg-fg border-transparent text-[#0b0d12] [transform:translateY(-2px)] shadow-[0_12px_26px_-12px_rgb(255_255_255/0.5)]';
const DS_SMALL = 'font-sans text-[10px] font-semibold leading-none tracking-[0.1em] uppercase';
const DS_NUM = 'font-display text-[17px] font-semibold leading-none';
const DS_DOT = 'w-[5px] h-[5px] rounded-full bg-transparent mt-0.5';
const DS_DOT_MARKED = 'bg-present shadow-[0_0_6px_var(--color-present)]';

/**
 * Pastdan chiqadigan "Saqlash" paneli (body ichiga chiziladi).
 * props: show, title, sub (React node), busy, onSave(e), onReset()
 */
export function SaveBar({ show, title, sub = '', busy = false, onSave, onReset, saveRef }) {
  const [mounted, setMounted] = useState(false);
  const [vis, setVis] = useState(false);
  useEffect(() => { setMounted(true); }, []);
  useEffect(() => {
    const r = requestAnimationFrame(() => setVis(show));
    return () => cancelAnimationFrame(r);
  }, [show, mounted]);
  if (!mounted) return null;
  return createPortal(
    <div className={cn(SAVEBAR, vis ? 'translate-y-0 opacity-100 pointer-events-auto' : 'translate-y-10 opacity-0 pointer-events-none')} data-savebar={vis ? 'show' : 'hide'} role="region" aria-label="Save">
      <div className="grid gap-0.5 mr-1.5 min-w-0 mobile:flex-1">
        <b className="font-sans text-[14px] font-semibold leading-[normal]">{title}</b>
        <span className={SB_SUB}>{sub}</span>
      </div>
      <button className={btn({ variant: 'ghost' }, 'mobile:hidden')} data-sb-reset onClick={onReset}>Cancel</button>
      <button className={btn({ variant: 'primary' }, busy && 'opacity-60 disabled:opacity-60')} data-sb-save ref={saveRef} disabled={busy} onClick={onSave}>
        <Icon name="check" size={18} sw={2.4} /><span>Save</span>
      </button>
    </div>,
    document.body,
  );
}

// Saqlash paneli klasslari
const SAVEBAR = cn(
  'fixed left-1/2 -translate-x-1/2 z-45 flex items-center gap-2.5 w-max max-w-[calc(100vw-20px)] py-2 pr-2 pl-5 rounded-[24px]',
  'bottom-[calc(var(--dock-h)_+_34px_+_env(safe-area-inset-bottom))] bg-[rgb(22_25_33/0.92)] border border-white/14',
  'backdrop-blur-[20px] backdrop-saturate-[1.6] shadow-[0_24px_60px_-12px_rgb(0_0_0/0.85),0_0_0_1px_rgb(212_255_63/0.06)]',
  '[transition:translate_0.55s_var(--ease-spring-soft),opacity_0.3s]',
  'mobile:w-[calc(100vw-20px)] mobile:pl-4 mobile:bottom-[calc(var(--dock-h)_+_22px_+_env(safe-area-inset-bottom))]',
);
const SB_SUB = cn(
  'flex items-center gap-[5px] text-[12.5px] text-late whitespace-nowrap overflow-hidden text-ellipsis empty:hidden',
  '[&_em]:not-italic [&_em]:text-fg-3',
);
