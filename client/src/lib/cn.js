// Klass yordamchilari va umumiy "retseptlar" (tugma, maydon, chip...).
// Tailwind ushbu fayldagi satrlarni ham skanerlaydi — klasslarni to'liq yozing, bo'laklab yig'mang.
import { clsx } from 'clsx';
import { extendTailwindMerge } from 'tailwind-merge';

const twMerge = extendTailwindMerge({
  extend: {
    theme: {
      color: ['bg', 'bg-2', 'panel', 'panel-2', 'line', 'line-2', 'fg', 'fg-2', 'fg-3', 'volt', 'volt-ink', 'violet', 'cyan', 'present', 'late', 'absent', 'excused', 'tg', 'tg-2'],
      radius: ['card', 'panel', 'field', 'tile'],
      font: ['display'],
    },
  },
});

/** Klasslarni birlashtiradi; ziddiyatli Tailwind klasslarida oxirgisi g'olib */
export const cn = (...args) => twMerge(clsx(args));

// ───────────── Tugmalar ─────────────
const BTN_BASE =
  'relative inline-flex items-center justify-center gap-2 h-11 px-[18px] rounded-full border border-line-2 bg-white/4 text-fg ' +
  'font-sans text-sm font-semibold leading-none no-underline whitespace-nowrap cursor-pointer select-none ' +
  'transition-[transform,background-color,border-color,box-shadow,opacity,color] duration-200 [transition-timing-function:var(--ease-spring),ease,ease,ease,ease,ease] ' +
  'hover:bg-white/8 hover:border-white/24 active:scale-96 disabled:opacity-40 disabled:pointer-events-none';

const BTN_VARIANT = {
  default: '',
  primary:
    'bg-volt text-volt-ink border-transparent shadow-[0_10px_30px_-12px_rgb(212_255_63/0.65),inset_0_1px_0_rgb(255_255_255/0.5)] ' +
    'hover:bg-[#e2ff70] hover:border-transparent hover:shadow-[0_0_0_6px_rgb(212_255_63/0.12),0_14px_40px_-10px_rgb(212_255_63/0.75),inset_0_1px_0_rgb(255_255_255/0.6)]',
  ghost: 'bg-transparent border-transparent text-fg-2 hover:text-fg hover:bg-white/6 hover:border-transparent',
  danger: 'bg-absent border-transparent text-[#1d0207] hover:bg-[#ff6b84] hover:border-transparent',
  tg: 'bg-tg/14 border-tg/35 text-tg-2 hover:bg-tg/24 hover:border-tg/55',
};
const BTN_SIZE = {
  sm: 'h-[34px] px-[13px] text-[13px] gap-1.5',
  md: '',
  lg: 'h-[54px] px-[26px] text-[15px]',
};

/** btn({ variant: 'default'|'primary'|'ghost'|'danger'|'tg', size: 'sm'|'md'|'lg' }, ...qo'shimcha) */
export const btn = ({ variant = 'default', size = 'md' } = {}, ...extra) =>
  cn(BTN_BASE, BTN_VARIANT[variant], BTN_SIZE[size], ...extra);

/** Faqat ikonli kvadrat tugma */
export const iconBtn = (...extra) =>
  cn(
    'size-10 flex-none grid place-items-center rounded-[13px] border border-transparent bg-transparent text-fg-2 cursor-pointer',
    'transition-[background-color,color,transform] duration-200 ease-spring hover:bg-white/7 hover:text-fg active:scale-92 disabled:opacity-30 disabled:pointer-events-none',
    ...extra,
  );

/** Xavfli amal matni (menyu, ghost tugma) */
export const dangerText = '!text-absent';

// ───────────── Formalar ─────────────
/** Matn maydoni (input / textarea / select). select uchun `select-arrow` qo'shing */
export const inp = (...extra) =>
  cn(
    'w-full h-12 px-[15px] rounded-field border border-line bg-white/[0.035] text-fg font-sans text-[15px] font-medium outline-none',
    'transition-[border-color,background-color,box-shadow] duration-200 hover:border-line-2',
    'focus:border-volt/65 focus:bg-volt/[0.035] focus:shadow-[0_0_0_4px_rgb(212_255_63/0.1)] placeholder:text-fg-3 disabled:opacity-55',
    ...extra,
  );
/** Ko'p qatorli maydon */
export const textarea = (...extra) => inp('h-auto min-h-[84px] py-3 resize-y leading-[1.55]', ...extra);
/** Tanlash ro'yxati */
export const select = (...extra) => inp('select-arrow', ...extra);

/** Forma ustuni: `<label className={field}>` */
export const field = 'grid gap-2 min-w-0';
/** Maydon sarlavhasi (kichik, katta harflar) */
export const fieldLabel = 'font-sans text-[11px] font-semibold leading-none tracking-[0.12em] uppercase text-fg-3';
/** Forma: maydonlar orasida 18px */
export const form = 'grid gap-[18px]';
/** Ikki ustunli qator (mobil — bitta) */
export const fieldRow = 'grid grid-cols-2 gap-3.5 mobile:grid-cols-1';
/** Kichik yordamchi matn */
export const hint = 'flex items-center gap-1.5 text-[12.5px] text-fg-3 m-0';
/** Forma xatosi (bo'sh bo'lsa yashirinadi) */
export const formErr = 'min-h-[18px] text-absent text-[13.5px] font-medium empty:hidden';
/** Bo'lim ajratgichi: matn + chiziq */
export const fieldSep =
  "flex items-center gap-3 text-fg-2 font-sans text-[13px] font-semibold mt-1 after:content-[''] after:flex-1 after:h-px after:bg-line [&>span]:inline-flex [&>span]:items-center [&>span]:gap-2";

// ───────────── Chip / yorliq ─────────────
const CHIP_BASE =
  'inline-flex items-center gap-1.5 h-[26px] px-2.5 rounded-full border border-line bg-white/5 text-fg-2 font-sans text-xs font-semibold leading-none whitespace-nowrap no-underline';
const CHIP_VARIANT = {
  default: '',
  /** guruh rangi: ota elementda --hue bo'lishi kerak */
  hue: 'bg-[hsl(var(--hue)_90%_62%/0.12)] border-[hsl(var(--hue)_90%_62%/0.28)] text-[hsl(var(--hue)_100%_76%)]',
  warn: 'bg-late/10 border-late/28 text-late',
  button: 'cursor-pointer transition-colors duration-200 hover:bg-white/10 hover:text-fg',
};
/** chip('default'|'hue'|'warn'|'button', ...qo'shimcha) */
export const chip = (variant = 'default', ...extra) => cn(CHIP_BASE, CHIP_VARIANT[variant], ...extra);

// ───────────── Matn ─────────────
/** Kichik katta harfli sarlavha (sahifa ustida) */
export const eyebrow = 'm-0 inline-flex items-center gap-[7px] font-sans text-[11px] font-semibold leading-none tracking-[0.2em] uppercase text-fg-3';
/** Kartalar: umumiy panel foni */
export const card =
  'relative rounded-card bg-[linear-gradient(180deg,rgb(255_255_255/0.05),rgb(255_255_255/0.015))] border border-line shadow-[inset_0_1px_0_rgb(255_255_255/0.05)]';
/** Sahifa konteyneri */
export const wrap = 'w-full max-w-[1240px] mx-auto px-[clamp(16px,4vw,40px)]';

// ───────────── Sahifa sarlavhalari ─────────────
/** Sahifa boshi (eyebrow + katta sarlavha) */
export const pageHead = 'pt-[26px] pb-2';
/** Sahifa sarlavhasi (h1) */
export const displaySm = 'mt-3 mb-0 font-display font-semibold text-[clamp(32px,5vw,54px)] leading-none tracking-[-0.04em]';
/** Bo'lim sarlavhasi qatori (h2 + amallar) */
export const secHead = 'flex items-center justify-between gap-3.5 flex-wrap mb-4';
/** Bo'lim sarlavhasi (h2) */
export const secH2 = 'm-0 flex items-center gap-2.5 font-display text-[20px] font-semibold leading-[1.1] tracking-[-0.025em]';
