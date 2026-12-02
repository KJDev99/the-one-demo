// Ko'chirish: o'quvchini bir guruhdan boshqasiga "darvoza" orqali o'tkazish
import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { api } from '../lib/api.js';
import { sound } from '../lib/sound.js';
import { daysLabel, haptic, plural, reducedMotion, timeAgo } from '../lib/format.js';
import { Avatar, EmptyState, Icon } from '../components/ui.jsx';
import { toast } from '../components/overlays.jsx';
import { useApp } from '../app.jsx';
import { btn, chip, cn, displaySm, eyebrow, field, fieldLabel, inp, pageHead, secH2 } from '../lib/cn.js';
import { Select } from '../components/Select.jsx';

const HIST_URL = '/api/transfers?limit=25';

// Umumiy uslublar
// Bo'sh holat matni (p — brauzerdagi 1em chetlar bilan)
const padNote = 'my-[1em] px-4 py-7 text-fg-2';
// Guruh ustuni (`--hue` rangida)
const xcol = cn(
  'flex flex-col gap-3.5 p-4 rounded-card min-h-[440px] tablet:min-h-0 border border-[color:hsl(var(--hue)_70%_60%/0.2)]',
  'bg-[linear-gradient(180deg,hsl(var(--hue)_70%_50%/0.08),rgb(255_255_255/0.015)_50%)] transition-[border-color,box-shadow,background] duration-300',
);
const xlist = 'grid content-start gap-1.5 max-h-[460px] tablet:max-h-[340px] overflow-y-auto p-0.5';
// Darvoza orqali uchayotgan nusxa (imperativ qo'shiladi)
const XFLY = ['fixed', 'z-85', 'm-0', 'pointer-events-none', 'shadow-[0_20px_40px_-10px_rgb(0_0_0/0.8)]'];
// Portal halqalari: umumiy ko'rinish
const ringBase = cn(
  'absolute rounded-full bg-[conic-gradient(from_0deg,var(--color-volt),var(--color-violet),var(--color-cyan),var(--color-volt))]',
  '[-webkit-mask:radial-gradient(circle,transparent_60%,#000_61%_64%,transparent_65%)] [mask:radial-gradient(circle,transparent_60%,#000_61%_64%,transparent_65%)]',
  'calm:animate-none!',
);
const ringArmed = 'opacity-100 drop-shadow-[0_0_8px_var(--color-volt)]';

/** "Qayerga" uchun standart guruh: joriy tanlov yaroqli bo'lsa — o'zi, aks holda birinchisi */
const pickTo = (groups, fromId, toId) => {
  const others = groups.filter((g) => g.id !== fromId);
  return others.find((g) => g.id === toId) ? toId : others[0]?.id || null;
};

async function fetchTo(groups, toId) {
  if (!toId) return [];
  const g = groups.find((x) => x.id === toId);
  // boshqa o'qituvchining guruhi bo'lsa — ro'yxatni ko'ra olmaymiz, faqat sonini ko'rsatamiz
  if (!g?.mine) return null;
  return (await api.get(`/api/groups/${toId}`)).students;
}

export async function load(params) {
  const [groups, history] = await Promise.all([api.get('/api/groups-min'), api.get(HIST_URL)]);
  const mine = groups.filter((g) => g.mine);
  const q = params.query || {};
  const fromId = Number(q.from) || mine[0]?.id || null;
  if (!mine.length) return { groups, history, fromId: null, toId: null, fromStudents: [], toStudents: [], selected: [] };
  const toId = pickTo(groups, fromId, null);
  const [fromD, toStudents] = await Promise.all([api.get(`/api/groups/${fromId}`), fetchTo(groups, toId)]);
  const fromStudents = fromD.students;
  const selected = q.s && fromStudents.some((s) => s.id === Number(q.s)) ? [Number(q.s)] : [];
  return { groups, history, fromId, toId, fromStudents, toStudents, selected };
}

function XItem({ s, sel, ghost = false, arrived = false, ...rest }) {
  return (
    <div
      className={cn(
        'flex items-center gap-3 py-2 pr-3 pl-2 rounded-[16px] bg-white/[0.035] border border-line cursor-pointer select-none',
        '[transition:background-color_0.2s,border-color_0.2s,scale_0.3s_var(--ease-spring)] hover:bg-white/6 active:scale-98',
        sel && 'bg-[color:hsl(var(--hue)_90%_60%/0.13)] hover:bg-[color:hsl(var(--hue)_90%_60%/0.13)] border-[color:hsl(var(--hue)_90%_62%/0.5)]',
        ghost && 'cursor-default opacity-75',
        arrived && 'animate-arrive opacity-100 border-volt shadow-[0_0_24px_-6px_var(--color-volt)]',
      )}
      data-xitem=""
      data-id={s.id}
      role="checkbox"
      aria-checked={String(sel)}
      tabIndex={0}
      {...rest}
    >
      <span
        className={cn(
          'size-[22px] flex-none grid place-items-center rounded-[7px] border-[1.5px] border-line-2 text-transparent transition-all duration-250 ease-spring',
          sel && 'bg-[color:hsl(var(--hue)_95%_65%)] border-transparent text-[#07080b] scale-108',
          ghost && 'hidden',
        )}
      >
        <Icon name="check" size={14} sw={3} />
      </span>
      <Avatar name={s.full_name} size="sm" />
      <b className="font-semibold text-[14px] whitespace-nowrap overflow-hidden text-ellipsis">{s.full_name}</b>
    </div>
  );
}

function History({ hist }) {
  if (!hist.length) return <p className={padNote}>No transfers yet.</p>;
  return hist.map((t, i) => (
    <div className="grid grid-cols-[36px_1fr_auto] gap-3.5 items-center py-3 px-1 border-b border-line mobile:grid-cols-[36px_1fr]" key={t.id ?? i}>
      <Avatar name={t.full_name} size="sm" />
      <div className="min-w-0 grid gap-1.5">
        <b>{t.full_name}</b>
        <div className="flex items-center gap-2 flex-wrap text-fg-3">
          <span className={chip('hue')} style={{ '--hue': t.from_hue ?? 220 }}>{t.from_name || '—'}</span>
          <Icon name="arrowR" size={14} />
          <span className={chip('hue')} style={{ '--hue': t.to_hue ?? 220 }}>{t.to_name || '—'}</span>
        </div>
        {t.reason ? <small className="text-fg-3 text-[12.5px]">{t.reason}</small> : null}
      </div>
      <small className="text-fg-2 text-right text-[12px] leading-[1.5] mobile:col-start-2 mobile:text-left">
        {timeAgo(t.created_at)}{t.by_name ? <><br className="mobile:hidden" />{t.by_name}</> : null}
      </small>
    </div>
  ));
}

export default function Transfer({ params, data }) {
  const app = useApp();
  const [groups, setGroups] = useState(data.groups);
  const [hist, setHist] = useState(data.history);
  const [fromId, setFromId] = useState(data.fromId);
  const [toId, setToId] = useState(data.toId);
  const [fromStudents, setFromStudents] = useState(data.fromStudents);
  const [toStudents, setToStudents] = useState(data.toStudents);
  const [arrived, setArrived] = useState([]);
  const [selected, setSelected] = useState(() => new Set(data.selected));
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [gulp, setGulp] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [over, setOver] = useState(false);
  const [ghost, setGhost] = useState(null); // { name, n, x, y }

  const root = useRef(null);
  const portalRef = useRef(null);
  const fromList = useRef(null);
  const ghostRef = useRef(null);
  const alive = useRef(true);
  const reqFrom = useRef(0);
  const reqTo = useRef(0);
  const drag = useRef(null);
  const dragged = useRef(null); // sudralgan element id'si — keyingi click'ni e'tiborsiz qoldirish uchun

  // Hodisa ishlovchilari uchun eng so'nggi holat
  const cur = useRef({});
  cur.current = { groups, fromId, toId, selected, fromStudents, reason, busy };

  const mine = groups.filter((g) => g.mine);
  const fromG = groups.find((g) => g.id === fromId);
  const toG = groups.find((g) => g.id === toId);

  useEffect(() => () => { alive.current = false; }, []);

  async function loadFrom(id) {
    const n = ++reqFrom.current;
    try {
      const d = await api.get(`/api/groups/${id}`);
      if (!alive.current || n !== reqFrom.current) return;
      setFromStudents(d.students);
      setSelected((sel) => new Set([...sel].filter((x) => d.students.some((s) => s.id === x))));
    } catch (e) { if (alive.current) toast(e.message, { type: 'err' }); }
  }
  async function loadTo(id, newIds = []) {
    const n = ++reqTo.current;
    try {
      const list = await fetchTo(cur.current.groups, id);
      if (!alive.current || n !== reqTo.current) return;
      setToStudents(list);
      setArrived(newIds);
    } catch (e) { if (alive.current) toast(e.message, { type: 'err' }); }
  }

  function changeFrom(id) {
    const to = pickTo(groups, id, toId);
    setFromId(id);
    setSelected(new Set());
    setToId(to);
    setArrived([]);
    loadFrom(id);
    loadTo(to);
  }
  function changeTo(id) {
    setToId(id);
    setArrived([]);
    loadTo(id);
  }

  // Xuddi shu sahifada so'rov parametrlari o'zgarsa (#/transfer?from=..&s=..)
  const q = params.query || {};
  const qKey = `${q.from || ''}|${q.s || ''}`;
  const firstQ = useRef(true);
  useEffect(() => {
    if (firstQ.current) { firstQ.current = false; return; }
    const f = Number(q.from);
    if (f && f !== cur.current.fromId && groups.some((g) => g.id === f && g.mine)) changeFrom(f);
    if (q.s) setSelected(new Set([Number(q.s)]));
  }, [qKey]);

  const toggle = (id) => {
    setSelected((sel) => {
      const next = new Set(sel);
      if (next.has(id)) next.delete(id); else next.add(id);
      return next;
    });
    haptic(6);
  };

  async function flyThroughPortal(ids) {
    const els = ids.map((id) => fromList.current?.querySelector(`[data-xitem][data-id="${id}"]`)).filter(Boolean);
    if (reducedMotion() || !els.length || !portalRef.current) return;
    const portal = portalRef.current.getBoundingClientRect();
    const pc = { x: portal.left + portal.width / 2, y: portal.top + portal.height / 2 };
    setGulp(true);
    const anims = els.map((e, i) => {
      const r = e.getBoundingClientRect();
      const clone = e.cloneNode(true);
      clone.classList.add(...XFLY);
      Object.assign(clone.style, { left: r.left + 'px', top: r.top + 'px', width: r.width + 'px' });
      document.body.append(clone);
      e.style.visibility = 'hidden';
      const dx = pc.x - (r.left + r.width / 2);
      const dy = pc.y - (r.top + r.height / 2);
      return clone.animate([
        { transform: 'translate(0,0) scale(1)', opacity: 1, filter: 'blur(0)' },
        { transform: `translate(${dx * 0.6}px, ${dy * 0.6 - 30}px) scale(.8) rotate(-4deg)`, opacity: 1, offset: 0.55 },
        { transform: `translate(${dx}px, ${dy}px) scale(.05) rotate(-40deg)`, opacity: 0, filter: 'blur(4px)' },
      ], { duration: 720, delay: i * 70, easing: 'cubic-bezier(.5,0,.3,1)', fill: 'forwards' }).finished.then(() => clone.remove());
    });
    await Promise.all(anims);
    setTimeout(() => { if (alive.current) setGulp(false); }, 500);
  }

  const shiftCounts = (fromGid, toGid, n) => setGroups((gs) => gs.map((g) => (
    g.id === fromGid ? { ...g, student_count: g.student_count - n }
      : g.id === toGid ? { ...g, student_count: g.student_count + n } : g
  )));

  async function doTransfer(ids) {
    const { groups: gs, fromId: fid, toId: tid, fromStudents: fs, reason: rs, busy: b } = cur.current;
    if (!ids.length || !tid || b) return;
    const target = gs.find((g) => g.id === tid);
    const from = gs.find((g) => g.id === fid);
    const names = ids.map((id) => fs.find((s) => s.id === id)?.full_name).filter(Boolean);
    setBusy(true);
    try {
      await api.post('/api/transfers', { student_ids: ids, to_group_id: tid, reason: rs.trim() });
    } catch (e) {
      toast(e.message, { type: 'err' });
      setBusy(false);
      return;
    }
    sound.whoosh();
    haptic([10, 40, 20]);
    await flyThroughPortal(ids);
    if (alive.current) {
      shiftCounts(from.id, target.id, ids.length);
      setSelected(new Set());
      setReason('');
      try {
        const h = await api.get(HIST_URL);
        if (alive.current) setHist(h);
      } catch { /* tarix yangilanmadi */ }
      await Promise.all([loadFrom(fid), loadTo(tid, ids)]);
      if (alive.current) setBusy(false);
    }
    toast(ids.length === 1 ? `${names[0] || 'Student'} transferred` : `${plural(ids.length, 'student')} transferred`, {
      sub: `${from.name} → ${target.name}`,
      action: {
        label: 'Undo',
        onClick: async () => {
          try {
            await api.post('/api/transfers', { student_ids: ids, to_group_id: from.id, reason: 'Undone' });
          } catch (e) { toast(e.message, { type: 'err' }); return; }
          if (alive.current) {
            shiftCounts(target.id, from.id, ids.length);
            const h = await api.get(HIST_URL).catch(() => null);
            if (h && alive.current) setHist(h);
            await Promise.all([loadFrom(cur.current.fromId), loadTo(cur.current.toId)]);
          }
          toast('Transfer undone', { type: 'info' });
        },
      },
    });
  }
  const doRef = useRef(doTransfer);
  doRef.current = doTransfer;

  // ───── Sichqoncha bilan sudrab tashlash ─────
  useEffect(() => {
    const overTarget = (e) => document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-col="to"], [data-xgate]');
    const onMove = (e) => {
      const d = drag.current;
      if (!d) return;
      if (!d.started) {
        if (Math.hypot(e.clientX - d.x, e.clientY - d.y) < 8) return;
        d.started = true;
        dragged.current = d.id;
        const sel = cur.current.selected;
        const n = sel.has(d.id) ? sel.size : sel.size + 1;
        if (!sel.has(d.id)) toggle(d.id);
        setGhost({ name: d.name, n, x: e.clientX, y: e.clientY });
        setDragging(true);
      }
      if (ghostRef.current) ghostRef.current.style.transform = `translate(${e.clientX + 14}px, ${e.clientY + 10}px) rotate(-3deg)`;
      setOver(!!overTarget(e));
    };
    const onUp = (e) => {
      const d = drag.current;
      if (!d) return;
      drag.current = null;
      if (!d.started) return;
      setGhost(null);
      setDragging(false);
      setOver(false);
      if (overTarget(e) && cur.current.toId) doRef.current([...cur.current.selected]);
    };
    addEventListener('pointermove', onMove);
    addEventListener('pointerup', onUp);
    return () => { removeEventListener('pointermove', onMove); removeEventListener('pointerup', onUp); };
  }, []);

  const onItemDown = (e, s) => {
    if (e.pointerType !== 'mouse' || e.button !== 0) return;
    drag.current = { id: s.id, name: s.full_name, x: e.clientX, y: e.clientY, started: false };
  };
  const onItemClick = (s) => {
    if (dragged.current === s.id) { dragged.current = null; return; }
    dragged.current = null;
    toggle(s.id);
  };
  const onItemKey = (e, s) => {
    if (e.key === ' ' || e.key === 'Enter') { e.preventDefault(); toggle(s.id); }
  };

  const n = selected.size;
  const armed = n > 0 && !!toId;
  const others = groups.filter((g) => g.id !== fromId);
  const opt = (g, group) => ({ value: g.id, label: g.name + (g.teacher_name && !g.mine ? ' — ' + g.teacher_name : ''), hint: g.student_count, group });
  const myOthers = others.filter((g) => g.mine);
  const rest = others.filter((g) => !g.mine);
  const toOptions = app.user.role === 'admin'
    ? others.map((g) => opt(g))
    : [...myOthers.map((g) => opt(g, 'My groups')), ...rest.map((g) => opt(g, 'Other groups'))];

  const history = (
    <section className="mt-[38px]">
      <div className="flex items-center justify-between gap-3.5 flex-wrap mb-4"><h2 className={secH2}>Recent transfers</h2></div>
      <div className="grid gap-1" data-hist><History hist={hist} /></div>
    </section>
  );

  const head = (
    <section className={pageHead}>
      <p className={eyebrow}><Icon name="transfer" size={14} /> Quick action</p>
      <h1 className={displaySm}>Transfer</h1>
      <p className="max-w-[640px] mt-2.5 mb-0 text-fg-2">Pick students and send them through the <b>gate</b> to another group. On a computer, you can also drag and drop the cards.</p>
    </section>
  );

  if (!mine.length) {
    return (
      <div>
        {head}
        <EmptyState title="You don't have any groups yet" text="Create a group first to transfer students." />
        {history}
      </div>
    );
  }

  let toBody;
  if (!toId) toBody = <p className={cn(padNote, 'text-center justify-center')}>No other groups</p>;
  else if (toStudents == null) {
    toBody = (
      <div className="grid justify-items-center text-center gap-2 py-10 px-4 text-fg-2">
        <Icon name="users" size={26} className="text-[hsl(var(--hue)_90%_70%)]" />
        <b className="text-fg font-display text-[17px] font-semibold leading-[normal]">{toG?.name}</b>
        <span className="text-[13px]">{toG?.teacher_name || ''} · {plural(toG?.student_count ?? 0, 'student')}{toG?.days?.length ? ' · ' + daysLabel(toG.days) : ''}{toG?.time ? ' · ' + toG.time : ''}</span>
      </div>
    );
  } else if (toStudents.length) {
    toBody = toStudents.map((s) => <XItem key={s.id} s={s} sel={false} ghost arrived={arrived.includes(s.id)} />);
  } else toBody = <p className={cn(padNote, 'text-center justify-center')}>This group is empty for now</p>;

  return (
    <div className={cn(dragging && 'cursor-grabbing select-none')} ref={root}>
      {head}
      <div className="grid grid-cols-[1fr_150px_1fr] gap-4 items-stretch mt-6 tablet:grid-cols-1">
        <div className={xcol} data-col="from" style={{ '--hue': fromG?.hue ?? 75 }}>
          <div className="grid gap-2"><span className={eyebrow}>From</span>
            <Select aria-label="From group" data-from className="font-semibold" value={fromId ?? ''} options={mine.map((g) => ({ value: g.id, label: g.name, hint: g.student_count }))} onChange={(v) => changeFrom(Number(v))} />
          </div>
          <div className={xlist} data-from-list ref={fromList}>
            {fromStudents.length
              ? fromStudents.map((s) => (
                <XItem
                  key={s.id}
                  s={s}
                  sel={selected.has(s.id)}
                  onClick={() => onItemClick(s)}
                  onKeyDown={(e) => onItemKey(e, s)}
                  onPointerDown={(e) => onItemDown(e, s)}
                />
              ))
              : <p className={cn(padNote, 'text-center justify-center')}>No students in this group</p>}
          </div>
        </div>
        <div className="flex flex-col items-center justify-center gap-4 text-center tablet:flex-row tablet:justify-center tablet:py-1" data-xgate="">
          <div className={cn('relative size-28 tablet:size-[72px]', gulp && 'animate-gulp')} ref={portalRef} aria-hidden="true">
            <i className={cn(ringBase, 'inset-0', armed ? cn('animate-[spin_1.6s_linear_infinite]', ringArmed) : 'animate-[spin_6s_linear_infinite] opacity-55')} />
            <i
              className={cn(
                ringBase,
                'inset-[14px] tablet:inset-[10px]',
                armed ? cn('animate-[spin_1.1s_linear_infinite_reverse]', ringArmed) : 'animate-[spin_4s_linear_infinite_reverse] opacity-40',
              )}
            />
            <i
              className={cn(
                ringBase,
                'inset-[28px] tablet:inset-[19px]',
                armed ? cn('animate-[spin_0.8s_linear_infinite]', ringArmed) : 'animate-[spin_2.6s_linear_infinite] opacity-35',
              )}
            />
            <b
              className={cn(
                'absolute inset-10 tablet:inset-[26px] rounded-full bg-[radial-gradient(circle,#fff,rgb(212_255_63/0.5)_40%,transparent_70%)]',
                '[transition:opacity_0.4s,scale_0.4s_var(--ease-spring)]',
                armed ? 'opacity-90 scale-130' : 'opacity-35',
              )}
            />
          </div>
          <button className={btn({ variant: 'primary', size: 'lg' }, 'px-5')} data-go disabled={!armed || busy} onClick={() => doTransfer([...selected])}>
            <Icon name="arrowR" size={20} sw={2.2} /><span>Transfer</span>
          </button>
          <small className="text-fg-2 [font-size:smaller]" data-count>{n ? `${plural(n, 'student')} selected` : 'Select students'}</small>
        </div>
        <div
          className={cn(xcol, over && 'border-[color:hsl(var(--hue)_90%_65%/0.7)] shadow-[0_0_0_4px_hsl(var(--hue)_90%_60%/0.12),0_0_60px_-20px_hsl(var(--hue)_90%_60%/0.6)]')}
          data-col="to"
          style={{ '--hue': toG?.hue ?? 262 }}
        >
          <div className="grid gap-2"><span className={eyebrow}>To</span>
            <Select aria-label="To group" data-to className="font-semibold" value={toId ?? ''} placeholder="Choose a group" options={toOptions} onChange={(v) => changeTo(Number(v))} />
          </div>
          <div className={xlist} data-to-list>{toBody}</div>
        </div>
      </div>
      <label className={cn(field, 'max-w-[560px] mt-[18px] mx-auto')}><span className={fieldLabel}>Reason (optional)</span>
        <input className={inp()} data-reason maxLength={200} placeholder="e.g. Level up — moving to a higher group" value={reason} onChange={(e) => setReason(e.target.value)} />
      </label>
      {history}
      {ghost ? createPortal(
        <div
          className={cn(
            'fixed left-0 top-0 z-85 flex items-center gap-2.5 py-2 pr-3.5 pl-2 rounded-[16px] bg-[rgb(28_32_42/0.95)] border border-volt pointer-events-none',
            'shadow-[0_20px_40px_-10px_rgb(0_0_0/0.8),0_0_30px_-8px_var(--color-volt)] font-semibold text-[14px]',
          )}
          ref={ghostRef} style={{ transform: `translate(${ghost.x + 14}px, ${ghost.y + 10}px) rotate(-3deg)` }}>
          <Avatar name={ghost.name} size="sm" /><b>{ghost.name}</b>
          {ghost.n > 1 ? <span className="py-[3px] px-[7px] rounded-full bg-volt text-volt-ink font-display text-[11px] font-bold leading-[normal]">+{ghost.n - 1}</span> : null}
        </div>,
        document.body,
      ) : null}
    </div>
  );
}
