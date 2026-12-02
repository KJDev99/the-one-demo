// O'quvchilar ro'yxati
import { useDeferredValue, useState } from 'react';
import { api } from '../lib/api.js';
import { attColor, fmtPhone, REL, scoreColor } from '../lib/format.js';
import { Avatar, EmptyState, Icon } from '../components/ui.jsx';
import { confirmDialog, popMenu, toast } from '../components/overlays.jsx';
import { openStudentForm } from './forms.jsx';
import { openProfile } from './Profile.jsx';
import { openComposer } from './Compose.jsx';
import { btn, cn, iconBtn, inp } from '../lib/cn.js';

export default function GroupStudents({ G }) {
  const { app } = G;
  const gmax = Number(app.settings.grade_max) || 5;
  const [input, setInput] = useState('');
  const q = useDeferredValue(input.trim().toLowerCase());

  const refresh = () => G.reload();
  const add = () => openStudentForm(app, G.id, null, refresh);
  const profile = (s) => openProfile(app, s.id, { onChange: refresh });

  const more = (e, s) => {
    e.stopPropagation();
    popMenu(e.currentTarget, [
      { icon: 'user', label: 'View profile', onClick: () => profile(s) },
      { icon: 'edit', label: 'Edit', onClick: () => openStudentForm(app, G.id, s, refresh) },
      { icon: 'transfer', label: 'Transfer to another group', onClick: () => { location.hash = `#/transfer?from=${G.id}&s=${s.id}`; } },
      '-',
      {
        icon: 'archive', label: 'Remove from group', danger: true, onClick: async () => {
          if (!(await confirmDialog({ title: `Remove ${s.full_name} from the group?`, text: 'The student will be archived. Attendance and grade history are kept.', ok: 'Remove', danger: true }))) return;
          await api.del(`/api/students/${s.id}`);
          toast('Student archived', { sub: s.full_name });
          refresh();
        },
      },
    ]);
  };

  const all = G.students;
  const list = all.filter((s) => !q || s.full_name.toLowerCase().includes(q) || (s.phone || '').includes(q) || (s.parent_phone || '').includes(q));
  const linked = all.filter((s) => s.tg_links > 0).length;
  const noPhone = all.filter((s) => !s.parent_phone).length;

  return (
    <>
      <div className="flex gap-3 items-center flex-wrap">
        <div className="relative flex-1 min-w-[220px]">
          <Icon name="search" size={18} className="absolute left-[15px] top-1/2 -translate-y-1/2 text-fg-3" />
          <input className={inp('pl-[46px] rounded-full')} type="search" placeholder="Search by name or phone" value={input} onChange={(e) => setInput(e.target.value)} />
        </div>
        {all.length ? (
          <button className={btn({ variant: 'tg' }, 'mobile:w-12 mobile:h-12 mobile:p-0')} aria-label="Message parents" onClick={() => openComposer(app, { groupId: G.id })}>
            <Icon name="send" size={18} /><span className="mobile:hidden">Message parents</span>
          </button>
        ) : null}
        <button className={btn({ variant: 'primary' }, 'mobile:w-12 mobile:h-12 mobile:p-0')} onClick={add}>
          <Icon name="userPlus" size={18} /><span className="mobile:hidden">Add student</span>
        </button>
      </div>
      {all.length ? (
        <div className="flex items-center gap-3.5 mt-[18px] mb-3.5 text-[13.5px] text-fg-2">
          <div className="w-[120px] h-1.5 rounded-[6px] bg-white/7 overflow-hidden flex-none" style={{ '--p': `${(linked / all.length) * 100}%` }}>
            <span className="block h-full w-(--p) rounded-[inherit] bg-[linear-gradient(90deg,#2aabee,#7cd0ff)] shadow-[0_0_10px_#2aabee]" />
          </div>
          <p>
            <b className="text-fg">{linked}</b> / {all.length} parents connected on Telegram
            {noPhone ? <> · <span className="text-late">{noPhone} missing a parent phone</span></> : null}
          </p>
        </div>
      ) : null}
      {list.length ? (
        <div className="grid gap-2">
          {list.map((s, i) => {
            const att = s.att_total ? Math.round((s.att_came / s.att_total) * 100) : null;
            const avg = s.avg_grade == null ? null : Math.round(s.avg_grade * 10) / 10;
            return (
              <div
                key={s.id}
                className={SROW}
                style={{ '--d': `${Math.min(i, 14) * 30}ms` }}
                tabIndex={0}
                role="button"
                aria-label={s.full_name}
                onClick={() => profile(s)}
                onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) profile(s); }}
              >
                <Avatar name={s.full_name} />
                <div className="min-w-0 grid">
                  <b className="font-semibold whitespace-nowrap overflow-hidden text-ellipsis">{s.full_name}</b>
                  <small className={SR_SMALL}>{s.phone ? fmtPhone(s.phone) : 'No phone'}</small>
                </div>
                <div className="flex items-center gap-2.5 min-w-0 tablet:hidden">
                  <span
                    className={cn(TG_DOT, s.tg_links ? 'bg-tg/16 text-[#63c5ff] shadow-[0_0_16px_-4px_#2aabee]' : 'bg-white/5 text-fg-3')}
                    title={s.tg_links ? 'Connected on Telegram' : 'Not connected to the bot'}
                  >
                    <Icon name="send" size={13} sw={2} />
                  </span>
                  <div className="min-w-0 grid">
                    <small className={SR_SMALL}>{REL[s.parent_relation] || 'Parent'}{s.parent_name ? ' · ' + s.parent_name : ''}</small>
                    <span className="text-[13.5px] tnum whitespace-nowrap">{s.parent_phone ? fmtPhone(s.parent_phone) : '—'}</span>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <span className={RING_MINI} style={{ '--p': att ?? 0, '--c': attColor(att) }} title="Attendance">
                    <b className="font-display text-[10.5px] font-semibold leading-[normal]">{att == null ? '—' : att + '%'}</b>
                  </span>
                  <span className={AVG_PILL} style={{ '--c': avg == null ? 'var(--color-fg-3)' : scoreColor(avg, gmax) }} title="Average score">
                    <Icon name="star" size={13} sw={2} />{avg ?? '—'}
                  </span>
                </div>
                <button className={iconBtn()} aria-label="Actions" onClick={(e) => more(e, s)}><Icon name="more" size={20} /></button>
              </div>
            );
          })}
        </div>
      ) : all.length ? (
        <p className="text-fg-2 text-center justify-center px-4 py-7 my-[1em]">No one found for "{q}"</p>
      ) : (
        <EmptyState
          title="No students in this group yet"
          text="Add a student and their parent's phone — parents get a message if their child is absent or gets a low grade."
          action={<button className={btn({ variant: 'primary' })} onClick={add}><Icon name="userPlus" size={18} /> Add first student</button>}
        />
      )}
    </>
  );
}

// Ro'yxat klasslari
const SROW = cn(
  'relative grid grid-cols-[44px_minmax(0,1.3fr)_minmax(0,1.2fr)_auto_40px] gap-4 items-center py-[11px] pr-2.5 pl-3 rounded-panel',
  'bg-white/[0.028] border border-line cursor-pointer hover:bg-white/5 hover:border-line-2',
  '[transition:background_0.25s,border-color_0.25s,transform_0.3s_var(--ease-spring)] animate-[rise_0.5s_var(--ease-smooth)_both] [animation-delay:var(--d)]',
  'tablet:grid-cols-[44px_minmax(0,1fr)_auto_36px]',
);
const SR_SMALL = 'text-fg-3 text-[12.5px] whitespace-nowrap overflow-hidden text-ellipsis';
const TG_DOT = 'w-7 h-7 flex-none rounded-[10px] grid place-items-center text-[13.5px] tnum whitespace-nowrap';
const RING_MINI = cn(
  'size-[46px] grid place-items-center rounded-full',
  'bg-[radial-gradient(closest-side,#0b0d12_79%,transparent_80%_100%),conic-gradient(var(--c)_calc(var(--p)_*_1%),rgb(255_255_255/0.07)_0)]',
);
const AVG_PILL = 'inline-flex items-center gap-[5px] h-[30px] px-2.5 rounded-full tint-c text-(color:--c) font-display text-[13px] font-semibold leading-[normal]';
