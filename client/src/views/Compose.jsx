// Ota-onalarga erkin xabar yozish oynasi: guruhga yoki bitta o'quvchining ota-onasiga (Telegram orqali)
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { plural } from '../lib/format.js';
import { Avatar, Icon, Segment } from '../components/ui.jsx';
import { confirmDialog, openSheet, SheetBody, SheetFoot, toast } from '../components/overlays.jsx';
import { btn, chip, cn, field, fieldLabel, form, formErr, hint, inp, textarea } from '../lib/cn.js';
import { Select } from '../components/Select.jsx';

const MAX = 2000;
// Tezkor matnlar (ota-onalarga — o'zbekcha)
const QUICK = [
  'Ertaga dars bo\'lmaydi.',
  'Uy vazifasini bajarishni unutmang.',
  'Hurmatli ota-onalar, shanba kuni soat 10:00 da ota-onalar majlisi bo\'lib o\'tadi.',
  'To\'lov muddati yaqinlashdi.',
];

// O'quvchi qatori (aria-pressed — tanlangan)
const ST_ROW = cn(
  'grid grid-cols-[22px_minmax(0,1fr)_auto] gap-2.5 items-center w-full py-2 px-2.5 rounded-[14px] border border-transparent bg-transparent text-left cursor-pointer',
  'font-sans text-fg transition-[background-color,border-color] duration-200 hover:bg-white/5',
  'aria-pressed:bg-volt/8 aria-pressed:border-volt/40',
);
const LOADING_BAR = 'h-12 rounded-field bg-[linear-gradient(90deg,rgb(255_255_255/0.03)_30%,rgb(255_255_255/0.07)_50%,rgb(255_255_255/0.03)_70%)] bg-size-[300%_100%] animate-shimmer';

function Composer({ sheet, app, groupId, studentId, onSent }) {
  const isAdmin = app.user.role === 'admin';
  const [rows, setRows] = useState(null); // null — yuklanmoqda
  const [loadErr, setLoadErr] = useState('');
  const [mode, setMode] = useState(studentId ? 'student' : 'group');
  const [gid, setGid] = useState(groupId != null ? String(groupId) : '');
  const [sid, setSid] = useState(studentId ?? null);
  const [q, setQ] = useState('');
  const [text, setText] = useState('');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const sending = useRef(false);
  const taRef = useRef(null);
  const listRef = useRef(null);

  const load = () => {
    setLoadErr('');
    setRows(null);
    return api.get('/api/recipients').then(setRows, (ex) => { setRows([]); setLoadErr(ex.message); });
  };
  useEffect(() => { load(); }, []);

  // Guruhlar ro'yxati (tartib serverdagidek)
  const groups = useMemo(() => {
    const m = new Map();
    for (const r of rows || []) {
      const g = m.get(r.group_id) || { id: r.group_id, name: r.group_name, hue: r.hue, ids: [], linked: 0 };
      g.ids.push(r.id);
      g.linked += Number(r.linked) || 0;
      m.set(r.group_id, g);
    }
    return [...m.values()];
  }, [rows]);

  // Yuklangandan keyin guruhni tanlash: berilgan → admin uchun "hammasi" → birinchisi
  useEffect(() => {
    if (!rows) return;
    if (gid && (gid === 'all' ? isAdmin : groups.some((g) => String(g.id) === gid))) return;
    setGid(isAdmin && groups.length > 1 ? 'all' : groups[0] ? String(groups[0].id) : '');
  }, [rows]);

  // Oldindan tanlangan o'quvchini ko'rinadigan qilish
  useEffect(() => {
    if (rows && mode === 'student') listRef.current?.querySelector('[aria-pressed="true"]')?.scrollIntoView({ block: 'nearest' });
  }, [rows, mode]);

  const student = rows?.find((r) => r.id === sid) || null;
  const group = groups.find((g) => String(g.id) === gid) || null;
  const allRows = rows || [];

  // Kimga yuboriladi
  let target = { count: 0, linked: 0, body: null };
  if (mode === 'student' && student) {
    target = { count: 1, linked: Number(student.linked) || 0, body: { student_ids: [student.id] } };
  } else if (mode === 'group' && gid === 'all') {
    target = { count: allRows.length, linked: allRows.reduce((a, r) => a + (Number(r.linked) || 0), 0), body: { student_ids: allRows.map((r) => r.id) } };
  } else if (mode === 'group' && group) {
    target = { count: group.ids.length, linked: group.linked, body: { group_id: group.id } };
  }

  const needle = q.trim().toLowerCase();
  const found = needle ? allRows.filter((r) => r.full_name.toLowerCase().includes(needle) || (r.group_name || '').toLowerCase().includes(needle)) : allRows;

  const insert = (t) => {
    setText((cur) => {
      const base = cur.trimEnd();
      return (base ? base + (base.endsWith('.') || base.endsWith('!') || base.endsWith('?') ? ' ' : '\n') : '') + t;
    });
    setErr('');
    requestAnimationFrame(() => {
      const el = taRef.current;
      if (el) { el.focus(); el.setSelectionRange(el.value.length, el.value.length); }
    });
  };

  const msg = text.trim();
  const canSend = !!msg && msg.length <= MAX && target.count > 0 && !busy;

  const send = async () => {
    if (!canSend || sending.current) return;
    sending.current = true;
    setErr('');
    try {
      if (mode === 'group') {
        const where = gid === 'all' ? 'all groups' : group.name;
        const ok = await confirmDialog({
          title: `Send to the parents of ${plural(target.count, 'student')}?`,
          text: `Every connected parent in ${where} gets this message (${plural(target.linked, 'parent')} on Telegram).`,
          ok: 'Send',
        });
        if (!ok) return;
      }
      setBusy(true);
      const r = await api.post('/api/messages', { text: msg, ...target.body });
      const sub = `${r.no_link || 0} not connected · ${r.failed || 0} failed`;
      if (r.sent) toast(`Sent to ${plural(r.sent, 'parent')}`, { sub });
      else toast('Nobody received the message', { type: 'err', sub });
      sheet.close();
      app.refreshBadge?.();
      onSent?.(r);
    } catch (ex) {
      setErr(ex.message);
    } finally {
      sending.current = false;
      setBusy(false);
    }
  };

  return (
    <>
      <SheetBody>
        <div className={form}>
          <Segment full value={mode} onChange={(v) => { setMode(v); setErr(''); }} options={[['group', 'Group'], ['student', 'Student']]} />

          {rows == null ? (
            <div className={LOADING_BAR} aria-label="Loading" />
          ) : loadErr ? (
            <div className="flex items-center gap-2.5 p-3.5 rounded-field bg-absent/8 border border-absent/22 text-fg-2 text-[13.5px]">
              <Icon name="alert" size={18} className="text-absent" /><span className="flex-1">{loadErr}</span>
              <button type="button" className={btn({ size: 'sm' })} onClick={load}><Icon name="refresh" size={15} /> Retry</button>
            </div>
          ) : !allRows.length ? (
            <p className={hint}><Icon name="users" size={13} /> No students to message yet.</p>
          ) : mode === 'group' ? (
            <div className={field}><span className={fieldLabel}>Group</span>
              <Select
                aria-label="Group"
                value={gid}
                options={[
                  ...(isAdmin ? [{ value: 'all', label: 'All groups', icon: 'users', hint: allRows.length }] : []),
                  ...groups.map((g) => ({ value: String(g.id), label: g.name, hint: g.ids.length })),
                ]}
                onChange={(v) => setGid(String(v))}
              />
              <small className={hint}>
                <Icon name="users" size={13} /> {plural(target.count, 'student')} · {plural(target.linked, 'parent')} connected
              </small>
            </div>
          ) : (
            <div className={field}><span className={fieldLabel}>Student</span>
              <div className="relative">
                <Icon name="search" size={17} className="absolute left-[15px] top-1/2 -translate-y-1/2 text-fg-3" />
                <input className={inp('pl-11')} type="search" placeholder="Search by name or group" value={q} onChange={(e) => setQ(e.target.value)} />
              </div>
              <div ref={listRef} className="grid gap-0.5 max-h-[248px] overflow-y-auto overscroll-contain -mx-1 px-1 mobile:max-h-[208px]" role="listbox">
                {found.length ? found.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    className={ST_ROW}
                    aria-pressed={r.id === sid}
                    onClick={() => { setSid(r.id); setErr(''); }}
                  >
                    <Avatar name={r.full_name} size="xs" />
                    <span className="min-w-0 grid">
                      <b className="text-[14px] font-semibold whitespace-nowrap overflow-hidden text-ellipsis">{r.full_name}</b>
                      <small className="flex items-center gap-1.5 text-fg-3 text-[12px] whitespace-nowrap overflow-hidden">
                        <span className="size-[7px] rounded-full bg-[hsl(var(--hue)_90%_65%)] flex-none" style={{ '--hue': r.hue }} />{r.group_name}
                      </small>
                    </span>
                    <Icon name="send" size={14} sw={2} className={r.linked ? 'text-tg-2' : 'text-fg-3 opacity-40'} />
                  </button>
                )) : <p className="m-0 py-4 text-center text-fg-3 text-[13px]">No one found</p>}
              </div>
              {student && !student.linked ? (
                <span className={chip('warn', 'justify-self-start h-auto min-h-[26px] py-1 whitespace-normal')}>
                  <Icon name="bellOff" size={13} /> {student.full_name}'s parent isn't connected — the message can't be delivered
                </span>
              ) : null}
            </div>
          )}

          <label className={field}>
            <span className={cn(fieldLabel, 'flex justify-between')}>
              <span>Message</span>
              <span className={cn('tnum tracking-normal', text.length > MAX ? 'text-absent' : '')}>{text.length}/{MAX}</span>
            </span>
            <textarea
              ref={taRef}
              className={textarea('min-h-[132px]')}
              rows={5}
              maxLength={MAX}
              value={text}
              onChange={(e) => { setText(e.target.value); setErr(''); }}
              onKeyDown={(e) => { if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) send(); }}
              placeholder="Masalan: Ertaga dars soat 15:00 da bo'ladi."
            />
          </label>
          <div className="flex flex-wrap gap-1.5 -mt-2">
            {QUICK.map((t) => (
              <button key={t} type="button" className={chip('button', 'max-w-full overflow-hidden text-ellipsis')} title={t} onClick={() => insert(t)}>
                <Icon name="plus" size={12} sw={2.2} /> {t.length > 34 ? t.slice(0, 32) + '…' : t}
              </button>
            ))}
          </div>
          <p className={hint}><Icon name="send" size={13} /> Parents receive this in Telegram, signed with your name.</p>
          <div className={formErr} role="alert">{err}</div>
        </div>
      </SheetBody>
      <SheetFoot>
        <button type="button" className={btn({ variant: 'ghost' })} onClick={sheet.close}><span data-keep>Cancel</span></button>
        <span className="flex-1" />
        <button type="button" className={btn({ variant: 'primary' })} disabled={!canSend} onClick={send}>
          <Icon name="send" size={17} sw={2} /><span data-keep>{busy ? 'Sending…' : target.count > 1 ? `Send · ${target.count}` : 'Send'}</span>
        </button>
      </SheetFoot>
    </>
  );
}

/** Ota-onalarga xabar yozish oynasini ochish (darhol ochiladi, qabul qiluvchilar ichkarida yuklanadi) */
export function openComposer(app, { groupId, studentId, onSent } = {}) {
  return openSheet({
    title: 'Message to parents',
    sub: 'Delivered by the Telegram bot',
    content: (sheet) => <Composer sheet={sheet} app={app} groupId={groupId} studentId={studentId} onSent={onSent} />,
  });
}
