// Davomat: "Ro'yxat" (tez belgilash) va "Kartalar" (surib belgilash) rejimlari
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { sound } from '../lib/sound.js';
import { addDays, fmtDate, fmtPhone, haptic, notifySummary, plural, reducedMotion, STATUS, todayISO } from '../lib/format.js';
import { useApp, useDirtyGuard } from '../app.jsx';
import { Avatar, Icon, Segment, Skeleton, sparks } from '../components/ui.jsx';
import { confirmDialog, hasOpenOverlay, toast } from '../components/overlays.jsx';
import { DateStrip, SaveBar } from './common.jsx';
import { btn, cn } from '../lib/cn.js';

const ORDER = ['present', 'late', 'absent', 'excused'];
const STAMP = { present: 'yes', absent: 'no', late: 'late', excused: 'exc' };
const DIR = { present: [1, 0], absent: [-1, 0], late: [0, -1], excused: [0, 1] };
const KEYS = { ArrowRight: 'present', ArrowLeft: 'absent', ArrowUp: 'late', ArrowDown: 'excused' };

// ───── Uslublar ─────
// Qator holatiga ko'ra rang (chap tomondan yumshoq tus + chegara)
const ROW_TINT = {
  '': '',
  present: '[--rc:rgb(59_227_155/0.13)] border-present/20 before:opacity-100',
  late: '[--rc:rgb(255_196_61/0.13)] border-late/22 before:opacity-100',
  absent: '[--rc:rgb(255_77_106/0.16)] border-absent/28 before:opacity-100',
  excused: '[--rc:rgb(88_182_255/0.13)] border-excused/22 before:opacity-100',
};
const ROW = cn(
  'relative isolate grid grid-cols-[44px_minmax(0,1fr)_28px_auto] gap-3.5 items-center py-[9px] pr-[9px] pl-[11px]',
  'rounded-panel bg-white/[0.026] border border-line overflow-hidden transition-[background-color,border-color] duration-350',
  'animate-[rise_0.45s_var(--ease-smooth)_both] [animation-delay:var(--d)]',
  "before:content-[''] before:absolute before:inset-0 before:-z-1 before:opacity-0 before:transition-opacity before:duration-350",
  'before:bg-[linear-gradient(90deg,var(--rc,transparent),transparent_70%)]',
  // .pulsed — JS qo'shadi (animatsiyani qayta boshlash)
  "[&.pulsed]:after:content-[''] [&.pulsed]:after:absolute [&.pulsed]:after:inset-0 [&.pulsed]:after:-z-1",
  '[&.pulsed]:after:bg-[linear-gradient(90deg,transparent,rgb(255_255_255/0.12),transparent)] [&.pulsed]:after:animate-sweep',
  'mobile:grid-cols-[38px_minmax(0,1fr)_auto] mobile:gap-2.5 mobile:py-2 mobile:pr-[7px] mobile:pl-[9px]',
);
const SSEG_BTN = cn(
  'inline-flex items-center gap-1.5 h-[38px] px-3 border-0 rounded-[13px] bg-transparent text-fg-3 font-sans text-[13px] font-semibold leading-none cursor-pointer',
  '[transition:background-color_0.25s,color_0.2s,scale_0.3s_var(--ease-spring),box-shadow_0.3s]',
  'mobile:w-[38px] mobile:p-0 mobile:justify-center mobile:rounded-tile',
);
const SSEG_ON = {
  present: 'bg-present text-[#03160d] shadow-[0_6px_18px_-6px_var(--color-present)]',
  late: 'bg-late text-[#1c1300] shadow-[0_6px_18px_-6px_var(--color-late)]',
  absent: 'bg-absent text-[#20030a] shadow-[0_6px_18px_-6px_var(--color-absent)]',
  excused: 'bg-excused text-[#02121f] shadow-[0_6px_18px_-6px_var(--color-excused)]',
};
const NAME_B = 'font-semibold whitespace-nowrap overflow-hidden text-ellipsis';
const STAMP_BASE =
  'absolute py-2 px-4 rounded-[14px] border-3 border-solid font-display text-[22px] font-extrabold leading-none tracking-[0.06em] opacity-0 pointer-events-none z-2';
const STAMP_CLS = {
  yes: 'top-9 left-[26px] text-present border-present -rotate-14 text-shadow-[0_0_20px_var(--color-present)]',
  no: 'top-9 right-[26px] text-absent border-absent rotate-14 text-shadow-[0_0_20px_var(--color-absent)]',
  late: 'top-[30px] left-1/2 -translate-x-1/2 text-late border-late',
  exc: 'bottom-[30px] left-1/2 -translate-x-1/2 text-excused border-excused',
};
const DCARD = cn(
  'absolute inset-0 flex flex-col items-center justify-center text-center px-6 py-[30px] rounded-[34px] [--depth:0]',
  'bg-[radial-gradient(120%_80%_at_50%_0%,hsl(var(--hue)_70%_40%/0.4),transparent_60%),linear-gradient(175deg,#171b25,#0c0e14)]',
  'border border-white/12 shadow-[0_40px_80px_-36px_rgb(0_0_0/0.95),inset_0_1px_0_rgb(255_255_255/0.1)]',
  '[transform:translateY(calc(var(--depth)*16px))_scale(calc(1_-_var(--depth)*0.055))] opacity-[calc(1_-_var(--depth)*0.3)]',
  'touch-none select-none cursor-grab will-change-transform [transition:transform_0.45s_var(--ease-spring-soft),opacity_0.3s]',
  // .dragging — JS qo'shadi
  '[&.dragging]:[transition:none] [&.dragging]:cursor-grabbing',
);
const DBTN = cn(
  'relative size-[62px] rounded-full grid place-items-center border border-line-2 bg-white/4 cursor-pointer',
  '[transition:transform_0.3s_var(--ease-spring),background-color_0.25s,box-shadow_0.3s]',
  'hover:[transform:translateY(-4px)_scale(1.06)] active:[transform:scale(0.9)]',
);
const DBTN_SMALL = 'absolute top-[calc(100%+8px)] font-sans text-[11px] font-semibold leading-normal text-fg-3 whitespace-nowrap';
const TOP = 'flex items-end gap-4 flex-wrap mobile:flex-col mobile:flex-nowrap mobile:items-stretch mobile:gap-2 mobile:[&>*]:min-w-0 mobile:[&>*]:max-w-full';

const firstUnmarked = (students, rec) => {
  const i = students.findIndex((s) => !rec[s.id]);
  return i < 0 ? students.length : i;
};
const changesOf = (students, rec, saved) => {
  const out = [];
  for (const s of students) if ((rec[s.id] || null) !== (saved[s.id] || null)) out.push({ student_id: s.id, status: rec[s.id] || null });
  return out;
};

export default function GroupAttendance({ G }) {
  const app = useApp() || G.app;
  const S = app.settings;
  const students = G.students;

  const [date, setDate] = useState(() => G.date || todayISO());
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [rec, setRec] = useState({});
  const [saved, setSaved] = useState({});
  const [recent, setRecent] = useState({});
  const [marked, setMarked] = useState([]);
  const [mode, setMode] = useState(() => localStorage.getItem('theone:attmode') || 'list');
  const [deckPos, setDeckPos] = useState(0);
  const [deckHist, setDeckHist] = useState([]);
  const [flying, setFlying] = useState([]);
  const [busy, setBusy] = useState(false);
  const [pulse, setPulse] = useState(null);

  const box = useRef(null);
  const saveRef = useRef(null);
  const drag = useRef(null);
  const scrollDeck = useRef(false);

  // Hodisa ishlovchilari (klaviatura, taymerlar) uchun joriy holat
  const R = useRef({});
  R.current = { rec, saved, mode, deckPos, deckHist, students, date };

  const ch = changesOf(students, rec, saved);
  const dirty = ch.length > 0;
  const barTitle = useRef('');
  if (dirty) barTitle.current = plural(ch.length, 'change');
  useDirtyGuard(() => changesOf(R.current.students, R.current.rec, R.current.saved).length > 0);

  // ───── Yuklash ─────
  useEffect(() => {
    let alive = true;
    setLoading(true);
    api.get(`/api/groups/${G.id}/attendance?date=${date}`).then((d) => {
      if (!alive || d.date !== date) return;
      setRec({ ...d.records });
      setSaved({ ...d.records });
      setRecent(d.recent);
      setMarked(d.marked_dates);
      setDeckPos(firstUnmarked(R.current.students, d.records));
      setDeckHist([]);
      setFlying([]);
      setLoaded(true);
      setLoading(false);
    }).catch((ex) => { if (alive) { setLoading(false); toast(ex.message, { type: 'err' }); } });
    return () => { alive = false; };
  }, [G.id, date]);

  const pickDate = async (d) => {
    if (changesOf(students, R.current.rec, R.current.saved).length) {
      if (!(await confirmDialog({ title: 'You have unsaved changes', text: 'If you switch days, your marks will be lost.', ok: 'Switch', danger: true }))) return;
    }
    setDate(d);
    if (G.setDate) G.setDate(d); else G.date = d;
  };

  const changeMode = (v) => {
    setMode(v);
    localStorage.setItem('theone:attmode', v);
    if (v === 'deck') {
      setDeckPos(firstUnmarked(students, rec));
      scrollDeck.current = true;
    }
  };
  useEffect(() => {
    if (!scrollDeck.current) return;
    scrollDeck.current = false;
    const r = requestAnimationFrame(() => box.current?.querySelector('[data-deck]')?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    return () => cancelAnimationFrame(r);
  }, [mode]);

  // Belgilangan qatorda "yaltirash" animatsiyasini qayta boshlash
  useLayoutEffect(() => {
    if (!pulse) return;
    const row = box.current?.querySelector(`[data-arow][data-id="${pulse.id}"]`);
    if (!row) return;
    row.classList.remove('pulsed');
    void row.offsetWidth;
    row.classList.add('pulsed');
  }, [pulse]);

  function setStatus(sid, st, { silent = false } = {}) {
    setRec((r) => {
      const n = { ...r };
      if (st) n[sid] = st; else delete n[sid];
      return n;
    });
    if (st) setPulse((p) => ({ id: sid, n: (p?.n || 0) + 1 }));
    if (!silent) haptic(st === 'absent' ? [12, 30, 12] : 8);
  }

  const markAll = (e) => {
    const btn = e.currentTarget;
    setRec((r) => {
      const n = { ...r };
      for (const s of students) if (!n[s.id]) n[s.id] = 'present';
      return n;
    });
    sparks(btn, 'var(--present)');
    haptic(14);
  };
  const clearAll = () => { setRec({}); setDeckPos(0); setDeckHist([]); };

  // ───── Kartalar (surish) rejimi ─────
  function decide(v, from = null) {
    const cur = R.current;
    if (cur.mode !== 'deck' || cur.deckPos >= cur.students.length) return;
    const s = cur.students[cur.deckPos];
    const card = box.current?.querySelector(`[data-dcard][data-id="${s.id}"]`);
    const entry = { id: s.id, prev: cur.rec[s.id] || null };
    cur.deckHist = [...cur.deckHist, entry];
    setDeckHist(cur.deckHist);
    setStatus(s.id, v, { silent: true });
    sound.tick(v === 'present');
    haptic(v === 'absent' ? [14, 40, 14] : 10);
    cur.deckPos += 1;
    setDeckPos(cur.deckPos);
    if (card && !reducedMotion()) {
      const stamp = card.querySelector(`[data-stamp="${STAMP[v]}"]`);
      if (stamp) stamp.style.opacity = 1;
      const dir = DIR[v];
      const ox = from ? from.dx : 0, oy = from ? from.dy : 0;
      card.style.transition = 'transform .42s cubic-bezier(.2,.7,.3,1), opacity .42s';
      card.style.transform = `translate(${ox + dir[0] * innerWidth * 0.9}px, ${oy + dir[1] * innerHeight * 0.8}px) rotate(${dir[0] * 24}deg)`;
      card.style.opacity = '0';
      setFlying((f) => [...f, s.id]);
      setTimeout(() => setFlying((f) => f.filter((x) => x !== s.id)), 260);
    }
  }

  function undo() {
    const cur = R.current;
    const h = cur.deckHist[cur.deckHist.length - 1];
    if (!h) return;
    cur.deckHist = cur.deckHist.slice(0, -1);
    setDeckHist(cur.deckHist);
    setRec((r) => {
      const n = { ...r };
      if (h.prev) n[h.id] = h.prev; else delete n[h.id];
      return n;
    });
    cur.deckPos = Math.max(0, cur.deckPos - 1);
    setDeckPos(cur.deckPos);
    setFlying((f) => f.filter((x) => x !== h.id));
  }

  const H = useRef({});
  H.current = { decide, undo };
  useEffect(() => {
    const onKey = (e) => {
      if (R.current.mode !== 'deck' || e.target.closest?.('input, textarea, select') || hasOpenOverlay()) return;
      if (KEYS[e.key]) { e.preventDefault(); H.current.decide(KEYS[e.key]); }
      else if (e.key === 'Backspace') { e.preventDefault(); H.current.undo(); }
    };
    addEventListener('keydown', onKey);
    return () => removeEventListener('keydown', onKey);
  }, []);

  // Surish (pointer) — kadrma-kadr uslublar to'g'ridan-to'g'ri DOMga yoziladi
  const paint = (card, dx, dy) => {
    card.style.transform = `translate(${dx}px, ${dy}px) rotate(${dx * 0.06}deg)`;
    const h = Math.abs(dx) > Math.abs(dy);
    const st = (k) => card.querySelector(`[data-stamp="${k}"]`);
    st('yes').style.opacity = h && dx > 0 ? Math.min(1, dx / 110) : 0;
    st('no').style.opacity = h && dx < 0 ? Math.min(1, -dx / 110) : 0;
    st('late').style.opacity = !h && dy < 0 ? Math.min(1, -dy / 110) : 0;
    st('exc').style.opacity = !h && dy > 0 ? Math.min(1, dy / 110) : 0;
  };
  const onDown = (e) => {
    const card = e.currentTarget;
    drag.current = { sx: e.clientX, sy: e.clientY, dx: 0, dy: 0 };
    card.setPointerCapture(e.pointerId);
    card.classList.add('dragging');
  };
  const onMove = (e) => {
    const d = drag.current;
    if (!d) return;
    d.dx = e.clientX - d.sx;
    d.dy = e.clientY - d.sy;
    paint(e.currentTarget, d.dx, d.dy);
  };
  const onEnd = (e) => {
    const d = drag.current;
    if (!d) return;
    drag.current = null;
    const card = e.currentTarget;
    card.classList.remove('dragging');
    const T = 105;
    const { dx, dy } = d;
    if (Math.abs(dx) > T || Math.abs(dy) > T) {
      const v = Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? 'present' : 'absent') : dy < 0 ? 'late' : 'excused';
      decide(v, { dx, dy });
    } else {
      card.style.transition = 'transform .45s var(--spring)';
      paint(card, 0, 0);
      setTimeout(() => (card.style.transition = ''), 460);
    }
  };

  /**
   * Chuqurlik (--depth), z-index va pointer-events style atributiga qo'lda yoziladi
   * (surish paytidagi inline uslublarni tozalash uchun). Uchib ketayotgan karta uslubiga tegilmaydi.
   */
  const cardRef = (depth, fly) => (node) => {
    if (!node) return;
    if (fly) { node.__depth = 'fly'; return; }
    const key = `${depth}`;
    if (node.__depth === key) return;
    node.__depth = key;
    node.setAttribute('style', `--depth:${depth};z-index:${3 - depth}${depth ? ';pointer-events:none' : ''}`);
    node.querySelectorAll('[data-stamp]').forEach((x) => { x.style.opacity = ''; });
  };

  // ───── Saqlash ─────
  async function save(btn) {
    const list = changesOf(students, R.current.rec, R.current.saved);
    if (!list.length) return;
    const d = date;
    setBusy(true);
    try {
      const r = await api.put(`/api/groups/${G.id}/attendance`, { date: d, records: list });
      const now = { ...R.current.rec };
      setSaved(now);
      const has = Object.keys(now).length > 0;
      setMarked((m) => (has ? (m.includes(d) ? m : [...m, d]) : m.filter((x) => x !== d)));
      sparks(btn || saveRef.current);
      sound.tick(true);
      toast('Attendance saved', { sub: notifySummary(r.notify) || fmtDate(d) });
      app.refreshBadge?.();
      // o'quvchilar statistikasi yangilansin
      G.reload().catch(() => {});
    } catch (ex) {
      toast(ex.message, { type: 'err' });
    } finally {
      setBusy(false);
    }
  }
  const reset = () => {
    setRec({ ...saved });
    setDeckPos(firstUnmarked(students, saved));
    setDeckHist([]);
  };

  // ───── Saqlash paneli matni ─────
  let barSub = '';
  if (dirty) {
    if (date < addDays(todayISO(), -1)) barSub = 'Past date — no messages will be sent';
    else {
      const st = students.filter((s) => {
        const now = rec[s.id], was = saved[s.id];
        if (now === was) return false;
        return (now === 'absent' && S.notify_absent) || (now === 'late' && S.notify_late);
      });
      const unlinked = st.filter((s) => !s.tg_links).length;
      if (st.length) barSub = <><Icon name="bell" size={13} sw={2.2} /> {plural(st.length, 'parent')} will be notified{unlinked ? <> <em>({unlinked} not connected)</em></> : null}</>;
    }
  }

  // ───── Ko'rinish ─────
  const histDots = (sid, big = false) => {
    const r = (recent[sid] || []).slice(0, 5).reverse();
    return (
      <span className="inline-flex gap-1" title="Recent classes">
        {r.map((x, i) => <i key={i} className={big ? 'size-3 rounded-[4px] opacity-90' : 'size-[7px] rounded-[3px] opacity-90'} style={{ background: STATUS[x.status].c }} title={`${fmtDate(x.date, { weekday: false })}: ${STATUS[x.status].l}`} />)}
      </span>
    );
  };
  const PILL = 'inline-flex items-center gap-2 h-8 px-3 rounded-full bg-white/[0.035] border border-line font-sans text-[13px] font-medium leading-none text-fg-2';
  const PILL_B = 'text-fg font-display text-[13px] font-semibold leading-normal';
  const pills = (c) => ORDER.map((k) => (
    <span key={k} className={PILL} style={{ '--c': STATUS[k].c }}><i className="size-2 rounded-full bg-(--c) shadow-[0_0_8px_var(--c)]" />{STATUS[k].l}<b className={PILL_B}>{c[k]}</b></span>
  ));

  const count = { present: 0, late: 0, absent: 0, excused: 0, none: 0 };
  for (const s of students) count[rec[s.id] || 'none']++;
  const markedN = students.length - count.none;

  const BAR_I = 'rounded-[3px] transition-[flex] duration-500 ease-spring-soft';
  const summary = loaded ? (
    <>
      <div className="flex w-full h-1.5 rounded-[6px] overflow-hidden gap-0.5 bg-white/4" aria-hidden="true">
        {ORDER.map((k) => <i key={k} className={BAR_I} style={{ flex: count[k], background: STATUS[k].c }} />)}
        <i style={{ flex: count.none }} className={cn(BAR_I, 'bg-white/7')} />
      </div>
      <div className="flex flex-wrap gap-2 flex-1">
        {pills(count)}
        {count.none ? <span className={PILL}><i className="size-2 rounded-full bg-white/25" />Unmarked<b className={PILL_B}>{count.none}</b></span> : null}
      </div>
      <div className="flex gap-2">
        {count.none ? <button className={btn({ size: 'sm' })} onClick={markAll}><Icon name="checks" size={16} sw={2} /> {markedN ? 'Rest present' : 'All present'}</button> : null}
        {markedN ? <button className={btn({ variant: 'ghost', size: 'sm' })} onClick={clearAll} title="Clear marks"><Icon name="undo" size={15} /> Clear</button> : null}
      </div>
    </>
  ) : null;

  const row = (s, i) => {
    const st = rec[s.id] || '';
    const willNotify = st && st !== saved[s.id] && ((st === 'absent' && S.notify_absent) || (st === 'late' && S.notify_late));
    return (
      <div key={s.id} className={cn(ROW, ROW_TINT[st], pulse?.id === s.id && 'pulsed')} data-arow="" data-id={s.id} data-s={st} style={{ '--d': `${Math.min(i, 16) * 25}ms` }}>
        <Avatar name={s.full_name} className="mobile:[--s:38px]!" />
        <div className="min-w-0 grid gap-[5px]"><b className={NAME_B}>{s.full_name}</b>{histDots(s.id)}</div>
        <span
          className={cn(
            'grid place-items-center size-7 rounded-[9px] text-fg-3 opacity-0 scale-60 transition-all duration-300 ease-spring mobile:hidden',
            willNotify && 'opacity-100 scale-100 text-late bg-late/12 animate-ring',
            willNotify && !s.tg_links && 'text-fg-3 bg-white/5 animate-none',
          )} title={s.tg_links ? 'Parent will be notified' : 'Parent not connected to the bot — no message will be sent'}>
          <Icon name={s.tg_links ? 'bell' : 'bellOff'} size={15} sw={2} />
        </span>
        <div className="flex gap-[3px] p-1 rounded-[17px] bg-black/28 border border-line mobile:p-[3px] mobile:gap-0.5 mobile:rounded-[15px]" role="radiogroup" aria-label={`${s.full_name} attendance`}>
          {ORDER.map((k) => (
            <button
              key={k}
              data-v={k}
              className={cn(SSEG_BTN, st === k ? cn('scale-102', SSEG_ON[k]) : 'hover:text-fg hover:bg-white/6 active:scale-90')}
              role="radio" aria-checked={st === k} title={STATUS[k].l} onClick={() => setStatus(s.id, rec[s.id] === k ? null : k)}>
              <Icon name={STATUS[k].icon} size={16} sw={2.3} /><span className="mobile:hidden">{STATUS[k].l}</span>
            </button>
          ))}
        </div>
      </div>
    );
  };

  const card = (s, depth, fly) => {
    const st = rec[s.id];
    const top = depth === 0 && !fly;
    return (
      <div
        key={s.id}
        className={DCARD}
        data-dcard=""
        data-id={s.id}
        ref={cardRef(depth, fly)}
        onPointerDown={top ? onDown : undefined}
        onPointerMove={top ? onMove : undefined}
        onPointerUp={top ? onEnd : undefined}
        onPointerCancel={top ? onEnd : undefined}
      >
        <div className={cn(STAMP_BASE, STAMP_CLS.yes)} data-stamp="yes">PRESENT</div>
        <div className={cn(STAMP_BASE, STAMP_CLS.no)} data-stamp="no">ABSENT</div>
        <div className={cn(STAMP_BASE, STAMP_CLS.late)} data-stamp="late">LATE</div>
        <div className={cn(STAMP_BASE, STAMP_CLS.exc)} data-stamp="exc">EXCUSED</div>
        <div />
        <Avatar name={s.full_name} size="xl" />
        <h2 className="mt-[22px] mb-1.5 font-display text-[25px] font-semibold leading-[1.15] tracking-[-0.03em]">{s.full_name}</h2>
        <p className="m-0 text-fg-2 tnum">{s.phone ? fmtPhone(s.phone) : ''}</p>
        <div className="grid justify-items-center gap-2 mt-[22px]">
          {histDots(s.id, true)}
          <small className="text-[11px] tracking-[0.12em] uppercase text-fg-3">recent classes</small>
        </div>
        {st ? (
          <span
            className="absolute top-5 left-1/2 -translate-x-1/2 inline-flex items-center gap-1.5 py-1.5 px-[11px] rounded-full font-sans text-xs font-semibold leading-normal text-(--c) tint-c"
            style={{ '--c': STATUS[st].c }}><Icon name={STATUS[st].icon} size={14} sw={2.4} /> {STATUS[st].l}</span>
        ) : null}
      </div>
    );
  };

  function deck() {
    const n = students.length;
    if (deckPos >= n && !flying.length) {
      const c = { present: 0, late: 0, absent: 0, excused: 0 };
      for (const s of students) if (rec[s.id]) c[rec[s.id]]++;
      return (
        <div className="grid justify-items-center text-center gap-2 px-4 py-10 scroll-mt-[140px]" data-deck="">
          <div className="size-24 rounded-full grid place-items-center text-volt-ink bg-volt shadow-[0_0_0_12px_rgb(212_255_63/0.08),0_0_60px_rgb(212_255_63/0.5)] animate-pop"><Icon name="checks" size={34} sw={2} /></div>
          <h2 className="mt-[18px] mb-0 font-display text-[30px] font-semibold leading-normal tracking-[-0.03em]">All done!</h2>
          <p className="mt-0 mb-3 text-fg-2">{Object.keys(rec).length} / {n} {n === 1 ? 'student' : 'students'} marked</p>
          <div className="flex flex-wrap gap-2 flex-1 justify-center">{pills(c)}</div>
          <div className="flex gap-3 items-center mt-5 flex-wrap justify-center">
            <button className={btn()} onClick={() => { setDeckPos(0); setDeckHist([]); }}><Icon name="undo" size={16} /> Review again</button>
            {dirty
              ? <button className={btn({ variant: 'primary', size: 'lg' })} disabled={busy} onClick={(e) => save(e.currentTarget)}><Icon name="check" size={18} sw={2.4} /> Save</button>
              : <span className="text-fg-2">All saved ✓</span>}
          </div>
        </div>
      );
    }
    const visible = students.slice(deckPos, deckPos + 3);
    const vis = new Set(visible.map((s) => s.id));
    const fly = flying.filter((id) => !vis.has(id)).map((id) => students.find((s) => s.id === id)).filter(Boolean);
    const shown = Math.min(deckPos, n - 1);
    return (
      <div className="grid justify-items-center gap-[18px] pt-1.5 pb-[120px] scroll-mt-[140px]" data-deck="">
        <div className="relative w-[min(400px,100%)] h-1.5 rounded-[6px] bg-white/7">
          <span
            className="absolute inset-y-0 left-0 rounded-[inherit] bg-[linear-gradient(90deg,var(--color-violet),var(--color-volt))] transition-[width] duration-400 ease-smooth"
            style={{ width: `${(shown / n) * 100}%` }}
          />
          <b className="absolute right-0 top-3 font-display text-[12px] font-semibold leading-normal text-fg-2">{shown + 1} / {n}</b>
        </div>
        <div className="relative w-[min(370px,100%)] h-[390px] mt-[18px]">
          {visible.map((s, i) => card(s, i, false)).reverse()}
          {fly.map((s) => card(s, 0, true))}
        </div>
        <div className="flex items-center gap-3.5 mt-1.5">
          <button
            className={cn(DBTN, 'text-absent hover:bg-absent/14 hover:shadow-[0_10px_30px_-10px_var(--color-absent)]')}
            data-v="absent"
            aria-label="Absent"
            onClick={() => decide('absent')}
          >
            <Icon name="x" size={26} sw={2.4} /><small className={DBTN_SMALL}>Absent</small>
          </button>
          <button className={cn(DBTN, 'text-late size-[52px]')} data-v="late" aria-label="Late" onClick={() => decide('late')}>
            <Icon name="clock" size={22} sw={2.2} /><small className={DBTN_SMALL}>Late</small>
          </button>
          <button className={cn(DBTN, 'text-excused size-[52px]')} data-v="excused" aria-label="Excused" onClick={() => decide('excused')}>
            <Icon name="shield" size={22} sw={2.2} /><small className={DBTN_SMALL}>Excused</small>
          </button>
          <button
            className={cn(
              DBTN,
              'size-[74px] text-[#03160d] bg-present border-transparent shadow-[0_14px_36px_-12px_var(--color-present)]',
              'hover:shadow-[0_0_0_7px_rgb(59_227_155/0.15),0_18px_40px_-12px_var(--color-present)]',
            )}
            data-v="present"
            aria-label="Present"
            onClick={() => decide('present')}
          >
            <Icon name="check" size={28} sw={2.6} /><small className={DBTN_SMALL}>Present</small>
          </button>
        </div>
        <div className="flex items-center gap-4 mt-[18px] flex-wrap justify-center">
          <button className={btn({ variant: 'ghost', size: 'sm' })} disabled={!deckHist.length} onClick={undo}><Icon name="undo" size={15} /> Undo</button>
          <span className="inline-flex items-center gap-1.5 text-[12px] text-fg-3 mobile:hidden"><kbd>←</kbd> absent <kbd>→</kbd> present <kbd>↑</kbd> late <kbd>↓</kbd> excused</span>
          <button className={btn({ variant: 'primary', size: 'sm' })} hidden={!dirty} disabled={busy} onClick={(e) => save(e.currentTarget)}><Icon name="check" size={15} sw={2.4} /> Save</button>
        </div>
      </div>
    );
  }

  let body;
  if (!loaded) body = <Skeleton />;
  else if (!students.length) body = <p className="my-[1em] px-4 py-7 text-fg-2 text-center justify-center">No students in this group yet. <a className="underline" href={`#/group/${G.id}/students`}>Add students</a> first.</p>;
  else if (mode === 'list') body = <div className="grid gap-[7px]">{students.map((s, i) => row(s, i))}</div>;
  else body = deck();

  return (
    <div ref={box}>
      <div className={TOP}>
        <div className="flex-1 min-w-0">
          <DateStrip date={date} days={G.group.days || []} marked={marked} onPick={pickDate} />
        </div>
        <div className="pb-2">
          <Segment
            className="mobile:flex mobile:w-full mobile:[&>button]:flex-1"
            value={mode}
            onChange={changeMode}
            options={[
              ['list', <><Icon name="list" size={16} /><span>List</span></>],
              ['deck', <><Icon name="cards" size={16} /><span>Cards</span></>],
            ]}
          />
        </div>
      </div>
      <div className="flex items-center flex-wrap gap-x-3.5 gap-y-2.5 mt-3.5 mb-4">{summary}</div>
      <div className={cn(loading && loaded && 'opacity-45 pointer-events-none transition-opacity duration-200')} data-body="">{body}</div>
      <SaveBar
        show={dirty && mode !== 'deck'}
        title={barTitle.current}
        sub={barSub}
        busy={busy}
        saveRef={saveRef}
        onSave={() => save()}
        onReset={reset}
      />
    </div>
  );
}
