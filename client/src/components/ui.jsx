// Umumiy React komponentlar (Tailwind): ikon, logo, avatar, segment, telefon maydoni, bo'sh holat, skeleton, sonlar animatsiyasi
import { useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { ICONS } from '../lib/icons.js';
import { hashStr, initials, moneyDigits, phoneMask, reducedMotion, thousands } from '../lib/format.js';
import { toast } from './overlays.jsx';
import { cn, inp } from '../lib/cn.js';

export function Icon({ name, size = 20, sw = 1.8, className = '' }) {
  return (
    <svg
      className={cn('block flex-none', className)}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={sw}
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: ICONS[name] || '' }}
    />
  );
}

/** Brend belgisi: yashil nishon ichida «1» (The One). Favicon (client/public/favicon.svg) va bot rasmi
 *  (assets/bot-avatar.png) bilan bir xil shakl. */
export function Logo({ className = '' }) {
  const id = 'logo' + useId().replace(/[^a-zA-Z0-9_-]/g, ''); // url(#…) uchun xavfsiz id
  return (
    <svg className={cn('size-[30px] flex-none overflow-visible drop-shadow-[0_0_12px_rgb(212_255_63/0.3)]', className)} viewBox="0 0 64 64" aria-hidden="true">
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#e6ff7a" />
          <stop offset="1" stopColor="#b8f000" />
        </linearGradient>
      </defs>
      <rect x="4" y="4" width="56" height="56" rx="17" fill={`url(#${id})`} />
      <path d="M35.5 15.5h5.5a1 1 0 0 1 1 1V47.5a1 1 0 0 1-1 1h-6.5a1 1 0 0 1-1-1V25.2l-6.1 4.1a1 1 0 0 1-1.5-.5l-1.6-4.6a1 1 0 0 1 .4-1.2l9.6-7.2a1 1 0 0 1 .6-.3z" fill="#0a0d02" />
      <circle cx="48.5" cy="15.5" r="3.6" fill="#0a0d02" />
    </svg>
  );
}

const AVA_SIZE = { xs: 22, sm: 36, md: 44, lg: 64, xl: 96 };

/** Ism asosida rangli avatar. size: xs | sm | md | lg | xl (yoki px son) */
export function Avatar({ name, size = 'md', className = '' }) {
  const h = hashStr(name);
  const h1 = h % 360;
  const h2 = (h1 + 50 + ((h >> 9) % 90)) % 360;
  const px = typeof size === 'number' ? size : AVA_SIZE[size] || 44;
  return (
    <span
      className={cn(
        'flex-none grid place-items-center size-(--s) text-white font-display font-semibold leading-none text-[calc(var(--s)*0.32)] tracking-[0.02em]',
        'text-shadow-[0_1px_3px_rgb(0_0_0/0.35)] shadow-[inset_0_1px_0_rgb(255_255_255/0.3),inset_0_-10px_18px_rgb(0_0_0/0.25),0_6px_16px_-8px_hsl(var(--h1)_80%_40%/0.8)]',
        'bg-[radial-gradient(circle_at_28%_22%,hsl(var(--h1)_95%_78%/0.95),transparent_55%),linear-gradient(140deg,hsl(var(--h1)_70%_48%),hsl(var(--h2)_75%_32%))]',
        size === 'xl' ? 'rounded-[32%]' : 'rounded-[34%]',
        className,
      )}
      style={{ '--h1': h1, '--h2': h2, '--s': `${px}px` }}
      aria-hidden="true"
    >
      {initials(name)}
    </span>
  );
}

/**
 * Sirpanuvchi tanlagich. options: [[value, label], ...]
 * full — butun kenglikda; size: 'md' | 'sm'; readOnly — faqat ko'rish uchun
 */
export function Segment({ value, options, onChange, className = '', disabled = false, full = false, size = 'md', readOnly = false, ...rest }) {
  const box = useRef(null);
  const thumb = useRef(null);
  const first = useRef(true);

  const place = (instant) => {
    const b = box.current;
    const t = thumb.current;
    if (!b || !t) return;
    const on = b.querySelector('button[aria-pressed="true"]');
    if (!on) { t.style.opacity = 0; return; }
    if (instant) t.style.transition = 'none';
    t.style.opacity = 1;
    t.style.left = on.offsetLeft + 'px';
    t.style.width = on.offsetWidth + 'px';
    if (instant) requestAnimationFrame(() => { if (thumb.current) thumb.current.style.transition = ''; });
  };

  useLayoutEffect(() => {
    place(first.current);
    first.current = false;
  }, [value]);

  useEffect(() => {
    const ro = new ResizeObserver(() => place(true));
    ro.observe(box.current);
    return () => ro.disconnect();
  }, []);

  return (
    <div
      className={cn(
        'relative isolate inline-flex gap-0.5 p-1 rounded-full border border-line bg-white/[0.035]',
        full && 'flex w-full',
        readOnly && 'pointer-events-none opacity-75',
        className,
      )}
      ref={box}
      {...rest}
    >
      {options.map(([v, l]) => (
        <button
          type="button"
          key={String(v)}
          data-v={v}
          aria-pressed={String(v) === String(value)}
          disabled={disabled}
          onClick={() => { if (String(v) !== String(value)) onChange?.(v); }}
          className={cn(
            'relative z-1 inline-flex items-center justify-center gap-[7px] rounded-full bg-transparent text-fg-2 font-sans font-semibold leading-none whitespace-nowrap cursor-pointer',
            'transition-colors duration-250 hover:text-fg aria-pressed:text-volt-ink aria-pressed:hover:text-volt-ink',
            size === 'sm' ? 'h-[30px] px-3 text-[12.5px]' : 'h-[34px] px-[15px] text-[13px]',
            full && 'flex-1',
          )}
        >
          {l}
        </button>
      ))}
      <span
        ref={thumb}
        className="absolute z-0 top-1 bottom-1 left-1 w-0 rounded-full bg-volt shadow-[0_6px_22px_-8px_rgb(212_255_63/0.7)] transition-[left,width,opacity] duration-450 ease-spring-soft"
      />
    </div>
  );
}

/** +998 telefon maydoni. value — kiritilgan matn (raqamlar), onChange(matn) */
export function PhoneInput({ value, onChange, name, placeholder = '90 123 45 67', inputRef }) {
  return (
    <div className="flex items-stretch">
      <span className="grid place-items-center pl-[15px] pr-3 border border-r-0 border-line rounded-l-field bg-white/5 text-fg-2 font-sans text-sm font-semibold tnum">
        +998
      </span>
      <input
        ref={inputRef}
        className={inp('rounded-l-none rounded-r-field tnum tracking-[0.02em]')}
        name={name}
        inputMode="tel"
        autoComplete="off"
        placeholder={placeholder}
        value={phoneMask(value)}
        onChange={(e) => onChange(phoneMask(e.target.value))}
      />
    </div>
  );
}

/**
 * So'm maydoni: yozish paytida minglar bo'shliq bilan ajratiladi ("1 250 000"), faqat raqamlar.
 * value — son yoki '' (bo'sh); onChange(son | '')
 */
export function MoneyInput({ value, onChange, inputRef, placeholder = '0', className = '', ...rest }) {
  const own = useRef(null);
  const ref = inputRef || own;
  const caret = useRef(null); // kursordan oldingi raqamlar soni — formatlashdan keyin kursor joyida qolsin
  useLayoutEffect(() => {
    const el = ref.current;
    if (caret.current == null || !el || document.activeElement !== el) return;
    let left = caret.current;
    let i = 0;
    while (i < el.value.length && left > 0) { if (/\d/.test(el.value[i])) left--; i++; }
    el.setSelectionRange(i, i);
    caret.current = null;
  });
  const shown = value === '' || value == null ? '' : thousands(value);
  return (
    <div className="relative">
      <input
        ref={ref}
        className={inp('pr-[62px] tnum tracking-[0.01em]', className)}
        inputMode="numeric"
        autoComplete="off"
        placeholder={placeholder}
        value={shown}
        onChange={(e) => {
          const el = e.target;
          caret.current = el.value.slice(0, el.selectionStart ?? el.value.length).replace(/\D/g, '').replace(/^0+(?=\d)/, '').length;
          const d = moneyDigits(el.value);
          onChange(d === '' ? '' : Number(d));
        }}
        {...rest}
      />
      <span className="absolute right-[15px] top-1/2 -translate-y-1/2 text-fg-3 text-[13px] font-semibold pointer-events-none">so'm</span>
    </div>
  );
}

export function EmptyState({ title, text = '', action = null }) {
  return (
    <div className="grid justify-items-center text-center gap-1.5 px-5 py-[54px] rounded-card border border-dashed border-line">
      <div className="relative size-24">
        <i className="absolute inset-0 rounded-full border border-white/10" />
        <i className="absolute inset-4 rounded-full border border-violet/30" />
        <i className="absolute -inset-3.5 rounded-full border border-dashed border-volt/20 animate-[spin_20s_linear_infinite]" />
        <b className="absolute left-1/2 top-1/2 size-3 -m-1.5 rounded-full bg-white shadow-[0_0_20px_var(--color-volt),0_0_50px_rgb(212_255_63/0.5)] animate-[breathe_3s_ease-in-out_infinite]" />
      </div>
      <h3 className="mt-3.5 font-display text-[19px] font-semibold tracking-[-0.02em]">{title}</h3>
      {text ? <p className="mt-1.5 mb-3.5 max-w-[440px] text-fg-2">{text}</p> : null}
      {action}
    </div>
  );
}

export function Skeleton({ rows = 5 }) {
  return (
    <div className="grid gap-2">
      {Array.from({ length: rows }, (_, i) => (
        <div
          key={i}
          className="h-16 rounded-panel bg-[linear-gradient(90deg,rgb(255_255_255/0.03)_30%,rgb(255_255_255/0.07)_50%,rgb(255_255_255/0.03)_70%)] bg-size-[300%_100%] animate-shimmer"
          style={{ animationDelay: `${i * 70}ms` }}
        />
      ))}
    </div>
  );
}

/** Sonni 0 dan qiymatgacha "sanab" ko'rsatish */
export function CountUp({ to, ms = 900, dec = 0, suffix = '' }) {
  const [v, setV] = useState(() => (reducedMotion() ? to : 0));
  useEffect(() => {
    if (to == null || Number.isNaN(to)) return;
    if (reducedMotion()) { setV(to); return; }
    const t0 = performance.now();
    let raf;
    const tick = (t) => {
      const p = Math.min(1, (t - t0) / ms);
      setV(to * (1 - Math.pow(1 - p, 4)));
      if (p < 1) raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [to, ms]);
  if (to == null || Number.isNaN(to)) return '—';
  return (Number(v) || 0).toFixed(dec) + suffix;
}

/**
 * Harflar birin-ketin paydo bo'ladigan matn.
 * delay — birinchi harf kechikishi (ms), step — harflar orasidagi qadam (ms), play — animatsiya yoqilganmi
 */
export function Letters({ text, delay = 550, step = 26, play = true }) {
  let i = 0;
  const words = String(text || '').split(' ');
  return words.map((w, wi) => (
    <span key={wi}>
      <span className="inline-block whitespace-nowrap">
        {[...w].map((ch) => {
          const k = i++;
          return (
            <span
              key={k}
              className={cn('inline-block opacity-0 translate-y-[14px] blur-[8px]', play && 'animate-[letter-in_0.88s_var(--ease-smooth)_forwards]')}
              style={{ animationDelay: `${delay + k * step}ms` }}
            >
              {ch}
            </span>
          );
        })}
      </span>
      {wi < words.length - 1 ? ' ' : ''}
    </span>
  ));
}

// ───────────── Effektlar ─────────────

/** Elementdan uchqunlar sachrashi (muvaffaqiyat) */
export function sparks(target, color = 'var(--volt)') {
  if (!target || reducedMotion()) return;
  const r = target.getBoundingClientRect();
  const cx = r.left + r.width / 2;
  const cy = r.top + r.height / 2;
  for (let i = 0; i < 14; i++) {
    const s = document.createElement('i');
    s.className = 'fixed z-95 size-1.5 -m-[3px] rounded-full pointer-events-none shadow-[0_0_8px_currentColor] animate-spark';
    const a = (i / 14) * Math.PI * 2 + Math.random() * 0.4;
    const d = 40 + Math.random() * 50;
    s.style.cssText = `left:${cx}px;top:${cy}px;--dx:${Math.cos(a) * d}px;--dy:${Math.sin(a) * d}px;background:${color};color:${color}`;
    document.body.append(s);
    setTimeout(() => s.remove(), 800);
  }
}

export async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
  } catch {
    const ta = document.createElement('textarea');
    ta.style.cssText = 'position:fixed;opacity:0';
    ta.value = text;
    document.body.append(ta);
    ta.select();
    document.execCommand('copy');
    ta.remove();
  }
  toast('Copied', { sub: text.length > 46 ? text.slice(0, 46) + '…' : text, ms: 2200 });
}

export function shareTelegram(url, text) {
  window.open(`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(text)}`, '_blank', 'noopener');
}
