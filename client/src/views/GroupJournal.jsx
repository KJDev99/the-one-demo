// Jurnal: o'quvchilar × darslar jadvali (davomat rangi + baho)
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { addDays, attColor, fmtDate, fmtScore, MONTHS_S, parseISO, plural, scoreColor, STATUS, todayISO, WD_S } from '../lib/format.js';
import { useApp } from '../app.jsx';
import { EmptyState, Icon, Segment, Skeleton } from '../components/ui.jsx';
import { toast } from '../components/overlays.jsx';
import { btn, cn } from '../lib/cn.js';

const RANGES = [30, 60, 120];
const key = (sid, d) => `${sid}|${d}`;

// Jadval katakchalari (eski .jt th/td, .jn, .js qoidalari)
const TD = 'p-0 h-[46px] text-center border-b border-b-white/[0.045] whitespace-nowrap';
const TH = cn(TD, 'sticky top-0 z-2 h-[62px] min-w-[46px] px-[3px] bg-[#0d1015] text-fg-3 font-medium');
const FOOT = cn(TD, 'sticky bottom-0 h-10 bg-[#0d1015] text-fg-3 text-[11.5px]');
const JN = cn(
  'sticky left-0 z-1 text-left px-3.5 min-w-[190px] bg-[#0b0d12] border-r border-r-line',
  'mobile:min-w-[140px] mobile:max-w-[150px] mobile:overflow-hidden mobile:text-ellipsis',
);
const JS = 'px-3.5 min-w-[84px] bg-white/[0.02]';
const ROW_HOVER = 'group-hover/r:bg-white/[0.025]';
const TH_SMALL = 'block text-[9.5px] tracking-[0.08em] uppercase';

// Davomat holati bo'yicha katakcha; bo'sh bo'lsa belgi (✓ × • s) chiqadi
const JC_BASE = 'inline-grid place-items-center size-7 rounded-[9px] font-display text-[12px] font-semibold leading-normal';
const JC = {
  none: 'inline-grid size-1.5 rounded-full bg-white/7',
  present: cn(
    JC_BASE,
    'bg-present/14 text-[color:var(--gc,var(--color-present))] shadow-[inset_0_0_0_1px_rgb(59_227_155/0.3)]',
    "empty:before:content-['✓'] empty:before:text-present empty:before:text-[12px] empty:before:opacity-75",
  ),
  late: cn(
    JC_BASE,
    'bg-late/15 text-[color:var(--gc,var(--color-late))] shadow-[inset_0_0_0_1px_rgb(255_196_61/0.35)]',
    "empty:before:content-['•'] empty:before:text-late empty:before:text-[16px]",
  ),
  absent: cn(
    JC_BASE,
    'bg-absent/20 text-[color:var(--gc,var(--color-absent))] shadow-[inset_0_0_0_1px_rgb(255_77_106/0.4)]',
    "empty:before:content-['×'] empty:before:text-absent empty:before:text-[15px]",
  ),
  excused: cn(
    JC_BASE,
    'bg-excused/14 shadow-[inset_0_0_0_1px_rgb(88_182_255/0.35)]',
    "empty:before:content-['e'] empty:before:text-excused empty:before:text-[11px]",
  ),
};

function indexData(data) {
  return {
    att: new Map(data.attendance.map((a) => [key(a.student_id, a.date), a.status])),
    grd: new Map(data.grades.map((g) => [key(g.student_id, g.date), g])),
  };
}

export default function GroupJournal({ G }) {
  const app = useApp() || G.app;
  const gmax = Number(app.settings.grade_max) || 5;
  const [range, setRange] = useState(() => Number(localStorage.getItem('theone:jrange') || 60));
  const [data, setData] = useState(null);
  const wrap = useRef(null);

  useEffect(() => {
    let alive = true;
    const to = todayISO();
    api.get(`/api/groups/${G.id}/journal?from=${addDays(to, -range)}&to=${to}`)
      .then((d) => { if (alive) setData(d); })
      .catch((ex) => { if (alive) toast(ex.message, { type: 'err' }); });
    return () => { alive = false; };
  }, [G.id, range]);

  // Eng so'nggi darslar ko'rinsin
  useEffect(() => {
    const r = requestAnimationFrame(() => { const w = wrap.current; if (w) w.scrollLeft = w.scrollWidth; });
    return () => cancelAnimationFrame(r);
  }, [data]);

  const view = useMemo(() => {
    if (!data || !data.students.length || !data.dates.length) return null;
    const { att, grd } = indexData(data);
    const stats = data.students.map((s) => {
      let came = 0, total = 0, sum = 0, n = 0;
      for (const d of data.dates) {
        const st = att.get(key(s.id, d));
        if (st) { total++; if (st === 'present' || st === 'late') came++; }
        const g = grd.get(key(s.id, d));
        if (g) { sum += (g.score * gmax) / g.max_score; n++; }
      }
      return { pct: total ? Math.round((came / total) * 100) : null, avg: n ? Math.round((sum / n) * 10) / 10 : null };
    });
    const dayPct = data.dates.map((d) => {
      let came = 0, total = 0;
      for (const s of data.students) { const st = att.get(key(s.id, d)); if (st) { total++; if (st === 'present' || st === 'late') came++; } }
      return total ? Math.round((came / total) * 100) : null;
    });
    return { att, grd, stats, dayPct };
  }, [data, gmax]);

  const changeRange = (v) => {
    setRange(Number(v));
    localStorage.setItem('theone:jrange', v);
  };

  const openProfile = (sid) => {
    const fn = G.openProfile || app.openProfile;
    fn?.(sid, { onChange: () => G.reload() });
  };

  function exportCSV() {
    if (!data) return;
    const { att, grd } = indexData(data);
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const rows = [['Student', ...data.dates].map(q).join(';')];
    for (const s of data.students) {
      rows.push([s.full_name, ...data.dates.map((d) => {
        const st = att.get(key(s.id, d));
        const g = grd.get(key(s.id, d));
        return [st ? STATUS[st].l : '', g ? fmtScore(g.score) : ''].filter(Boolean).join(' / ');
      })].map(q).join(';'));
    }
    const blob = new Blob(['﻿' + rows.join('\r\n')], { type: 'text/csv;charset=utf-8' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${G.group.name.replace(/[^\w\- ]+/g, '').trim() || 'group'}_journal_${todayISO()}.csv`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }

  let body;
  if (!data) body = <Skeleton />;
  else if (!view) body = <EmptyState title="The journal is empty" text="Classes with attendance or grades will show up here as a table." />;
  else {
    const { att, grd, stats, dayPct } = view;
    body = (
      <div className="overflow-auto max-h-[68vh] rounded-panel border border-line bg-white/[0.015]" ref={wrap}>
        <table className="border-separate border-spacing-0 min-w-full text-[13px]">
          <thead>
            <tr>
              <th className={cn(TH, JN, 'z-3')}>Student</th>
              {data.dates.map((d) => {
                const dt = parseISO(d);
                return <th key={d} className={TH} title={fmtDate(d)}><small className={TH_SMALL}>{WD_S[dt.getDay()]}</small><b className="block font-display text-sm font-semibold leading-[1.3] text-fg-2">{dt.getDate()}</b><small className={TH_SMALL}>{MONTHS_S[dt.getMonth()]}</small></th>;
              })}
              <th className={cn(TH, JS)}>Attendance</th>
              <th className={cn(TH, JS)}>Average</th>
            </tr>
          </thead>
          <tbody>
            {data.students.map((s, i) => (
              <tr key={s.id} className="group/r">
                <td className={cn(TD, JN, 'group-hover/r:bg-[#11141a]')}>
                  <button className="inline text-left cursor-pointer font-semibold outline-none hover:text-volt" onClick={() => openProfile(s.id)}>{s.full_name}</button>
                </td>
                {data.dates.map((d) => {
                  const st = att.get(key(s.id, d));
                  const g = grd.get(key(s.id, d));
                  return (
                    <td key={d} className={cn(TD, ROW_HOVER)}>
                      <span
                        className={JC[st || 'none']}
                        style={g ? { '--gc': scoreColor(g.score, g.max_score) } : undefined}
                        title={`${fmtDate(d, { weekday: false })}${st ? ': ' + STATUS[st].l : ''}${g ? ` · ${plural(fmtScore(g.score), 'point')}` : ''}`}
                      >
                        {g ? fmtScore(g.score) : ''}
                      </span>
                    </td>
                  );
                })}
                <td className={cn(TD, JS, ROW_HOVER)}><b style={{ color: stats[i].pct == null ? 'inherit' : attColor(stats[i].pct) }}>{stats[i].pct == null ? '—' : stats[i].pct + '%'}</b></td>
                <td className={cn(TD, JS, ROW_HOVER)}><b style={{ color: stats[i].avg == null ? 'inherit' : scoreColor(stats[i].avg, gmax) }}>{stats[i].avg ?? '—'}</b></td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td className={cn(FOOT, JN)}>Daily attendance</td>
              {dayPct.map((p, i) => <td key={data.dates[i]} className={FOOT}><small className={cn('[font-size:smaller]', p != null && p < 75 && 'text-absent')}>{p == null ? '' : p + '%'}</small></td>)}
              <td className={cn(FOOT, JS)} />
              <td className={cn(FOOT, JS)} />
            </tr>
          </tfoot>
        </table>
      </div>
    );
  }

  return (
    <div>
      <div className="flex items-center gap-3.5 flex-wrap mb-4">
        <Segment value={range} onChange={changeRange} options={RANGES.map((d) => [d, `${d} days`])} />
        <div className="flex gap-3.5 flex-wrap flex-1 text-[12.5px] text-fg-2">
          {Object.entries(STATUS).map(([k, v]) => <span key={k} className="inline-flex items-center gap-1.5"><i className="size-2.5 rounded-[4px]" style={{ background: v.c }} />{v.l}</span>)}
        </div>
        <button className={btn({ size: 'sm' })} onClick={exportCSV}><Icon name="download" size={16} /> Excel (CSV)</button>
      </div>
      <div data-body="">{body}</div>
    </div>
  );
}
