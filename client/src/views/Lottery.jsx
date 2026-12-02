// Lotereya: o'quvchilarga haftalik biletlar (1..100 raqamlar) va oy oxiridagi baraban o'yini.
// Qoidalar: har bir raqam faqat bitta o'quvchida; bir o'quvchida istalgancha bilet;
// barabanda o'quvchi bir marta yutadi — keyingi aylantirishlarda uning boshqa biletlari hisobga olinmaydi.
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { useApp } from '../app.jsx';
import { sound } from '../lib/sound.js';
import { MONTHS, plural, timeAgo, utcDate } from '../lib/format.js';
import { Avatar, EmptyState, Icon, sparks } from '../components/ui.jsx';
import { confirmDialog, openSheet, popMenu, SheetBody, SheetFoot, toast } from '../components/overlays.jsx';
import {
  btn, card, chip, cn, displaySm, eyebrow, field, fieldLabel, form, formErr, hint, iconBtn, inp, pageHead, secH2, secHead,
} from '../lib/cn.js';
import { openDrawStage } from './LotteryStage.jsx';

export function load() {
  return api.get('/api/lottery');
}

// ───────────── Yordamchilar ─────────────
const range = (n) => Array.from({ length: n }, (_, i) => i + 1);
const monthLabel = (s) => { const d = utcDate(s); return `${MONTHS[d.getMonth()]} ${d.getFullYear()}`; };
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);

const REASONS = ['Most active this week', 'Top test score', 'Great participation in class', 'Excellent homework'];

// Raqam katakchasi (taxta va tanlash oynasi uchun)
const TILE = cn(
  'relative grid place-items-center aspect-square rounded-[12px] font-display font-semibold tnum leading-none select-none',
  'transition-[transform,opacity,box-shadow,background-color,border-color] duration-300 ease-spring',
);
const TILE_FREE = 'border border-dashed border-white/12 text-fg-3 bg-white/[0.015] hover:border-volt/60 hover:text-volt hover:-translate-y-0.5 cursor-pointer';
const TILE_TAKEN = cn(
  'text-white border border-[hsl(var(--hue)_90%_62%/0.45)] cursor-pointer hover:-translate-y-0.5',
  'bg-[linear-gradient(140deg,hsl(var(--hue)_80%_52%/0.55),hsl(var(--hue)_70%_30%/0.35))]',
  'shadow-[0_8px_20px_-12px_hsl(var(--hue)_90%_55%/0.9),inset_0_1px_0_rgb(255_255_255/0.18)]',
);

// ───────────── Sahifa ─────────────
export default function Lottery({ data }) {
  const app = useApp();
  const admin = app.user.role === 'admin';
  const [d, setD] = useState(data);
  const [q, setQ] = useState('');

  const reload = async () => setD(await api.get('/api/lottery'));

  const byNumber = useMemo(() => new Map(d.tickets.map((t) => [t.number, t])), [d.tickets]);
  // Taxta: 1 dan max gacha tartib bilan
  const order = useMemo(() => range(d.max), [d.max]);

  const players = useMemo(() => {
    const m = new Map();
    for (const t of d.tickets) {
      const p = m.get(t.student_id) || { ...t, numbers: [] };
      p.numbers.push(t);
      m.set(t.student_id, p);
    }
    for (const p of m.values()) p.numbers.sort((a, b) => a.number - b.number);
    return [...m.values()].sort((a, b) => b.numbers.length - a.numbers.length || a.full_name.localeCompare(b.full_name));
  }, [d.tickets]);

  const query = q.trim().toLowerCase();
  const match = (t) => !query || String(t.number) === query || t.full_name.toLowerCase().includes(query) || (t.group_name || '').toLowerCase().includes(query);
  const openDraw = d.draws.find((x) => x.status === 'open');
  const activePlayers = players.filter((p) => !p.archived).length;

  const award = (number) => openAwardSheet({ app, max: d.max, taken: byNumber, number, onSaved: reload });

  const ticketMenu = (anchor, t) => {
    sound.tick();
    popMenu(anchor, [
      { icon: 'user', label: `${t.full_name}${t.group_name ? ' · ' + t.group_name : ''}`, onClick: () => {} },
      { icon: 'note', label: t.reason ? `${t.reason} · ${timeAgo(t.created_at)}` : timeAgo(t.created_at), onClick: () => {} },
      '-',
      {
        icon: 'trash', label: `Delete ticket №${t.number}`, danger: true,
        onClick: async () => {
          if (!(await confirmDialog({ title: `Delete ticket №${t.number}?`, text: `It will be taken from ${t.full_name} and the number will be free again.`, ok: 'Delete', danger: true }))) return;
          try { await api.del(`/api/lottery/tickets/${t.id}`); toast(`Ticket №${t.number} deleted`); reload(); } catch (e) { toast(e.message, { type: 'err' }); }
        },
      },
    ]);
  };

  const startDraw = () => openDrawStage({ app, data: d, onClose: reload });

  const resetAll = async () => {
    if (!(await confirmDialog({
      title: 'Delete all tickets?',
      text: `${plural(d.tickets.length, 'ticket')} will be deleted and a new season will start. Drum results (winners) are kept.`,
      ok: 'Delete all', danger: true,
    }))) return;
    try { const r = await api.post('/api/lottery/reset'); toast(`${plural(r.deleted, 'ticket')} deleted`, { sub: 'New season started' }); reload(); } catch (e) { toast(e.message, { type: 'err' }); }
  };

  const moreMenu = (anchor) => popMenu(anchor, [
    { icon: 'sliders', label: 'Settings (numbers, spins)', onClick: () => openLotterySettings({ app, d, onSaved: reload }) },
    '-',
    { icon: 'trash', label: 'Delete all tickets', danger: true, onClick: resetAll },
  ]);

  return (
    <div className="relative">
      <section className={pageHead}>
        <p className={eyebrow}><Icon name="ticket" size={14} /> Game</p>
        <h1 className={displaySm}>Lottery</h1>
        <p className="mt-2.5 mb-0 max-w-[640px] text-fg-2">
          Each week, give a ticket to your top student — they pick any free number <b className="text-fg">from 1 to {d.max}</b>.
          At the end of the month, spin the drum: whoever holds the winning number gets a prize.
        </p>
      </section>

      {/* Statistika va amallar */}
      <section className="mt-6 grid grid-cols-[repeat(3,auto)_1fr] items-center gap-x-8 gap-y-4 tablet:grid-cols-3 mobile:gap-x-4">
        <Stat value={d.tickets.length} total={d.max} label="Tickets given" />
        <Stat value={activePlayers} label="Participants" />
        <Stat value={d.max - d.tickets.length} label="Free numbers" />
        <div className="flex items-center justify-end gap-2.5 flex-wrap tablet:col-span-3 tablet:justify-start">
          <button className={btn({ variant: 'primary' })} onClick={() => award()}><Icon name="plus" size={18} sw={2.2} /> Give ticket</button>
          {admin ? (
            <button className={btn({}, 'border-violet/40 bg-violet/12 text-[#c9c0ff] hover:bg-violet/22 hover:border-violet/60')} onClick={startDraw} disabled={!d.tickets.length}>
              <Icon name="play" size={16} /> {openDraw ? 'Resume drum' : 'Start drum'}
            </button>
          ) : null}
          {admin ? <button className={iconBtn('border border-line')} aria-label="More actions" onClick={(e) => moreMenu(e.currentTarget)}><Icon name="more" size={20} /></button> : null}
        </div>
      </section>

      {/* Raqamlar taxtasi */}
      <section className="mt-[38px]">
        <div className={secHead}>
          <h2 className={secH2}><Icon name="ticket" size={20} className="text-volt" /> Number board</h2>
          <div className="flex items-center gap-2.5 w-[340px] max-w-full">
            <div className="relative flex-1 min-w-0">
              <Icon name="search" size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-3 pointer-events-none" />
              <input className={inp('h-10 pl-10 rounded-full text-[14px]')} placeholder="Number or name…" value={q} onChange={(e) => setQ(e.target.value)} />
            </div>
          </div>
        </div>
        <div className={cn(card, 'p-4 mobile:p-3')}>
          <div className="grid grid-cols-[repeat(auto-fill,minmax(46px,1fr))] gap-2 mobile:grid-cols-[repeat(auto-fill,minmax(40px,1fr))] mobile:gap-1.5">
            {order.map((n, i) => {
              const t = byNumber.get(n);
              const hit = t ? match(t) : !query || String(n) === query;
              return (
                <button
                  key={n}
                  type="button"
                  className={cn(TILE, 'text-[15px] mobile:text-[13px] animate-[rise_0.5s_var(--ease-smooth)_both]', t ? TILE_TAKEN : TILE_FREE, !hit && 'opacity-15 scale-90', t?.archived && 'grayscale opacity-40')}
                  style={{ '--hue': t?.hue ?? 75, animationDelay: `${Math.min(i * 6, 600)}ms` }}
                  title={t ? `№${n} — ${t.full_name}${t.group_name ? ' (' + t.group_name + ')' : ''}` : `№${n} — free`}
                  onClick={(e) => (t ? ticketMenu(e.currentTarget, t) : award(n))}
                >
                  {n}
                </button>
              );
            })}
          </div>
          <div className="mt-3.5 flex items-center gap-4 flex-wrap text-[12.5px] text-fg-3">
            <span className="inline-flex items-center gap-1.5"><i className="size-3 rounded-[4px] border border-dashed border-white/25" /> Free — tap to give a ticket</span>
            <span className="inline-flex items-center gap-1.5"><i className="size-3 rounded-[4px] bg-[linear-gradient(140deg,var(--color-volt),var(--color-violet))]" /> Taken — shown in group color</span>
            <span className="inline-flex items-center gap-1.5"><Icon name="shuffle" size={13} /> Numbers are always shuffled on the drum</span>
          </div>
        </div>
      </section>

      {/* Ishtirokchilar */}
      <section className="mt-[38px]">
        <div className={secHead}>
          <h2 className={secH2}><Icon name="users" size={20} className="text-volt" /> Participants <sup className="font-sans text-[12px] font-semibold text-fg-3 align-top ml-0.5 top-0">{players.length}</sup></h2>
        </div>
        {!players.length ? (
          <EmptyState
            title="No tickets given yet"
            text="Give the first ticket to a student who was active in class or did well on a test."
            action={<button className={btn({ variant: 'primary' })} onClick={() => award()}><Icon name="plus" size={18} sw={2.2} /> Give ticket</button>}
          />
        ) : (
          <div className="grid grid-cols-2 gap-2.5 laptop:grid-cols-1">
            {players.filter((p) => !query || p.numbers.some(match)).map((p, i) => (
              <div
                key={p.student_id}
                className={cn(
                  'grid grid-cols-[44px_minmax(0,1fr)] gap-x-3.5 gap-y-2.5 items-center p-3 rounded-panel border border-line bg-white/[0.026]',
                  'animate-[rise_0.45s_var(--ease-smooth)_both]', p.archived && 'opacity-50',
                )}
                style={{ '--hue': p.hue ?? 75, animationDelay: `${Math.min(i * 30, 400)}ms` }}
              >
                <Avatar name={p.full_name} />
                <div className="min-w-0 grid gap-1">
                  <b className="font-semibold truncate">{p.full_name}</b>
                  <div className="flex items-center gap-2 min-w-0">
                    {p.group_name ? <span className={chip('hue', 'h-[22px] text-[11px]')}>{p.group_name}</span> : null}
                    <small className="text-fg-3 text-[12.5px] whitespace-nowrap">{plural(p.numbers.length, 'ticket')}{p.archived ? ' · archived' : ''}</small>
                  </div>
                </div>
                <div className="col-span-2 flex flex-wrap gap-1.5">
                  {p.numbers.map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      className={cn(TILE, TILE_TAKEN, 'w-11 aspect-auto h-9 text-[14px]', !match(t) && 'opacity-30')}
                      onClick={(e) => ticketMenu(e.currentTarget, t)}
                      title={t.reason || ''}
                    >
                      {t.number}
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* G'oliblar tarixi */}
      <section className="mt-[38px]">
        <div className={secHead}>
          <h2 className={secH2}><Icon name="trophy" size={20} className="text-volt" /> Winners & prizes</h2>
        </div>
        {!d.draws.length ? (
          <p className="m-0 px-5 py-7 rounded-panel border border-dashed border-line-2 text-fg-2">
            The drum hasn't been spun yet. At the end of the month, tap <b className="text-fg">"Start drum"</b> — winners will be listed here.
          </p>
        ) : (
          <div className="grid gap-4">
            {d.draws.map((dr) => <DrawCard key={dr.id} dr={dr} admin={admin} onChanged={reload} onResume={startDraw} />)}
          </div>
        )}
      </section>
    </div>
  );
}

function Stat({ value, total, label }) {
  return (
    <div className="grid gap-1.5">
      <b className="font-display text-[34px] font-semibold leading-none tracking-[-0.03em] tnum mobile:text-[26px]">
        {value}{total ? <span className="text-[0.5em] text-fg-3 font-medium">/{total}</span> : null}
      </b>
      <small className="text-[10.5px] tracking-[0.1em] uppercase text-fg-3">{label}</small>
    </div>
  );
}

// ───────────── Baraban o'yini kartasi (tarix) ─────────────
function DrawCard({ dr, admin, onChanged, onResume }) {
  const open = dr.status === 'open';
  const remove = async () => {
    if (!(await confirmDialog({ title: 'Delete this game from history?', text: 'The winners list will be deleted too. Tickets are not affected.', ok: 'Delete', danger: true }))) return;
    try { await api.del(`/api/lottery/draws/${dr.id}`); onChanged(); } catch (e) { toast(e.message, { type: 'err' }); }
  };
  const given = dr.winners.filter((w) => w.given).length;
  return (
    <article className={cn(card, 'p-5 mobile:p-4')}>
      <header className="flex items-center gap-3 flex-wrap">
        <div className="grid">
          <b className="font-display text-[18px] font-semibold tracking-[-0.02em]">{cap(monthLabel(dr.created_at))}</b>
          <small className="text-fg-3 text-[12.5px]">
            {timeAgo(dr.created_at)} · {dr.winners.length}/{dr.spins} spins · {plural(dr.pool, 'ticket')} in play
          </small>
        </div>
        <span className="flex-1" />
        {open ? (
          <>
            <span className={chip('warn')}><i className="size-1.5 rounded-full bg-current animate-blink" /> In progress</span>
            {admin ? <button className={btn({ size: 'sm', variant: 'primary' })} onClick={onResume}><Icon name="play" size={14} /> Resume</button> : null}
          </>
        ) : (
          <span className={chip(given === dr.winners.length && dr.winners.length ? 'default' : 'warn', given === dr.winners.length && dr.winners.length && 'text-present border-present/30 bg-present/10')}>
            <Icon name="gift" size={13} /> {given}/{dr.winners.length} prizes given
          </span>
        )}
        {admin && !open ? <button className={iconBtn()} aria-label="Delete" onClick={remove}><Icon name="trash" size={17} /></button> : null}
      </header>
      {dr.winners.length ? (
        <div className="mt-4 grid gap-2">
          {dr.winners.map((w) => <WinnerRow key={w.id} w={w} admin={admin} />)}
        </div>
      ) : null}
    </article>
  );
}

function WinnerRow({ w: initial, admin }) {
  const [w, setW] = useState(initial);
  const [prize, setPrize] = useState(initial.prize || '');
  const save = async (patch) => {
    try {
      const next = await api.put(`/api/lottery/winners/${w.id}`, patch);
      setW(next);
      if (patch.given) sound.success();
    } catch (e) { toast(e.message, { type: 'err' }); }
  };
  return (
    <div
      className={cn(
        'grid grid-cols-[40px_52px_minmax(0,1fr)_minmax(160px,240px)_auto] gap-3 items-center p-2 pr-2.5 rounded-[18px] bg-white/[0.03] border border-line',
        'tablet:grid-cols-[40px_52px_minmax(0,1fr)] tablet:gap-y-2',
        w.given && 'border-present/25 bg-present/[0.05]',
      )}
      style={{ '--hue': w.hue ?? 75 }}
    >
      <span className="grid place-items-center size-10 rounded-full bg-white/6 font-display text-[13px] font-semibold text-fg-2" title="Spin">{w.spin_no}</span>
      <span className={cn(TILE, TILE_TAKEN, 'h-10 aspect-auto text-[16px] cursor-default hover:translate-y-0')}>{w.number}</span>
      <div className="min-w-0 grid">
        <b className="font-semibold truncate">{w.full_name}</b>
        <small className="text-fg-3 text-[12.5px] truncate">{w.group_name || '—'}</small>
      </div>
      {admin ? (
        <input
          className={inp('h-10 text-[14px] tablet:col-span-2 tablet:col-start-2')}
          placeholder="Prize (e.g. a book)"
          value={prize}
          maxLength={120}
          onChange={(e) => setPrize(e.target.value)}
          onBlur={() => { if (prize.trim() !== (w.prize || '')) save({ prize: prize.trim() }); }}
          onKeyDown={(e) => { if (e.key === 'Enter') e.currentTarget.blur(); }}
        />
      ) : <span className="text-fg-2 text-[14px] tablet:col-span-2 tablet:col-start-2">{w.prize || '—'}</span>}
      <button
        type="button"
        disabled={!admin}
        className={cn(
          chip('button', 'h-9 px-3 text-[12.5px] disabled:cursor-default tablet:justify-self-end'),
          w.given && 'bg-present/15 border-present/35 text-present hover:bg-present/20 hover:text-present',
        )}
        onClick={() => save({ given: !w.given })}
      >
        <Icon name={w.given ? 'check' : 'gift'} size={14} sw={2.2} /> {w.given ? 'Given' : 'Not given'}
      </button>
    </div>
  );
}

// ───────────── Bilet berish oynasi ─────────────
function openAwardSheet({ app, max, taken, number, onSaved }) {
  openSheet({
    title: 'Give ticket',
    sub: 'Pick a student — they choose one of the free numbers',
    content: (sheet) => <AwardForm sheet={sheet} app={app} max={max} taken={taken} initialNumber={number} onSaved={onSaved} />,
  });
}

function AwardForm({ sheet, max, taken, initialNumber, onSaved }) {
  const [students, setStudents] = useState(null);
  const [sid, setSid] = useState(null);
  const [sq, setSq] = useState('');
  const [num, setNum] = useState(initialNumber ? String(initialNumber) : '');
  const [reason, setReason] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const saveRef = useRef(null);
  const free = useMemo(() => range(max).filter((n) => !taken.has(n)), [max, taken]);

  useEffect(() => {
    api.get('/api/lottery/students').then(setStudents, (e) => setErr(e.message));
  }, []);

  const n = Number(num);
  const numValid = Number.isInteger(n) && n >= 1 && n <= max;
  const owner = numValid ? taken.get(n) : null;
  const list = (students || []).filter((s) => !sq.trim() || s.full_name.toLowerCase().includes(sq.trim().toLowerCase()) || s.group_name.toLowerCase().includes(sq.trim().toLowerCase()));
  const chosen = students?.find((s) => s.id === sid);

  const pickRandom = () => {
    if (!free.length) return;
    const r = new Uint32Array(1);
    crypto.getRandomValues(r);
    setNum(String(free[r[0] % free.length]));
    sound.tick(true);
  };

  const save = async () => {
    setErr('');
    if (!sid) return setErr('Select a student');
    if (!numValid) return setErr(`Number must be from 1 to ${max}`);
    if (owner) return setErr(`Number ${n} is taken: ${owner.full_name}`);
    setBusy(true);
    try {
      const t = await api.post('/api/lottery/tickets', { student_id: sid, number: n, reason: reason.trim() || null });
      sparks(saveRef.current);
      sound.success();
      toast(`№${t.number} → ${t.full_name}`, { sub: reason.trim() || 'Ticket given' });
      sheet.close();
      onSaved?.();
    } catch (e) {
      setErr(e.message);
      sound.error();
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <SheetBody>
        <form className={form} onSubmit={(e) => { e.preventDefault(); save(); }}>
          <div className={field}>
            <span className={fieldLabel}>1. Student</span>
            {chosen ? (
              <div className="flex items-center gap-3 p-2.5 rounded-field border border-volt/45 bg-volt/[0.06]" style={{ '--hue': chosen.hue }}>
                <Avatar name={chosen.full_name} size="sm" />
                <div className="grid min-w-0 flex-1">
                  <b className="font-semibold truncate">{chosen.full_name}</b>
                  <small className="text-fg-3 text-[12.5px]">{chosen.group_name}{chosen.tickets ? ` · has ${plural(chosen.tickets, 'ticket')}` : ''}</small>
                </div>
                <button type="button" className={btn({ size: 'sm', variant: 'ghost' })} onClick={() => setSid(null)}>Change</button>
              </div>
            ) : (
              <>
                <div className="relative">
                  <Icon name="search" size={17} className="absolute left-[15px] top-1/2 -translate-y-1/2 text-fg-3 pointer-events-none" />
                  <input className={inp('pl-[46px]')} placeholder="Name or group…" value={sq} onChange={(e) => setSq(e.target.value)} autoFocus />
                </div>
                <div className="grid gap-1 max-h-[250px] overflow-y-auto overscroll-contain pr-1 -mr-1">
                  {students === null ? <p className={hint}>Loading…</p> : !list.length ? <p className={hint}>No matches</p> : list.map((s) => (
                    <button
                      key={s.id}
                      type="button"
                      className="grid grid-cols-[36px_minmax(0,1fr)_auto] gap-3 items-center p-1.5 pr-2.5 rounded-[14px] text-left cursor-pointer transition-colors duration-200 hover:bg-white/5"
                      style={{ '--hue': s.hue }}
                      onClick={() => { setSid(s.id); sound.tick(); }}
                    >
                      <Avatar name={s.full_name} size="sm" />
                      <div className="grid min-w-0"><b className="font-semibold text-[14px] truncate">{s.full_name}</b><small className="text-fg-3 text-[12px] truncate">{s.group_name}</small></div>
                      {s.tickets ? <span className={chip('hue', 'h-[22px] text-[11px]')}><Icon name="ticket" size={12} /> {s.tickets}</span> : null}
                    </button>
                  ))}
                </div>
              </>
            )}
          </div>

          <div className={field}>
            <span className={fieldLabel}>2. Number chosen by the student</span>
            <div className="flex gap-2">
              <input
                className={inp('font-display text-[22px] font-semibold tnum text-center w-28 flex-none', owner && 'border-absent/60 text-absent')}
                inputMode="numeric"
                placeholder="—"
                value={num}
                onChange={(e) => setNum(e.target.value.replace(/\D/g, '').slice(0, 3))}
              />
              <button type="button" className={btn({}, 'h-12 flex-1')} onClick={pickRandom} disabled={!free.length}>
                <Icon name="shuffle" size={17} /> Random free number
              </button>
            </div>
            {owner ? <p className={cn(hint, 'text-absent')}><Icon name="alert" size={14} /> Taken: {owner.full_name}</p> : null}
            <div className="grid grid-cols-[repeat(auto-fill,minmax(40px,1fr))] gap-1.5 max-h-[210px] overflow-y-auto overscroll-contain p-0.5">
              {free.map((x) => (
                <button
                  key={x}
                  type="button"
                  className={cn(TILE, 'text-[13px]', String(x) === num ? 'bg-volt text-volt-ink border border-transparent scale-105 shadow-[0_6px_18px_-6px_rgb(212_255_63/0.8)]' : TILE_FREE)}
                  onClick={() => { setNum(String(x)); sound.tick(); }}
                >
                  {x}
                </button>
              ))}
            </div>
            <p className={hint}>{plural(free.length, 'free number')}</p>
          </div>

          <div className={field}>
            <span className={fieldLabel}>3. Reason (optional)</span>
            <div className="flex gap-1.5 flex-wrap">
              {REASONS.map((r) => (
                <button key={r} type="button" className={chip('button', reason === r && 'bg-volt/15 border-volt/40 text-volt hover:bg-volt/20 hover:text-volt')} onClick={() => setReason(reason === r ? '' : r)}>{r}</button>
              ))}
            </div>
            <input className={inp()} value={reason} maxLength={120} onChange={(e) => setReason(e.target.value)} placeholder="Or write your own" />
          </div>
          <div className={formErr} role="alert">{err}</div>
          <button type="submit" hidden />
        </form>
      </SheetBody>
      <SheetFoot>
        <button className={btn({ variant: 'ghost' })} onClick={() => sheet.close()}><span>Cancel</span></button>
        <span className="flex-1" />
        <button ref={saveRef} className={btn({ variant: 'primary' })} onClick={save} disabled={busy}>
          <Icon name="ticket" size={18} /> <span data-keep>{numValid && !owner ? `Give ticket №${n}` : 'Give ticket'}</span>
        </button>
      </SheetFoot>
    </>
  );
}

// ───────────── Sozlamalar ─────────────
function openLotterySettings({ app, d, onSaved }) {
  openSheet({
    title: 'Lottery settings',
    content: (sheet) => <LotterySettings sheet={sheet} app={app} d={d} onSaved={onSaved} />,
  });
}

function LotterySettings({ sheet, app, d, onSaved }) {
  const [max, setMax] = useState(String(d.max));
  const [spins, setSpins] = useState(String(d.spins));
  const [err, setErr] = useState('');
  const save = async () => {
    setErr('');
    try {
      const s = await api.put('/api/settings', { lottery_max: Number(max), lottery_spins: Number(spins) });
      app.setSettings(s);
      toast('Saved');
      sheet.close();
      onSaved();
    } catch (e) { setErr(e.message); }
  };
  return (
    <>
      <SheetBody>
        <form className={form} onSubmit={(e) => { e.preventDefault(); save(); }}>
          <label className={field}>
            <span className={fieldLabel}>Ticket numbers: from 1 to …</span>
            <input className={inp('tnum')} inputMode="numeric" value={max} onChange={(e) => setMax(e.target.value.replace(/\D/g, '').slice(0, 3))} />
            <p className={hint}>Default is 100. Can't be lower than the highest number already given.</p>
          </label>
          <label className={field}>
            <span className={fieldLabel}>Number of drum spins</span>
            <input className={inp('tnum')} inputMode="numeric" value={spins} onChange={(e) => setSpins(e.target.value.replace(/\D/g, '').slice(0, 2))} />
            <p className={hint}>One winner per spin. You can also change this when the game starts.</p>
          </label>
          <div className={formErr} role="alert">{err}</div>
          <button type="submit" hidden />
        </form>
      </SheetBody>
      <SheetFoot>
        <span className="flex-1" />
        <button className={btn({ variant: 'primary' })} onClick={save}><Icon name="check" size={18} sw={2.2} /> <span data-keep>Save</span></button>
      </SheetFoot>
    </>
  );
}
