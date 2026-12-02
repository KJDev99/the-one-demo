// O'quvchi profili (o'ng panel): statistika, davomat xaritasi, baholar grafigi, ota-ona va xabarlar
import { useEffect, useState } from 'react';
import { api } from '../lib/api.js';
import {
  addDays, attColor, fmtDate, fmtPhone, fmtScore, isoWeekday, NSTAT, NTYPE, REL, scoreColor, STATUS, timeAgo, todayISO, WD_S,
} from '../lib/format.js';
import { Avatar, Icon, Skeleton } from '../components/ui.jsx';
import { confirmDialog, openSheet, SheetBody, SheetFoot, toast } from '../components/overlays.jsx';
import { InviteCard, openStudentForm } from './forms.jsx';
import { openComposer } from './Compose.jsx';
import { btn, chip, cn, dangerText } from '../lib/cn.js';

// Davomat xaritasi kataklari (holat bo'yicha)
const HM_CELL = {
  present: 'bg-present shadow-[0_0_6px_-1px_var(--color-present)]',
  late: 'bg-late',
  absent: 'bg-absent shadow-[0_0_6px_-1px_var(--color-absent)]',
  excused: 'bg-excused',
};
// Xabar holati yorlig'i
const NST_CLS = {
  ok: 'text-present bg-present/12',
  warn: 'text-late bg-late/12',
  err: 'text-absent bg-absent/13',
  muted: 'text-violet bg-violet/13',
};
// Bo'lim sarlavhasi (ikonka guruh rangida)
const SEC_H = 'flex items-center gap-2 mb-3 font-sans text-[14px] font-semibold leading-[normal] text-fg [&_svg]:text-[hsl(var(--hue)_95%_70%)]';
const SEC_SMALL = 'font-normal text-[length:smaller] text-fg-3';

function Ring({ pct, color, label, value }) {
  const r = 34;
  const c = 2 * Math.PI * r;
  return (
    <div className="relative size-[92px]">
      <svg viewBox="0 0 84 84" className="size-full rotate-[-90deg]">
        <circle cx="42" cy="42" r={r} className="fill-none stroke-6 [stroke-linecap:round] stroke-white/7" />
        <circle cx="42" cy="42" r={r} className="fill-none stroke-6 [stroke-linecap:round] transition-[stroke-dashoffset] duration-1200 ease-smooth [filter:drop-shadow(0_0_5px_currentColor)]" style={{ stroke: color, strokeDasharray: c, strokeDashoffset: c * (1 - (pct || 0) / 100) }} />
      </svg>
      <div className="absolute inset-0 grid place-items-center content-center text-center">
        <b className="font-display text-[16px] font-semibold leading-none tracking-[-0.03em]" style={{ color }}>{value}</b>
        <small className="mt-[5px] text-[9px] tracking-[0.06em] uppercase text-fg-3">{label}</small>
      </div>
    </div>
  );
}

function Heatmap({ attendance }) {
  const today = todayISO();
  const map = new Map(attendance.map((a) => [a.date, a.status]));
  const weeks = 16;
  const start = addDays(today, -(weeks - 1) * 7 - (isoWeekday(today) - 1));
  return (
    <div className="flex gap-2">
      <div className="grid grid-rows-[repeat(7,14px)] gap-1 text-[9.5px] text-fg-3">{[1, 3, 5].map((d) => <span key={d} className="leading-[14px]" style={{ gridRow: d }}>{WD_S[d % 7]}</span>)}</div>
      <div className="flex gap-1 overflow-x-auto">
        {Array.from({ length: weeks }, (_, w) => (
          <div className="grid grid-rows-[repeat(7,14px)] gap-1" key={w}>
            {Array.from({ length: 7 }, (_, d) => {
              const date = addDays(start, w * 7 + d);
              const st = map.get(date);
              return date > today
                ? <i key={d} className="size-3.5 rounded-[4px] bg-transparent" />
                : <i key={d} className={cn('size-3.5 rounded-[4px] bg-white/4', HM_CELL[st])} title={`${fmtDate(date)}${st ? ': ' + STATUS[st].l : ''}`} />;
            })}
          </div>
        ))}
      </div>
    </div>
  );
}

function Sparkline({ grades }) {
  if (grades.length < 2) return <p className="my-[1em] text-fg-2 text-[13px]">{grades.length ? 'Only one grade so far' : 'No grades yet'}</p>;
  const W = 420, H = 90, P = 8;
  const pts = grades.slice(-24).map((g, i, arr) => ({ x: P + (i / (arr.length - 1)) * (W - P * 2), y: H - P - (g.score / g.max_score) * (H - P * 2), g }));
  const line = pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' ');
  const area = `M${pts[0].x},${H} L${pts.map((p) => `${p.x.toFixed(1)},${p.y.toFixed(1)}`).join(' L')} L${pts[pts.length - 1].x},${H} Z`;
  return (
    <svg className="block w-full h-24" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none">
      <defs>
        <linearGradient id="spg" x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor="var(--color-volt)" stopOpacity=".35" />
          <stop offset="1" stopColor="var(--color-volt)" stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={area} fill="url(#spg)" />
      <polyline points={line} fill="none" stroke="var(--color-volt)" strokeWidth="2" vectorEffect="non-scaling-stroke" strokeLinejoin="round" />
      {pts.map((p, i) => (
        <circle key={i} cx={p.x.toFixed(1)} cy={p.y.toFixed(1)} r="3.4" fill={scoreColor(p.g.score, p.g.max_score)} vectorEffect="non-scaling-stroke">
          <title>{fmtDate(p.g.date, { weekday: false })}: {fmtScore(p.g.score)}/{fmtScore(p.g.max_score)}</title>
        </circle>
      ))}
    </svg>
  );
}

function ProfileBody({ sheet, app, id, onChange }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState(null);

  useEffect(() => {
    api.get(`/api/students/${id}`).then(setD, setError);
  }, [id]);

  if (error) return <SheetBody><p className="my-[1em] px-4 py-7 text-fg-2">{error.message}</p></SheetBody>;
  if (!d) return <SheetBody><Skeleton rows={7} /></SheetBody>;

  const s = d.student;
  const c = d.counts || {};
  const pct = c.total ? Math.round(((c.present + c.late) / c.total) * 100) : null;
  const gmax = Number(app.settings.grade_max) || 5;

  const edit = () => { sheet.close(); setTimeout(() => openStudentForm(app, s.group_id, s, () => onChange?.()), 200); };
  const archive = async () => {
    if (!(await confirmDialog({ title: `Archive ${s.full_name}?`, text: 'They will be removed from the group list. History is kept.', ok: 'Archive', danger: true }))) return;
    await api.del(`/api/students/${s.id}`);
    sheet.close();
    toast('Student archived', { sub: s.full_name });
    onChange?.();
  };

  return (
    <>
      <SheetBody>
        <div style={{ '--hue': d.group?.hue ?? 75 }}>
          <div className="flex gap-[18px] items-center">
            <Avatar name={s.full_name} size="xl" />
            <div>
              <h2 className="mb-2.5 font-display text-[24px] font-semibold leading-[1.1] tracking-[-0.03em]">{s.full_name}</h2>
              <div className="flex gap-1.5 flex-wrap">
                {d.group ? <a className={chip('hue')} href={`#/group/${d.group.id}`} onClick={sheet.close}>{d.group.name}</a> : null}
                <span className={chip()}><Icon name="calendar" size={13} /> Since {fmtDate(s.joined_at, { weekday: false, year: true })}</span>
              </div>
              {s.phone ? <a className="inline-flex items-center gap-[7px] mt-3 text-fg-2 no-underline tnum hover:text-volt" href={`tel:+${s.phone}`}><Icon name="phone" size={15} /> {fmtPhone(s.phone)}</a> : null}
            </div>
          </div>

          <div
            className={cn(
              'grid grid-cols-[auto_auto_1fr] gap-[18px] items-center mt-6 mb-1.5 p-[18px] rounded-panel bg-white/[0.025] border border-line',
              'mobile:grid-cols-[auto_auto]',
            )}
          >
            <Ring pct={pct} color={attColor(pct)} label="Attendance" value={pct == null ? '—' : pct + '%'} />
            <Ring
              pct={d.avg_grade == null ? 0 : (d.avg_grade / gmax) * 100}
              color={d.avg_grade == null ? 'var(--color-fg-3)' : scoreColor(d.avg_grade, gmax)}
              label="Average"
              value={d.avg_grade ?? '—'}
            />
            <div className="grid gap-1.5 mobile:col-span-full mobile:grid-cols-2">
              {Object.entries(STATUS).map(([k, v]) => <span key={k} className="flex items-center gap-2 text-[13px] text-fg-2" style={{ '--c': v.c }}>
                  <i className="size-2 rounded-full bg-(--c)" />{v.l}
                  <b className="ml-auto text-fg font-display text-[13px] font-semibold leading-[normal]">{c[k] || 0}</b>
                </span>)}
            </div>
          </div>

          <section className="mt-6"><h4 className={SEC_H}><Icon name="calendar" size={16} /> Attendance map <small className={SEC_SMALL}>last 16 weeks</small></h4><Heatmap attendance={d.attendance} /></section>
          <section className="mt-6"><h4 className={SEC_H}><Icon name="chart" size={16} /> Grade trend</h4><Sparkline grades={d.grades} /></section>

          <section className="mt-6">
            <h4 className={SEC_H}><Icon name="users" size={16} /> Parent</h4>
            <div className="grid grid-cols-[auto_1fr_auto] gap-3 items-center mobile:grid-cols-[auto_1fr]">
              <Avatar name={s.parent_name || 'Parent'} size="sm" />
              <div className="grid"><b>{s.parent_name || 'No name added'}</b><small className="text-fg-3 text-[12.5px]">{REL[s.parent_relation] || 'Parent'}</small></div>
              <div className="flex gap-1.5 flex-wrap justify-end mobile:col-span-full mobile:justify-start">
                {s.parent_phone
                  ? <a className={btn({ size: 'sm' })} href={`tel:+${s.parent_phone}`}><Icon name="phone" size={15} /> {fmtPhone(s.parent_phone)}</a>
                  : <span className="text-late text-[13px]">No phone added</span>}
                {s.parent2_phone ? <a className={btn({ variant: 'ghost', size: 'sm' })} href={`tel:+${s.parent2_phone}`}><Icon name="phone" size={15} /> {fmtPhone(s.parent2_phone)}</a> : null}
              </div>
            </div>
            {d.links.length ? (
              <div className="flex gap-3 items-center mt-3.5 py-[13px] px-[15px] rounded-field bg-tg/10 border border-tg/25 text-tg-2">
                <Icon name="send" size={16} sw={2} />
                <div className="grid">
                  <b>Connected on Telegram</b>
                  <small className="text-fg-2 text-[12.5px]">{d.links.map((l) => (l.tg_username ? '@' + l.tg_username : l.tg_name || fmtPhone(l.phone))).join(', ')} · messages go here</small>
                </div>
              </div>
            ) : s.parent_phone || d.invite_link ? <InviteCard student={s} link={d.invite_link} /> : null}
          </section>

          {d.notifications.length ? (
            <section className="mt-6">
              <h4 className={SEC_H}><Icon name="bell" size={16} /> Messages sent to parent</h4>
              <div className="grid gap-1.5">
                {d.notifications.slice(0, 8).map((n) => (
                  <div className="grid grid-cols-[auto_1fr_auto] gap-3 items-center py-[9px] px-2.5 rounded-[14px] bg-white/[0.025]" key={n.id}>
                    <span className="size-8 flex-none grid place-items-center rounded-[11px] text-(color:--c) bg-[color-mix(in_srgb,var(--c)_15%,transparent)]" style={{ '--c': NTYPE[n.type]?.c }}><Icon name={NTYPE[n.type]?.i || 'bell'} size={15} sw={2.2} /></span>
                    <div className="grid"><b>{NTYPE[n.type]?.l || n.type}</b><small className="text-fg-3 text-[12px]">{n.date ? fmtDate(n.date, { weekday: false }) : ''} · {timeAgo(n.created_at)}</small></div>
                    <span
                      className={cn(
                        'inline-flex items-center gap-[5px] h-6 px-[9px] rounded-full font-sans text-[11.5px] font-semibold leading-none whitespace-nowrap',
                        NST_CLS[NSTAT[n.status]?.cls],
                      )}
                    >{NSTAT[n.status]?.l || n.status}</span>
                  </div>
                ))}
              </div>
            </section>
          ) : null}

          {d.transfers.length ? (
            <section className="mt-6">
              <h4 className={SEC_H}><Icon name="transfer" size={16} /> Transfers</h4>
              {d.transfers.map((t, i) => (
                <div className="flex items-center gap-2 flex-wrap py-2 text-[13.5px]" key={t.id ?? i}>
                  <span>{t.from_name || '—'}</span><Icon name="arrowR" size={14} /><span>{t.to_name}</span>
                  <small className="w-full text-[length:smaller] text-fg-3">{timeAgo(t.created_at)}{t.reason ? ' · ' + t.reason : ''}</small>
                </div>
              ))}
            </section>
          ) : null}

          {s.note ? <section className="mt-6"><h4 className={SEC_H}><Icon name="note" size={16} /> Note</h4><p className="py-3 px-3.5 rounded-[14px] bg-white/[0.03] text-fg-2 text-[14px] whitespace-pre-wrap">{s.note}</p></section> : null}
        </div>
      </SheetBody>
      <SheetFoot>
        <button className={btn({ variant: 'ghost' }, dangerText)} onClick={archive}><Icon name="archive" size={17} /><span>Archive</span></button>
        <span className="flex-1" />
        <button className={btn({ variant: 'tg' })} aria-label="Message parent" onClick={() => openComposer(app, { studentId: s.id, groupId: s.group_id })}><Icon name="send" size={17} /><span>Message parent</span></button>
        <a className={btn()} href={`#/transfer?from=${s.group_id}&s=${s.id}`} onClick={sheet.close}><Icon name="transfer" size={17} /><span>Transfer</span></a>
        <button className={btn({ variant: 'primary' })} onClick={edit}><Icon name="edit" size={17} /><span data-keep>Edit</span></button>
      </SheetFoot>
    </>
  );
}

export function openProfile(app, id, { onChange } = {}) {
  openSheet({
    title: 'Student profile',
    wide: true,
    content: (sheet) => <ProfileBody sheet={sheet} app={app} id={id} onChange={onChange} />,
  });
}
