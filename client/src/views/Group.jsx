// Guruh sahifasi: sarlavha + bo'limlar (O'quvchilar / Davomat / Baholash / Jurnal)
import { lazy, Suspense, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { daysLabel, fromMin, plural, toMin } from '../lib/format.js';
import { useApp } from '../app.jsx';
import { Icon, Skeleton } from '../components/ui.jsx';
import { openGroupForm } from './forms.jsx';
import { openProfile } from './Profile.jsx';
import { btn, chip, cn } from '../lib/cn.js';

const TABS = [
  { k: 'students', l: 'Students', i: 'users', C: lazy(() => import('./GroupStudents.jsx')) },
  { k: 'attendance', l: 'Attendance', i: 'checks', C: lazy(() => import('./GroupAttendance.jsx')) },
  { k: 'grades', l: 'Grades', i: 'star', C: lazy(() => import('./GroupGrades.jsx')) },
  { k: 'journal', l: 'Journal', i: 'table', C: lazy(() => import('./GroupJournal.jsx')) },
];

export async function load({ id }) {
  return api.get(`/api/groups/${id}`);
}

// Sarlavha klasslari
const BACK = cn(
  'w-[46px] h-[46px] grid place-items-center rounded-[15px] border border-line bg-white/3 text-fg-2 no-underline',
  '[transition:all_0.25s_var(--ease-spring)] hover:text-fg hover:border-line-2 hover:[transform:translateX(-3px)]',
);
const GP_H1 = cn(
  'my-2.5 font-display text-[clamp(28px,4.4vw,48px)] font-semibold leading-[1.02] tracking-[-0.04em]',
  '[text-shadow:0_0_60px_hsl(var(--hue)_100%_60%/0.25)]',
);
const GP_META = 'inline-flex items-center gap-[7px]';
const GP_ICON = 'text-[hsl(var(--hue)_90%_70%)]';

// Bo'limlar paneli klasslari
const TABS_NAV = cn(
  'sticky top-[74px] z-20 flex gap-0.5 w-max max-w-full mt-6 mb-[22px] p-[5px] rounded-[20px] border border-line',
  'bg-[rgb(12_14_19/0.82)] glass overflow-x-auto no-scrollbar isolate mobile:top-16 mobile:w-full',
);
const TAB = cn(
  'relative z-1 flex items-center gap-2 h-[42px] px-[17px] rounded-[15px] text-fg-2 no-underline whitespace-nowrap',
  'font-sans text-[14px] font-semibold leading-none [transition:color_0.25s] hover:text-fg',
  'mobile:flex-1 mobile:justify-center mobile:px-2.5 mobile:gap-1.5 mobile:text-[13px]',
);
const TAB_INK = cn(
  'absolute z-0 top-[5px] bottom-[5px] left-[5px] w-0 rounded-[15px] bg-white/9',
  'shadow-[inset_0_0_0_1px_rgb(255_255_255/0.1),0_0_24px_-8px_hsl(var(--hue)_100%_60%/0.6)]',
  '[transition:left_0.5s_var(--ease-spring-soft),width_0.5s_var(--ease-spring-soft)]',
);

function Head({ group: g, students, onEdit, solo }) {
  const end = g.time ? fromMin(toMin(g.time) + (g.duration || 90)) : null;
  return (
    <header className="grid grid-cols-[auto_1fr_auto] gap-4 items-start pt-[22px] mobile:grid-cols-[auto_1fr]">
      <a className={BACK} href="#/" aria-label="Back"><Icon name="arrowL" size={20} /></a>
      <div>
        <div className="flex flex-wrap gap-1.5">
          {g.level ? <span className={chip()}>{g.level}</span> : null}
        </div>
        <h1 className={GP_H1}>{g.name}</h1>
        <div className="flex flex-wrap gap-x-[18px] gap-y-2 text-fg-2 text-[13.5px]">
          {g.days.length ? <span className={GP_META}><Icon name="calendar" size={15} className={GP_ICON} />{daysLabel(g.days)}</span> : null}
          {g.time ? <span className={GP_META}><Icon name="clock" size={15} className={GP_ICON} />{g.time}–{end}</span> : null}
          {g.teacher_name && !solo ? <span className={GP_META}><Icon name="cap" size={15} className={GP_ICON} />{g.teacher_name}</span> : null}
          <span className={GP_META}><Icon name="users" size={15} className={GP_ICON} />{plural(students.length, 'student')}</span>
        </div>
      </div>
      <button className={btn({}, 'mobile:col-span-full mobile:justify-self-start')} aria-label="Edit group" onClick={onEdit}>
        <Icon name="edit" size={17} /><span>Edit</span>
      </button>
    </header>
  );
}

export default function Group({ params, data }) {
  const app = useApp();
  const { id } = params;
  const [d, setD] = useState(data);
  const [date, setDate] = useState(null); // davomat va baholash bo'limlari uchun umumiy sana
  const tabsRef = useRef(null);
  const inkRef = useRef(null);
  const placed = useRef(false);
  const tab = TABS.find((x) => x.k === params.tab) || TABS[0];

  const reload = async () => {
    const fresh = await api.get(`/api/groups/${id}`);
    setD(fresh);
    return fresh;
  };
  const G = useMemo(() => ({
    id, app, group: d.group, students: d.students, reload, date, setDate,
    openProfile: (sid, opts) => openProfile(app, sid, opts),
  }), [d, app, date]);

  // Faol bo'lim ostidagi chiziq
  useLayoutEffect(() => {
    const on = tabsRef.current?.querySelector('a[aria-selected="true"]');
    const ink = inkRef.current;
    if (!on || !ink) return;
    const instant = !placed.current;
    placed.current = true;
    if (instant) ink.style.transition = 'none';
    ink.style.left = on.offsetLeft + 'px';
    ink.style.width = on.offsetWidth + 'px';
    if (instant) requestAnimationFrame(() => { ink.style.transition = ''; });
    on.scrollIntoView?.({ block: 'nearest', inline: 'nearest' });
  }, [tab.k]);

  const TabC = tab.C;
  return (
    <div style={{ '--hue': d.group.hue }}>
      <Head group={d.group} students={d.students} solo={app.solo} onEdit={() => openGroupForm(app, d.group, () => reload())} />
      <nav className={TABS_NAV} role="tablist" ref={tabsRef}>
        {TABS.map((t) => {
          const on = t.k === tab.k;
          return (
            <a key={t.k} href={`#/group/${id}/${t.k}`} role="tab" className={cn(TAB, on && 'text-fg')} aria-selected={on}>
              <Icon name={t.i} size={18} className={on ? 'text-[hsl(var(--hue)_100%_70%)] [filter:drop-shadow(0_0_6px_hsl(var(--hue)_100%_60%))]' : ''} />
              <span className={on ? '' : 'mobile:hidden'}>{t.l}</span>
            </a>
          );
        })}
        <span className={TAB_INK} aria-hidden="true" ref={inkRef} />
      </nav>
      <div>
        <Suspense fallback={<Skeleton rows={6} />}>
          <div className="animate-[rise_0.5s_var(--ease-smooth)_both]" key={tab.k}><TabC G={G} /></div>
        </Suspense>
      </div>
    </div>
  );
}
