// Bosh sahifa: salomlashuv, bugungi darslar chizig'i, guruhlar "orbitalari"
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { daysLabel, fromMin, hm, isoWeekday, longDate, nowMin, plural, prefs, reducedMotion, STATUS, todayISO, toMin } from '../lib/format.js';
import { useApp, useNow } from '../app.jsx';
import { Avatar, CountUp, EmptyState, Icon, Segment } from '../components/ui.jsx';
import { openGroupForm } from './forms.jsx';
import { btn, chip, cn, eyebrow } from '../lib/cn.js';

export async function load() {
  return api.get('/api/groups');
}

function greeting(h) {
  if (h < 5) return 'Good night';
  if (h < 11) return 'Good morning';
  if (h < 18) return 'Good afternoon';
  return 'Good evening';
}

// Orbita klasslari
const O_RING = 'fill-none stroke-[hsl(var(--hue)_80%_72%/0.22)] stroke-1';
const O_SPIN = 'origin-[60px_60px] calm:animate-none';
const DOT = {
  present: 'fill-present [filter:drop-shadow(0_0_3px_var(--color-present))]',
  late: 'fill-late [filter:drop-shadow(0_0_3px_var(--color-late))]',
  absent: 'fill-absent [filter:drop-shadow(0_0_4px_var(--color-absent))]',
  excused: 'fill-excused',
};

function Orbit({ g }) {
  const n = g.orbit.length;
  const innerN = n <= 7 ? n : Math.ceil(n * 0.42);
  const inner = g.orbit.slice(0, innerN);
  const outer = g.orbit.slice(innerN);
  const dot = (s, i, len, r) => {
    const a = (i / Math.max(1, len)) * Math.PI * 2 - Math.PI / 2;
    return (
      <circle key={s.id ?? i} className={cn('fill-white/32 [transition:r_0.3s]', DOT[s.status])} cx={(60 + Math.cos(a) * r).toFixed(1)} cy={(60 + Math.sin(a) * r).toFixed(1)} r="3.6">
        <title>{s.name}{s.status ? ' — ' + STATUS[s.status].l : ''}</title>
      </circle>
    );
  };
  return (
    <svg className="block w-[116px] h-[116px] overflow-visible mobile:w-[92px] mobile:h-[92px]" viewBox="0 0 120 120" aria-hidden="true">
      <circle className={O_RING} cx="60" cy="60" r="31" />
      <circle className={cn(O_RING, '[stroke-dasharray:2_5]')} cx="60" cy="60" r="51" />
      <g className={cn(O_SPIN, 'animate-[spin_38s_linear_infinite] group-hover/gcard:[animation-duration:9s]')}>
        {inner.map((s, i) => dot(s, i, inner.length, 31))}
      </g>
      <g className={cn(O_SPIN, 'animate-[spin_64s_linear_infinite_reverse] group-hover/gcard:[animation-duration:15s]')}>
        {outer.map((s, i) => dot(s, i, outer.length, 51))}
      </g>
      <circle className="fill-[hsl(var(--hue)_100%_60%/0.18)] [filter:blur(6px)]" cx="60" cy="60" r="22" />
      <circle className="fill-[hsl(var(--hue)_100%_68%)] [filter:drop-shadow(0_0_10px_hsl(var(--hue)_100%_55%/0.9))]" cx="60" cy="60" r="16" />
      <text className="font-display text-[13px] font-bold leading-[normal] fill-[#06070a]" x="60" y="60" dy=".36em" textAnchor="middle">{n}</text>
    </svg>
  );
}

// Guruh kartasi (asos) — "Yangi guruh" tugmasi ham shu asosda
const GCARD = cn(
  'group/gcard relative grid grid-cols-[116px_1fr] gap-[18px] items-center pt-[18px] pr-5 pb-[18px] pl-4 rounded-card',
  'no-underline text-inherit overflow-hidden isolate will-change-transform border border-line',
  'bg-[linear-gradient(165deg,rgb(255_255_255/0.055),rgb(255_255_255/0.015)_60%)]',
  'shadow-[inset_0_1px_0_rgb(255_255_255/0.05),0_30px_60px_-40px_rgb(0_0_0/0.9)]',
  '[transition:transform_0.6s_var(--ease-spring-soft),border-color_0.3s,box-shadow_0.4s]',
  'data-tilt:[transition:transform_0.15s_linear,border-color_0.3s,box-shadow_0.4s]',
  'animate-rise [animation-delay:var(--d,0ms)]',
  'hover:border-[hsl(var(--hue)_90%_62%/0.35)] hover:shadow-[inset_0_1px_0_rgb(255_255_255/0.07),0_30px_70px_-30px_hsl(var(--hue)_90%_40%/0.5)]',
  'mobile:grid-cols-[92px_1fr] mobile:gap-3 mobile:pt-4 mobile:pr-3.5 mobile:pb-4 mobile:pl-2.5',
);
// "Yangi guruh" kartasi (eski CSS'da mobil `.gcard` qoidasi uni ham 92px+1fr ustunga o'tkazardi — saqlandi)
const GCARD_NEW = cn(
  GCARD,
  'border-dashed border-line-2 bg-none bg-transparent grid-cols-1 justify-items-center text-center gap-1.5 min-h-[190px] cursor-pointer text-fg-2',
  'hover:border-volt/50 hover:text-fg hover:bg-volt/3',
);
const G_GLOW = cn(
  'absolute -z-1 -left-[70px] -top-[70px] w-[260px] h-[260px] rounded-full pointer-events-none',
  'bg-[radial-gradient(circle,hsl(var(--hue)_100%_60%/0.22),transparent_66%)]',
  '[transition:transform_0.6s_var(--ease-smooth),opacity_0.4s] group-hover/gcard:[transform:scale(1.25)]',
);
const G_TODAY = 'inline-flex items-center gap-[7px] h-[26px] px-2.5 rounded-full whitespace-nowrap font-sans text-[11.5px] font-semibold leading-none border';
const G_TODAY_HUE = 'text-[hsl(var(--hue)_100%_80%)] bg-[hsl(var(--hue)_90%_60%/0.13)] border-[hsl(var(--hue)_90%_60%/0.3)]';
const G_META = 'inline-flex items-center gap-1.5';
const G_STAT_B = 'block font-display text-[17px] font-semibold leading-none tracking-[-0.02em] tnum';
const G_STAT_S = 'block mt-1.5 text-[10.5px] tracking-[0.1em] uppercase text-fg-3';
const GN_RING = 'absolute rounded-full border border-dashed border-volt/35';

function GroupCard({ g, i, admin, uid, hide }) {
  const wd = isoWeekday(todayISO());
  const isToday = g.days.includes(wd) && g.time;
  const m = nowMin();
  const live = isToday && m >= toMin(g.time) && m < toMin(g.time) + (g.duration || 90);
  const present = g.orbit.filter((s) => s.status === 'present' || s.status === 'late').length;
  return (
    <a
      className={cn(GCARD, hide && 'hidden')}
      href={`#/group/${g.id}${isToday ? '/attendance' : ''}`}
      style={{ '--hue': g.hue, '--d': `${i * 55}ms` }}
      data-gcard=""
      data-mine={String(g.teacher_id === uid)}
    >
      <div className={G_GLOW} />
      <div><Orbit g={g} /></div>
      <div className="min-w-0">
        <div className="flex flex-wrap gap-1.5">
          {isToday ? (
            <span className={cn(G_TODAY, live ? 'bg-volt text-volt-ink border-transparent' : G_TODAY_HUE)}>
              <i className={cn('w-1.5 h-1.5 rounded-full bg-current', live && 'animate-blink')} />
              {live ? 'In class now' : g.today_marked ? 'Marked' : 'Today ' + g.time}
            </span>
          ) : null}
          {g.level ? <span className={chip()}>{g.level}</span> : null}
        </div>
        <h3
          className={cn(
            'mt-2.5 mb-2 font-display text-[19px] font-semibold leading-[1.15] tracking-[-0.025em] overflow-hidden text-ellipsis whitespace-nowrap',
            'mobile:text-[17px] mobile:whitespace-normal',
          )}
        >
          {g.name}
        </h3>
        <div className="flex flex-wrap gap-x-3.5 gap-y-1.5 text-fg-2 text-[13px]">
          {g.days.length ? <span className={G_META}><Icon name="calendar" size={14} className="text-fg-3" />{daysLabel(g.days)}</span> : null}
          {g.time ? <span className={G_META}><Icon name="clock" size={14} className="text-fg-3" />{g.time}</span> : null}
        </div>
        {admin && g.teacher_name ? (
          <div className="flex items-center gap-2 mt-2.5 text-[13px] text-fg-2">
            <Avatar name={g.teacher_name} size="xs" className="rounded-[8px]" />{g.teacher_name}
          </div>
        ) : null}
        <div className="flex gap-[22px] mt-3.5 pt-3.5 border-t border-line mobile:gap-4">
          <div><b className={G_STAT_B}>{g.att_rate == null ? '—' : g.att_rate + '%'}</b><small className={G_STAT_S}>Attendance</small></div>
          <div><b className={G_STAT_B}>{g.avg_grade == null ? '—' : g.avg_grade}</b><small className={G_STAT_S}>Average</small></div>
          <div><b className={G_STAT_B}>{g.today_marked ? `${present}/${g.student_count}` : '—'}</b><small className={G_STAT_S}>Today</small></div>
        </div>
      </div>
    </a>
  );
}

function Timeline({ todays }) {
  const scroll = useRef(null);
  const needleRef = useRef(null);
  const now = useNow(15000);

  // Oraliq — darslarga moslashadi (+ hozirgi vaqt ish kuni ichida bo'lsa)
  let T0 = Infinity, T1 = -Infinity;
  for (const g of todays) {
    T0 = Math.min(T0, Math.floor((toMin(g.time) - 45) / 60) * 60);
    T1 = Math.max(T1, Math.ceil((toMin(g.time) + (g.duration || 90) + 45) / 60) * 60);
  }
  const nm = nowMin();
  if (nm >= 7 * 60 && nm <= 23 * 60) { T0 = Math.min(T0, Math.floor(nm / 60) * 60); T1 = Math.max(T1, Math.ceil((nm + 1) / 60) * 60); }
  if (T1 - T0 < 6 * 60) T1 = Math.min(24 * 60, T0 + 6 * 60);
  const span = T1 - T0;

  // mobil: hozirgi vaqtga aylantirish
  useLayoutEffect(() => {
    const sc = scroll.current;
    const nd = needleRef.current;
    if (sc && nd && sc.scrollWidth > sc.clientWidth) sc.scrollLeft = nd.offsetLeft - sc.clientWidth / 2;
  }, []);

  if (!todays.length) {
    return (
      <div className="flex items-center gap-3.5 px-6 py-[22px] rounded-panel border border-dashed border-line-2 text-fg-2">
        <Icon name="moon" size={20} />
        <div><b className="block text-fg">No classes today</b><span className="text-[13.5px]">Rest is part of learning too ✨</span></div>
      </div>
    );
  }

  const lanes = [];
  const items = todays.map((g) => {
    const s = toMin(g.time), e = s + (g.duration || 90);
    let lane = lanes.findIndex((end) => end <= s);
    if (lane < 0) { lane = lanes.length; lanes.push(e); } else lanes[lane] = e;
    return { g, s, e, lane };
  });
  const hours = [];
  for (let m = T0; m <= T1; m += 60) hours.push(m);
  const mNow = now.getHours() * 60 + now.getMinutes() + now.getSeconds() / 60;
  const p = (mNow - T0) / span;

  return (
    <div className="overflow-x-auto overflow-y-hidden rounded-panel no-scrollbar" ref={scroll}>
      <div className={TL_TRACK} style={{ '--lanes': lanes.length }}>
        {hours.map((m, k) => (
          <span key={m} className={cn(TL_H, k === 0 ? 'translate-x-1.5' : '-translate-x-1/2')} style={{ left: `${((m - T0) / span) * 100}%` }}>
            <i className="absolute left-1/2 top-[18px] w-px h-1.5 bg-white/12" />{fromMin(m)}
          </span>
        ))}
        {items.map(({ g, s, e, lane }) => {
          const isNow = mNow >= s && mNow < e;
          return (
            <a
              key={g.id}
              className={cn(TL_ITEM, isNow ? TL_ITEM_NOW : TL_ITEM_IDLE, mNow >= e && 'opacity-42 saturate-[0.4]')}
              href={`#/group/${g.id}/attendance`}
              style={{ '--hue': g.hue, left: `${((s - T0) / span) * 100}%`, width: `${((e - s) / span) * 100}%`, '--lane': lane }}
            >
              <b className="line-clamp-2 font-sans text-[12.5px] font-semibold leading-[1.2] text-white pr-2.5">{g.name}</b>
              <small className="block mt-[3px] text-[11px] whitespace-nowrap overflow-hidden text-ellipsis opacity-85 tnum">
                {g.time}–{fromMin(e)} · {plural(g.student_count, 'student')}
              </small>
            </a>
          );
        })}
        <div className={TL_NOW} ref={needleRef} hidden={p < 0 || p > 1} style={{ left: `${Math.max(0, Math.min(1, p)) * 100}%` }}>
          <span className={TL_NOW_LABEL}>{hm(now)}</span>
        </div>
      </div>
    </div>
  );
}

// Vaqt chizig'i klasslari
const TL_TRACK = cn(
  'relative min-w-[900px] h-[calc(46px_+_var(--lanes)_*_74px)] rounded-panel border border-line',
  'bg-[repeating-linear-gradient(90deg,transparent_0_calc(100%_/_14_-_1px),rgb(255_255_255/0.025)_calc(100%_/_14_-_1px)_calc(100%_/_14)),linear-gradient(180deg,rgb(255_255_255/0.03),rgb(255_255_255/0.01))]',
);
const TL_H = 'absolute top-3 font-sans text-[11px] font-medium leading-[normal] text-fg-3 tnum pointer-events-none';
const TL_ITEM = cn(
  'absolute top-[calc(38px_+_var(--lane)_*_74px)] h-[66px] min-w-[104px] py-2 px-[11px] flex flex-col justify-center rounded-[15px] overflow-hidden no-underline',
  'border border-[hsl(var(--hue)_90%_62%/0.38)] text-[hsl(var(--hue)_100%_84%)]',
  '[transition:transform_0.3s_var(--ease-spring),box-shadow_0.3s,opacity_0.3s,filter_0.3s] hover:[transform:translateY(-3px)]',
);
const TL_ITEM_IDLE = cn(
  'bg-[linear-gradient(135deg,hsl(var(--hue)_90%_60%/0.2),hsl(var(--hue)_90%_60%/0.07))]',
  'hover:shadow-[0_14px_30px_-14px_hsl(var(--hue)_90%_50%/0.9)]',
);
const TL_ITEM_NOW = cn(
  'bg-[linear-gradient(135deg,hsl(var(--hue)_90%_60%/0.34),hsl(var(--hue)_90%_60%/0.12))]',
  'shadow-[0_0_0_1px_hsl(var(--hue)_90%_62%/0.8),0_0_34px_-6px_hsl(var(--hue)_90%_60%/0.85)]',
  "after:content-[''] after:absolute after:top-[9px] after:right-[9px] after:size-[7px] after:rounded-full",
  'after:bg-[hsl(var(--hue)_100%_70%)] after:animate-live-ping',
);
const TL_NOW = cn(
  'absolute top-[30px] bottom-1.5 w-0.5 -ml-px rounded-[2px] z-2 pointer-events-none bg-volt',
  'shadow-[0_0_14px_var(--color-volt),0_0_3px_var(--color-volt)] [transition:left_1s_linear]',
  "after:content-[''] after:absolute after:-bottom-1 after:left-1/2 after:size-2 after:-translate-x-1/2 after:rounded-full after:bg-volt",
);
const TL_NOW_LABEL = cn(
  'absolute -top-[22px] left-1/2 -translate-x-1/2 px-[7px] py-[3px] rounded-[7px] bg-volt text-volt-ink',
  'font-display text-[10.5px] font-bold leading-none tnum',
);

function HeroClock() {
  const now = useNow(1000);
  return (
    <div
      className={cn(
        'flex items-start font-display text-[clamp(52px,8vw,112px)] font-extralight leading-[0.85] tracking-[-0.06em] tnum text-white/92',
        'mobile:hidden',
      )}
      aria-hidden="true"
    >
      <b>{hm(now)}</b>
      <span className="text-[0.26em] tracking-normal text-volt mt-[0.25em] ml-[0.3em] min-w-[2ch]">{String(now.getSeconds()).padStart(2, '0')}</span>
    </div>
  );
}

export default function Home({ data }) {
  const app = useApp();
  const groups = data.groups;
  const admin = app.user.role === 'admin';
  const d = new Date();
  const first = app.user.name.split(' ')[0];
  const wd = isoWeekday(todayISO());
  const todays = groups.filter((g) => g.days.includes(wd) && g.time).sort((a, b) => toMin(a.time) - toMin(b.time));
  const totalStudents = groups.reduce((s, g) => s + g.student_count, 0);
  const mineCount = groups.filter((g) => g.teacher_id === app.user.id).length;
  const [filter, setFilter] = useState(() => prefs.get('gfilter', 'all'));
  const grid = useRef(null);

  const newGroup = () => openGroupForm(app, null, (id) => { location.hash = `#/group/${id}`; });

  // 3D egilish (kursor bo'yicha)
  useEffect(() => {
    const node = grid.current;
    if (!node || reducedMotion() || !matchMedia('(hover: hover)').matches) return;
    const reset = (x) => { delete x.dataset.tilt; x.style.transform = ''; };
    const onMove = (e) => {
      const c = e.target.closest('[data-gcard]');
      node.querySelectorAll('[data-gcard][data-tilt]').forEach((x) => { if (x !== c) reset(x); });
      if (!c) return;
      const r = c.getBoundingClientRect();
      const px = (e.clientX - r.left) / r.width - 0.5;
      const py = (e.clientY - r.top) / r.height - 0.5;
      c.dataset.tilt = '';
      c.style.transform = `perspective(900px) rotateY(${px * 7}deg) rotateX(${-py * 7}deg) translateY(-3px)`;
    };
    const onLeave = () => node.querySelectorAll('[data-gcard][data-tilt]').forEach(reset);
    node.addEventListener('pointermove', onMove);
    node.addEventListener('pointerleave', onLeave);
    return () => { node.removeEventListener('pointermove', onMove); node.removeEventListener('pointerleave', onLeave); };
  }, []);

  return (
    <div>
      <section className="grid grid-cols-[1fr_auto] items-end gap-6 pt-[30px] mobile:grid-cols-1 mobile:pt-3.5">
        <div>
          <p className={eyebrow}>{longDate(d)}</p>
          <h1 className="mt-4 font-display text-[clamp(36px,5.6vw,72px)] font-medium leading-none tracking-[-0.045em]">
            {greeting(d.getHours())},<br /><em className="not-italic text-volt [text-shadow:0_0_46px_rgb(212_255_63/0.35)]">{first}</em>
          </h1>
          <p className="flex flex-wrap items-center gap-x-3.5 gap-y-2 mt-[18px] text-fg-2 mobile:text-[14px]">
            <span><b className={HERO_NUM}><CountUp to={todays.length} ms={1100} /></b> {todays.length === 1 ? 'class' : 'classes'} today</span><i className={HERO_DOT} />
            <span><b className={HERO_NUM}><CountUp to={totalStudents} ms={1100} /></b> {totalStudents === 1 ? 'student' : 'students'}</span><i className={HERO_DOT} />
            <span><b className={HERO_NUM}><CountUp to={groups.length} ms={1100} /></b> {groups.length === 1 ? 'group' : 'groups'}</span>
          </p>
        </div>
        <HeroClock />
      </section>

      <section className="mt-[38px]">
        <div className={SEC_HEAD}><h2 className={SEC_H2}>Today's classes</h2><span className="text-fg-2">{todays.length ? plural(todays.length, 'class', 'classes') : ''}</span></div>
        <div><Timeline todays={todays} /></div>
      </section>

      <section className="mt-[38px]">
        <div className={SEC_HEAD}>
          <h2 className={SEC_H2}>
            Groups <sup className="relative top-0 align-top ml-0.5 font-sans text-[12px] font-semibold leading-[normal] text-fg-3">{groups.length}</sup>
          </h2>
          <div className="flex items-center gap-2.5 flex-wrap">
            {admin && mineCount && mineCount !== groups.length ? (
              <Segment value={filter} onChange={(v) => { prefs.set('gfilter', v); setFilter(v); }} options={[['all', 'All'], ['mine', 'Mine']]} />
            ) : null}
            <button className={btn({ variant: 'primary' })} onClick={newGroup}><Icon name="plus" size={18} sw={2.2} /><span>New group</span></button>
          </div>
        </div>
        {groups.length ? (
          <div className="grid grid-cols-[repeat(auto-fill,minmax(340px,1fr))] gap-4 mobile:grid-cols-1" ref={grid}>
            {groups.map((g, i) => (
              <GroupCard key={g.id} g={g} i={i} admin={admin && !app.solo} uid={app.user.id} hide={filter === 'mine' && g.teacher_id !== app.user.id} />
            ))}
            <button className={GCARD_NEW} style={{ '--d': `${groups.length * 55}ms` }} data-gcard="" onClick={newGroup}>
              <span className="relative w-16 h-16 grid place-items-center text-volt">
                <i className={cn(GN_RING, 'inset-0 animate-[spin_14s_linear_infinite]')} />
                <i className={cn(GN_RING, 'inset-2.5 animate-[spin_9s_linear_infinite_reverse]')} />
                <Icon name="plus" size={26} sw={1.6} />
              </span>
              <b className="font-display text-[16px] font-semibold leading-[normal] text-fg mt-2">New group</b>
              <small className="text-[12.5px]">Days, time and room</small>
            </button>
          </div>
        ) : (
          <EmptyState
            title="No groups yet"
            text="Create your first group — students, attendance and grades will come to life right here."
            action={<button className={btn({ variant: 'primary' })} onClick={newGroup}><Icon name="plus" size={18} sw={2.2} /> Create group</button>}
          />
        )}
      </section>
    </div>
  );
}

// Bosh sahifa klasslari
const HERO_NUM = 'text-fg font-display text-[15px] font-semibold leading-[normal] tnum';
const HERO_DOT = 'w-1 h-1 rounded-full bg-fg-3';
const SEC_HEAD = 'flex items-center justify-between gap-3.5 flex-wrap mb-4';
const SEC_H2 = 'font-display text-[20px] font-semibold leading-[1.1] tracking-[-0.025em] flex items-center gap-2.5';
