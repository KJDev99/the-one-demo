// Baholash: har bir o'quvchiga ball (5/10 ballik — "sharchalar", 100 ballik — slayder)
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { sound } from '../lib/sound.js';
import { addDays, fmtDate, fmtScore, haptic, notifySummary, plural, scoreColor, STATUS, todayISO } from '../lib/format.js';
import { useApp, useDirtyGuard } from '../app.jsx';
import { Avatar, Icon, Skeleton, sparks } from '../components/ui.jsx';
import { confirmDialog, toast } from '../components/overlays.jsx';
import { DateStrip, SaveBar } from './common.jsx';
import { chip, cn, iconBtn, inp } from '../lib/cn.js';

// Qator: ism (b) va "yaltirash" (.pulsed — JS qo'shadi)
const NAME_B = 'font-semibold whitespace-nowrap overflow-hidden text-ellipsis';
const PULSED =
  "[&.pulsed]:after:content-[''] [&.pulsed]:after:absolute [&.pulsed]:after:inset-0 [&.pulsed]:after:-z-1 " +
  '[&.pulsed]:after:bg-[linear-gradient(90deg,transparent,rgb(255_255_255/0.12),transparent)] [&.pulsed]:after:animate-sweep';
const RANGE = cn(
  'flex-1 m-0.5 appearance-none h-2 rounded-[8px] cursor-pointer bg-[linear-gradient(90deg,var(--c)_var(--p),rgb(255_255_255/0.1)_var(--p))]',
  '[&::-webkit-slider-thumb]:appearance-none [&::-webkit-slider-thumb]:size-[22px] [&::-webkit-slider-thumb]:rounded-full [&::-webkit-slider-thumb]:bg-white',
  '[&::-webkit-slider-thumb]:shadow-[0_0_0_4px_var(--c),0_4px_12px_rgb(0_0_0/0.5)]',
  '[&::-moz-range-thumb]:size-[22px] [&::-moz-range-thumb]:rounded-full [&::-moz-range-thumb]:bg-white [&::-moz-range-thumb]:border-0',
  '[&::-moz-range-thumb]:shadow-[0_0_0_4px_var(--c)]',
);

const same = (a, b) => (a?.score ?? null) === (b?.score ?? null) && (a?.note || '') === (b?.note || '');
const changesOf = (students, rec, saved) => {
  const out = [];
  for (const s of students) {
    if (!same(rec[s.id], saved[s.id])) out.push({ student_id: s.id, score: rec[s.id]?.score ?? null, note: rec[s.id]?.note || null });
  }
  return out;
};
const clone = (o) => JSON.parse(JSON.stringify(o));

export default function GroupGrades({ G }) {
  const app = useApp() || G.app;
  const S = app.settings;
  const max = Number(S.grade_max) || 5;
  const low = Number(S.low_threshold);
  const students = G.students;

  const [date, setDate] = useState(() => G.date || todayISO());
  const [loaded, setLoaded] = useState(false);
  const [rec, setRec] = useState({});
  const [saved, setSaved] = useState({});
  const [att, setAtt] = useState({});
  const [recent, setRecent] = useState({});
  const [marked, setMarked] = useState([]);
  const [openNote, setOpenNote] = useState(null);
  const [busy, setBusy] = useState(false);
  const [pulse, setPulse] = useState(null);

  const box = useRef(null);
  const saveRef = useRef(null);
  const R = useRef({});
  R.current = { rec, saved, students };

  const ch = changesOf(students, rec, saved);
  const dirty = ch.length > 0;
  const barTitle = useRef('');
  if (dirty) barTitle.current = plural(ch.length, 'change');
  useDirtyGuard(() => changesOf(R.current.students, R.current.rec, R.current.saved).length > 0);

  // ───── Yuklash ─────
  useEffect(() => {
    let alive = true;
    Promise.all([
      api.get(`/api/groups/${G.id}/grades?date=${date}`),
      api.get(`/api/groups/${G.id}/attendance?date=${date}`),
    ]).then(([d, a]) => {
      if (!alive || d.date !== date) return;
      const r = {};
      for (const [sid, v] of Object.entries(d.records)) r[sid] = { score: v.score, note: v.note || '' };
      setRec(r);
      setSaved(clone(r));
      setAtt(d.attendance);
      setRecent(d.recent);
      setMarked(a.marked_dates);
      setOpenNote(null);
      setLoaded(true);
    }).catch((ex) => { if (alive) toast(ex.message, { type: 'err' }); });
    return () => { alive = false; };
  }, [G.id, date]);

  const pickDate = async (d) => {
    if (changesOf(students, R.current.rec, R.current.saved).length) {
      if (!(await confirmDialog({ title: 'You have unsaved grades', text: 'If you switch days, they will be lost.', ok: 'Switch', danger: true }))) return;
    }
    setDate(d);
    if (G.setDate) G.setDate(d); else G.date = d;
  };

  // Baho qo'yilgan qatorda "yaltirash" animatsiyasini qayta boshlash
  useLayoutEffect(() => {
    if (!pulse) return;
    const row = box.current?.querySelector(`[data-grow][data-id="${pulse.id}"]`);
    if (!row) return;
    row.classList.remove('pulsed');
    void row.offsetWidth;
    row.classList.add('pulsed');
  }, [pulse]);

  const patch = (sid, fn) => setRec((r) => {
    const cur = r[sid] || { score: null, note: '' };
    const next = fn(cur);
    const n = { ...r };
    if (next) n[sid] = next; else delete n[sid];
    return n;
  });

  function setScore(sid, v) {
    patch(sid, (cur) => (v == null && !cur.note ? null : { ...cur, score: v }));
    if (v != null) setPulse((p) => ({ id: sid, n: (p?.n || 0) + 1 }));
    haptic(v != null && v <= low ? [10, 30, 10] : 8);
  }

  const onOrb = (sid, v) => {
    setScore(sid, rec[sid]?.score === v ? null : v);
    sound.tick(v > low);
  };
  const onRange = (sid, raw) => {
    const v = raw === '' ? null : Math.max(0, Math.min(max, Number(raw)));
    patch(sid, (cur) => ({ ...cur, score: v }));
  };
  const onNote = (sid, val) => patch(sid, (cur) => ({ ...cur, note: val }));

  // ───── Saqlash ─────
  async function save() {
    const list = changesOf(students, R.current.rec, R.current.saved);
    if (!list.length) return;
    const d = date;
    setBusy(true);
    try {
      const r = await api.put(`/api/groups/${G.id}/grades`, { date: d, records: list });
      setSaved(clone(R.current.rec));
      sparks(saveRef.current);
      sound.tick(true);
      toast('Grades saved', { sub: notifySummary(r.notify) || fmtDate(d) });
      setMarked((m) => (m.includes(d) ? m : [...m, d]));
      app.refreshBadge?.();
      G.reload().catch(() => {});
    } catch (ex) {
      toast(ex.message, { type: 'err' });
    } finally {
      setBusy(false);
    }
  }
  const reset = () => { setRec(clone(saved)); setOpenNote(null); };

  // ───── O'rtacha va saqlash paneli ─────
  const vals = students.map((s) => rec[s.id]?.score).filter((v) => v != null);
  let avg = null;
  if (vals.length) {
    const a = vals.reduce((x, y) => x + y, 0) / vals.length;
    avg = <>Average <b className="font-display text-base font-semibold leading-normal" style={{ color: scoreColor(a, max) }}>{fmtScore(Math.round(a * 10) / 10)}</b> · {vals.length}/{students.length} graded</>;
  }

  let barSub = '';
  if (dirty && S.notify_low) {
    const lows = ch.filter((c) => c.score != null && c.score <= low && (saved[c.student_id]?.score == null || saved[c.student_id].score > low));
    if (lows.length) {
      const unlinked = lows.filter((c) => !students.find((s) => s.id === c.student_id)?.tg_links).length;
      barSub = date < addDays(todayISO(), -1)
        ? 'Past date — no messages will be sent'
        : <><Icon name="bell" size={13} sw={2.2} /> {plural(lows.length, 'parent')} will get a low-grade alert{unlinked ? <> <em>({unlinked} not connected)</em></> : null}</>;
    }
  }

  // ───── Ko'rinish ─────
  const trail = (sid) => {
    const r = (recent[sid] || []).slice(0, 8).reverse();
    if (!r.length) return <span className="inline-flex items-end gap-[3px] h-auto text-[11.5px] text-fg-3">no grades yet</span>;
    return (
      <span className="inline-flex items-end gap-[3px] h-[18px]" title="Recent grades">
        {r.map((x, i) => (
          <i
            key={i}
            className="w-1.5 h-[calc(var(--v)*100%)] rounded-[2px] bg-(--c) opacity-85"
            style={{ '--v': Math.max(0.12, x.score / x.max), '--c': scoreColor(x.score, x.max) }}
            title={`${fmtDate(x.date, { weekday: false })}: ${fmtScore(x.score)}/${fmtScore(x.max)}`}
          />
        ))}
      </span>
    );
  };

  const input = (s) => {
    const v = rec[s.id]?.score;
    if (max <= 10) {
      return (
        <div
          className={cn('flex gap-1.5 mobile:col-span-full mobile:row-2 mobile:justify-between mobile:w-full', max > 5 && 'mobile:gap-1')}
          role="radiogroup" aria-label={`${s.full_name} grade`}>
          {Array.from({ length: max }, (_, i) => i + 1).map((n) => (
            <button
              key={n}
              className={cn(
                'flex-none rounded-full border border-white/12 bg-white/[0.03] text-fg-2 font-display font-semibold leading-none cursor-pointer',
                '[transition:transform_0.35s_var(--ease-spring),background-color_0.2s,color_0.2s,border-color_0.2s,box-shadow_0.3s]',
                max > 5 ? 'size-[34px] text-[12.5px] mobile:size-[30px]' : 'size-[42px] text-[15px] mobile:size-12',
                v === n
                  ? 'bg-(--c) text-[#07080b] border-transparent [transform:scale(1.1)] shadow-[0_0_0_5px_color-mix(in_srgb,var(--c)_22%,transparent),0_10px_26px_-6px_var(--c)]'
                  : 'hover:[transform:translateY(-3px)] hover:border-(--c) hover:text-(--c) active:[transform:scale(0.88)]',
              )}
              data-v={n}
              style={{ '--c': scoreColor(n, max) }}
              role="radio"
              aria-checked={v === n}
              onClick={() => onOrb(s.id, n)}
            >
              {n}
            </button>
          ))}
        </div>
      );
    }
    return (
      <div
        className="flex items-center gap-3 w-[min(320px,42vw)] mobile:col-span-full mobile:row-2 mobile:justify-between mobile:w-full"
        style={{ '--c': v == null ? 'var(--color-fg-3)' : scoreColor(v, max), '--p': `${v ?? 0}%` }}>
        <input className={RANGE} type="range" min="0" max={max} step="1" value={v ?? 0} aria-label={`${s.full_name} score`} onChange={(e) => onRange(s.id, e.target.value)} />
        <input className={inp('w-[70px] h-10 text-center px-1.5 font-display text-[15px] font-semibold leading-normal')} type="number" min="0" max={max} value={v ?? ''} placeholder="—" onChange={(e) => onRange(s.id, e.target.value)} />
      </div>
    );
  };

  const row = (s, i) => {
    const r = rec[s.id];
    const a = att[s.id];
    const isLow = r?.score != null && r.score <= low;
    const cls = cn(
      'relative isolate grid grid-cols-[44px_minmax(0,1fr)_auto_40px] gap-3.5 items-center py-2.5 pr-2 pl-[11px] rounded-panel border border-line overflow-hidden',
      'transition-[background,border-color,opacity] duration-300 animate-[rise_0.45s_var(--ease-smooth)_both] [animation-delay:var(--d)]',
      'mobile:grid-cols-[38px_minmax(0,1fr)_36px] mobile:gap-y-2.5',
      PULSED,
      isLow ? 'border-absent/30 bg-[linear-gradient(90deg,rgb(255_77_106/0.1),rgb(255_255_255/0.02)_60%)]' : 'bg-white/[0.026]',
      (a === 'absent' || a === 'excused') && 'opacity-55 hover:opacity-100',
      pulse?.id === s.id && 'pulsed',
    );
    return (
      <div key={s.id} className={cls} data-grow="" data-id={s.id} style={{ '--d': `${Math.min(i, 16) * 25}ms` }}>
        <Avatar name={s.full_name} className="mobile:[--s:38px]!" />
        <div className="min-w-0 grid gap-1.5">
          <b className={NAME_B}>{s.full_name}</b>
          <div className="flex items-center gap-2.5 min-w-0">
            {a ? (
              <span
                className="font-sans text-[11px] font-semibold leading-none py-1 px-[7px] rounded-[6px] text-(--c) bg-[color-mix(in_srgb,var(--c)_15%,transparent)]"
                style={{ '--c': STATUS[a].c }}>{STATUS[a].l}</span>
            ) : null}
            {trail(s.id)}
          </div>
        </div>
        {input(s)}
        <button
          className={iconBtn('mobile:col-3 mobile:row-1', r?.note && 'text-volt hover:text-volt')} aria-label="Note" onClick={() => setOpenNote((o) => (o === s.id ? null : s.id))}>
          <Icon name="note" size={18} />
        </button>
        {openNote === s.id ? (
          <div className="col-span-full animate-[rise_0.3s_var(--ease-smooth)]">
            <input
              className={inp()}
              autoFocus
              maxLength={200}
              placeholder="Note (also shown in the parent message)"
              value={r?.note || ''}
              onChange={(e) => onNote(s.id, e.target.value)}
              onKeyDown={(e) => { if (e.key === 'Enter') setOpenNote(null); }}
            />
          </div>
        ) : null}
      </div>
    );
  };

  let body;
  if (!loaded) body = <Skeleton />;
  else if (!students.length) body = <p className="my-[1em] px-4 py-7 text-fg-2 text-center justify-center">No students in this group yet.</p>;
  else body = <div className="grid gap-[7px]">{students.map((s, i) => row(s, i))}</div>;

  return (
    <div ref={box}>
      <div className="flex items-end gap-4 flex-wrap mobile:flex-col mobile:flex-nowrap mobile:items-stretch mobile:gap-2 mobile:[&>*]:min-w-0 mobile:[&>*]:max-w-full">
        <div className="flex-1 min-w-0">
          <DateStrip date={date} days={G.group.days || []} marked={marked} onPick={pickDate} />
        </div>
      </div>
      <div className="flex items-center flex-wrap gap-2 mt-3.5 mb-4">
        <span className={chip()}><Icon name="star" size={14} sw={2} /> {max}-point scale</span>
        {S.notify_low
          ? <span className={chip('warn')}><Icon name="bell" size={14} sw={2} /> {low} or below → parent alert</span>
          : <span className={chip()}><Icon name="bellOff" size={14} /> Low-grade alerts are off</span>}
        <span className="flex-1" />
        <span className="text-[13.5px] text-fg-2">{avg}</span>
      </div>
      <div data-body="">{body}</div>
      <SaveBar show={dirty} title={barTitle.current} sub={barSub} busy={busy} saveRef={saveRef} onSave={() => save()} onReset={reset} />
    </div>
  );
}
