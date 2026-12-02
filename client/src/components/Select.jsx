// Dizaynga mos ochiladigan ro'yxatlar (brauzerning oq <select> / <datalist> oynalari o'rniga).
//  • <Select>  — qiymat tanlash (klaviatura: ↑ ↓ Enter Esc, harf bilan qidirish)
//  • <Suggest> — erkin matn + takliflar ro'yxati (masalan, guruh darajasi)
// Ro'yxat document.body'ga (portal) chiziladi — oyna (sheet) ichidagi scroll uni kesib qo'ymaydi.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { cn, inp } from '../lib/cn.js';
import { Icon } from './ui.jsx';

const PANEL = cn(
  'fixed z-85 p-1.5 overflow-y-auto overscroll-contain no-scrollbar rounded-[18px]',
  'bg-[rgb(20_23_31/0.97)] border border-white/12 glass shadow-[0_30px_60px_-16px_rgb(0_0_0/0.9)]',
  'transition-[opacity,transform] duration-200 [transition-timing-function:ease,var(--ease-spring)]',
);
const OPT = cn(
  'flex items-center gap-2.5 w-full min-h-[42px] px-3 py-2 rounded-tile text-left cursor-pointer',
  'font-sans text-[14.5px] font-medium text-fg-2 transition-colors duration-150',
);
const GROUP_HEAD = 'px-3 pt-2.5 pb-1.5 font-sans text-[10.5px] font-semibold tracking-[0.14em] uppercase text-fg-3';

/** Ro'yxat joylashuvi: trigger ostida (joy bo'lmasa — ustida), kengligi trigger bilan bir xil */
function usePlacement(open, anchorRef, panelRef, deps = []) {
  const [pos, setPos] = useState(null);
  useLayoutEffect(() => {
    if (!open) { setPos(null); return; }
    const place = () => {
      const a = anchorRef.current?.getBoundingClientRect();
      const p = panelRef.current;
      if (!a || !p) return;
      const below = innerHeight - a.bottom - 12;
      const above = a.top - 12;
      const want = Math.min(p.scrollHeight, 300);
      const up = below < Math.min(want, 180) && above > below;
      const maxH = Math.max(120, Math.min(300, up ? above - 8 : below - 8));
      const width = Math.max(a.width, 180);
      setPos({
        left: Math.min(innerWidth - width - 10, Math.max(10, a.left)),
        top: up ? undefined : a.bottom + 6,
        bottom: up ? innerHeight - a.top + 6 : undefined,
        width,
        maxHeight: maxH,
        up,
      });
    };
    place();
    addEventListener('resize', place);
    addEventListener('scroll', place, true);
    return () => { removeEventListener('resize', place); removeEventListener('scroll', place, true); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, ...deps]);
  return pos;
}

/** Tashqariga bosilganda yopish */
function useOutside(open, refs, onClose) {
  useEffect(() => {
    if (!open) return;
    const h = (e) => { if (!refs.some((r) => r.current?.contains(e.target))) onClose(); };
    addEventListener('pointerdown', h, true);
    return () => removeEventListener('pointerdown', h, true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);
}

function Panel({ panelRef, pos, id, children, label }) {
  return createPortal(
    <div
      ref={panelRef}
      id={id}
      role="listbox"
      aria-label={label}
      className={cn(PANEL, pos ? 'opacity-100' : 'opacity-0 scale-97', pos?.up ? 'origin-bottom' : 'origin-top')}
      style={pos ? { left: pos.left, top: pos.top, bottom: pos.bottom, width: pos.width, maxHeight: pos.maxHeight } : { left: -9999, top: 0 }}
      onMouseDown={(e) => e.preventDefault() /* fokus trigger/input'da qolsin */}
    >
      {children}
    </div>,
    document.body,
  );
}

function OptionRow({ o, active, selected, onPick, onHover, idx }) {
  return (
    <div
      role="option"
      aria-selected={selected}
      data-idx={idx}
      className={cn(OPT, active && 'bg-white/7 text-fg', selected && 'text-volt')}
      onMouseEnter={onHover}
      onClick={onPick}
    >
      {o.icon ? <Icon name={o.icon} size={16} className="text-fg-3" /> : null}
      <span className="flex-1 min-w-0 truncate">{o.label}</span>
      {o.hint != null ? <small className="text-[12px] text-fg-3 tnum">{o.hint}</small> : null}
      {selected ? <Icon name="check" size={16} sw={2.4} className="text-volt" /> : null}
    </div>
  );
}

/**
 * options: [{ value, label, hint?, group?, icon? }] — `group` bo'yicha sarlavhalar bilan ajratiladi.
 * onChange(value) — tanlangan option.value (turi o'zgarmaydi).
 */
export function Select({ value, options, onChange, placeholder = 'Select…', className = '', disabled = false, 'aria-label': ariaLabel, ...rest }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const btnRef = useRef(null);
  const panelRef = useRef(null);
  const listId = useId();
  const typed = useRef({ s: '', t: 0 });
  const selIdx = options.findIndex((o) => String(o.value) === String(value));
  const cur = options[selIdx];
  const pos = usePlacement(open, btnRef, panelRef, [options.length]);
  useOutside(open, [btnRef, panelRef], () => setOpen(false));

  const show = () => { if (disabled) return; setActive(selIdx >= 0 ? selIdx : 0); setOpen(true); };
  const pick = (i) => {
    const o = options[i];
    if (!o) return;
    setOpen(false);
    btnRef.current?.focus();
    if (String(o.value) !== String(value)) onChange?.(o.value);
  };

  // Faol qatorni ko'rinadigan qilish
  useEffect(() => {
    if (!open || active < 0) return;
    panelRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [open, active, pos]);

  const onKey = (e) => {
    if (disabled) return;
    if (!open) {
      if (['ArrowDown', 'ArrowUp', 'Enter', ' '].includes(e.key)) { e.preventDefault(); show(); }
      return;
    }
    if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setOpen(false); return; }
    if (e.key === 'Tab') { setOpen(false); return; }
    if (e.key === 'ArrowDown') { e.preventDefault(); setActive((a) => Math.min(options.length - 1, a + 1)); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); return; }
    if (e.key === 'Home') { e.preventDefault(); setActive(0); return; }
    if (e.key === 'End') { e.preventDefault(); setActive(options.length - 1); return; }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); pick(active); return; }
    if (e.key.length === 1) { // harf bilan qidirish
      const now = Date.now();
      typed.current = { s: (now - typed.current.t < 700 ? typed.current.s : '') + e.key.toLowerCase(), t: now };
      const i = options.findIndex((o) => String(o.label).toLowerCase().startsWith(typed.current.s));
      if (i >= 0) setActive(i);
    }
  };

  let lastGroup;
  return (
    <>
      <button
        ref={btnRef}
        type="button"
        role="combobox"
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={listId}
        aria-label={ariaLabel}
        disabled={disabled}
        className={cn(inp('flex items-center gap-2 text-left cursor-pointer select-none'), open && 'border-volt/65 bg-volt/[0.035] shadow-[0_0_0_4px_rgb(212_255_63/0.1)]', className)}
        onClick={() => (open ? setOpen(false) : show())}
        onKeyDown={onKey}
        {...rest}
      >
        <span className={cn('flex-1 min-w-0 truncate', !cur && 'text-fg-3 font-normal')}>{cur ? cur.label : placeholder}</span>
        {cur?.hint != null ? <small className="text-[12px] font-medium text-fg-3 tnum">{cur.hint}</small> : null}
        <Icon name="chevD" size={17} sw={2} className={cn('flex-none text-fg-3 transition-transform duration-300 ease-spring', open && 'rotate-180 text-volt')} />
      </button>
      {open ? (
        <Panel panelRef={panelRef} pos={pos} id={listId} label={ariaLabel}>
          {options.length ? options.map((o, i) => {
            const head = o.group && o.group !== lastGroup ? <div key={'g' + i} className={GROUP_HEAD}>{o.group}</div> : null;
            lastGroup = o.group;
            return [head, <OptionRow key={String(o.value)} o={o} idx={i} active={i === active} selected={i === selIdx} onHover={() => setActive(i)} onPick={() => pick(i)} />];
          }) : <div className="px-3 py-3 text-[13.5px] text-fg-3">Nothing to choose</div>}
        </Panel>
      ) : null}
    </>
  );
}

/** Erkin matn + takliflar. options: ['Beginner', …]. onChange(text) */
export function Suggest({ value, options, onChange, placeholder = '', className = '', maxLength = 60, ...rest }) {
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const inRef = useRef(null);
  const panelRef = useRef(null);
  const listId = useId();
  const q = String(value || '').trim().toLowerCase();
  const list = useMemo(() => {
    // Qiymat aynan bir taklifga teng bo'lsa — hammasini ko'rsatamiz (boshqasini tanlash oson bo'lsin)
    if (!q || options.some((o) => o.toLowerCase() === q)) return options;
    return options.filter((o) => o.toLowerCase().includes(q));
  }, [q, options]);
  const shown = open && list.length > 0;
  const pos = usePlacement(shown, inRef, panelRef, [list.length]);
  useOutside(shown, [inRef, panelRef], () => setOpen(false));

  const pick = (s) => { onChange?.(s); setOpen(false); inRef.current?.focus(); };
  useEffect(() => { setActive(-1); }, [q]);
  useEffect(() => {
    if (!shown || active < 0) return;
    panelRef.current?.querySelector(`[data-idx="${active}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [shown, active]);

  const onKey = (e) => {
    if (e.key === 'ArrowDown') { e.preventDefault(); if (!open) setOpen(true); else setActive((a) => Math.min(list.length - 1, a + 1)); return; }
    if (e.key === 'ArrowUp') { e.preventDefault(); setActive((a) => Math.max(0, a - 1)); return; }
    if (e.key === 'Enter' && shown && active >= 0) { e.preventDefault(); pick(list[active]); return; }
    if (e.key === 'Escape' && shown) { e.preventDefault(); e.stopPropagation(); setOpen(false); }
    if (e.key === 'Tab') setOpen(false);
  };

  return (
    <>
      <div className="relative">
        <input
          ref={inRef}
          className={cn(inp('pr-11'), className)}
          value={value}
          placeholder={placeholder}
          maxLength={maxLength}
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={shown}
          aria-controls={listId}
          autoComplete="off"
          onChange={(e) => { onChange?.(e.target.value); setOpen(true); }}
          onFocus={() => setOpen(true)}
          onClick={() => setOpen(true)}
          onKeyDown={onKey}
          {...rest}
        />
        <button
          type="button"
          tabIndex={-1}
          aria-label="Show suggestions"
          className="absolute right-1.5 top-1/2 -translate-y-1/2 size-9 grid place-items-center rounded-[11px] text-fg-3 cursor-pointer hover:text-fg hover:bg-white/6"
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => { setOpen((o) => !o); inRef.current?.focus(); }}
        >
          <Icon name="chevD" size={17} sw={2} className={cn('transition-transform duration-300 ease-spring', shown && 'rotate-180 text-volt')} />
        </button>
      </div>
      {shown ? (
        <Panel panelRef={panelRef} pos={pos} id={listId}>
          {list.map((s, i) => (
            <OptionRow
              key={s}
              o={{ label: s }}
              idx={i}
              active={i === active}
              selected={s.toLowerCase() === q}
              onHover={() => setActive(i)}
              onPick={() => pick(s)}
            />
          ))}
        </Panel>
      ) : null}
    </>
  );
}
