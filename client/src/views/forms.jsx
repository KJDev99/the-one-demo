// Guruh va o'quvchi formalari (sheet ichida), ota-onani botga ulash kartasi
import { useEffect, useRef, useState } from 'react';
import { api, apiUrl } from '../lib/api.js';
import { DAYS, fmtPhone, phoneMask, phoneValue } from '../lib/format.js';
import { Avatar, copyText, Icon, MoneyInput, PhoneInput, Segment, shareTelegram, sparks } from '../components/ui.jsx';
import { confirmDialog, openSheet, SheetBody, SheetFoot, toast } from '../components/overlays.jsx';
import { btn, chip, cn, dangerText, eyebrow, field, fieldLabel, fieldRow, fieldSep, form, formErr, hint, inp, textarea } from '../lib/cn.js';
import { Select, Suggest } from '../components/Select.jsx';

const HUES = [75, 262, 188, 338, 28, 152, 212, 48, 300, 120];
const LEVELS = ['Beginner', 'Elementary', 'Pre-Intermediate', 'Intermediate', 'Upper-Intermediate', 'Advanced', 'Kids', 'University prep'];
const DURATIONS = [45, 60, 80, 90, 120, 150, 180];

// Hafta kuni tugmasi (aria-pressed — tanlangan)
const DAY_BTN = cn(
  'flex-1 h-[46px] rounded-[14px] border border-line bg-white/3 text-fg-2 font-sans text-[13px] font-semibold leading-[normal] cursor-pointer',
  'transition-all duration-250 ease-spring hover:border-line-2 hover:text-fg mobile:h-[42px] mobile:text-[12px]',
  'aria-pressed:bg-[hsl(var(--hue)_95%_65%)] aria-pressed:text-[#07080b] aria-pressed:border-transparent aria-pressed:-translate-y-px',
  'aria-pressed:shadow-[0_8px_22px_-10px_hsl(var(--hue)_95%_55%)]',
);
// Rang tanlash doirachasi
const HUE_BTN = cn(
  'size-[34px] rounded-full border-2 border-transparent cursor-pointer hover:scale-112',
  'bg-[radial-gradient(circle_at_35%_30%,hsl(var(--hue)_100%_80%),hsl(var(--hue)_90%_50%))]',
  '[transition:scale_0.3s_var(--ease-spring),box-shadow_0.3s]',
  'aria-pressed:shadow-[0_0_0_3px_var(--color-bg),0_0_0_5px_hsl(var(--hue)_95%_65%),0_0_22px_hsl(var(--hue)_95%_55%)]',
);
// Taklif kartasi (mobil — bitta ustun, markazda)
const INVITE = 'w-full mt-1.5 mb-2.5 items-center text-left mobile:text-center';

// ───────────── Guruh formasi ─────────────
function GroupForm({ sheet, app, group, onSaved }) {
  const isAdmin = app.user.role === 'admin';
  // Bitta o'qituvchi bo'lsa (direktor = o'qituvchi) — tanlash shart emas, guruh unga biriktiriladi
  const pickTeacher = isAdmin && !app.solo;
  // O'qituvchilar ro'yxati forma ochilgandan keyin yuklanadi (oyna kutmasdan darhol ochiladi)
  const [teachers, setTeachers] = useState(null);
  useEffect(() => {
    if (!pickTeacher) return;
    let live = true;
    api.get('/api/teachers').then((t) => live && setTeachers(t)).catch(() => live && setTeachers([]));
    return () => { live = false; };
  }, [pickTeacher]);
  const [g, setG] = useState(() => {
    const base = group || { days: [1, 3, 5], time: '14:00', duration: 90, hue: HUES[Math.floor(Math.random() * HUES.length)], teacher_id: app.user.id };
    return {
      name: base.name || '',
      subject: base.subject || '',
      level: base.level || '',
      days: [...(base.days || [])],
      time: base.time || '',
      duration: Number(base.duration) || 90,
      room: base.room || '',
      hue: base.hue,
      teacher_id: base.teacher_id,
      price: Number(base.price) > 0 ? Number(base.price) : '',
    };
  });
  const [err, setErr] = useState('');
  const nameRef = useRef(null);
  const ch = (k) => (e) => setG({ ...g, [k]: e.target.value });
  const toggleDay = (d) => setG({ ...g, days: g.days.includes(d) ? g.days.filter((x) => x !== d) : [...g.days, d].sort() });

  useEffect(() => {
    if (!group) { const t = setTimeout(() => nameRef.current?.focus(), 350); return () => clearTimeout(t); }
  }, []);

  const save = async (e) => {
    e?.preventDefault();
    const body = {
      name: g.name,
      subject: g.subject,
      level: g.level,
      days: g.days,
      time: g.time || null,
      duration: Number(g.duration),
      room: g.room,
      hue: g.hue,
      ...(isAdmin && g.teacher_id ? { teacher_id: Number(g.teacher_id) } : {}),
      // Narx faqat direktorga; eski javobda price bo'lmasa va maydon bo'sh qolsa — yubormaymiz (narx o'chib ketmasin)
      ...(isAdmin && (!group || group.price != null || g.price !== '') ? { price: g.price === '' ? 0 : Math.round(Number(g.price)) } : {}),
    };
    if (!body.name.trim()) { setErr('Enter a group name'); nameRef.current?.focus(); return; }
    try {
      const res = group ? await api.put(`/api/groups/${group.id}`, body) : await api.post('/api/groups', body);
      sheet.close();
      toast(group ? 'Group updated' : 'Group created', { sub: body.name });
      onSaved?.(group ? group.id : res.id);
    } catch (ex) { setErr(ex.message); }
  };

  const archive = async () => {
    if (!(await confirmDialog({ title: 'Archive this group?', text: 'The group will be removed from the list. Attendance and grade history are kept.', ok: 'Archive', danger: true }))) return;
    try {
      await api.del(`/api/groups/${group.id}`);
      sheet.close();
      toast('Group archived');
      location.hash = '#/';
    } catch (ex) { toast(ex.message, { type: 'err' }); }
  };

  return (
    <>
      <SheetBody>
        <form className={form} style={{ '--hue': g.hue }} onSubmit={save}>
          <label className={field}><span className={fieldLabel}>Group name *</span><input ref={nameRef} className={inp()} value={g.name} onChange={ch('name')} placeholder="e.g. General English" required maxLength={60} /></label>
          <div className={isAdmin ? fieldRow : 'grid'}>
            <label className={field}><span className={fieldLabel}>Level</span>
              <Suggest value={g.level} options={LEVELS} onChange={(v) => setG((x) => ({ ...x, level: v }))} placeholder="e.g. Intermediate" />
            </label>
            {isAdmin ? (
              <label className={field}><span className={fieldLabel}>Monthly price</span>
                <MoneyInput value={g.price} onChange={(v) => setG((x) => ({ ...x, price: v }))} placeholder="Optional" />
              </label>
            ) : null}
          </div>
          {pickTeacher ? (
            <div className={field}><span className={fieldLabel}>Teacher</span>
              <Select
                aria-label="Teacher"
                value={g.teacher_id ?? ''}
                placeholder={teachers ? 'Choose a teacher' : 'Loading…'}
                options={(teachers || []).filter((t) => t.active).map((t) => ({ value: t.id, label: t.name }))}
                onChange={(v) => setG((x) => ({ ...x, teacher_id: Number(v) }))}
              />
            </div>
          ) : null}
          <div className={field}><span className={fieldLabel}>Class days</span>
            <div className="flex gap-1.5">
              {DAYS.map((d) => <button key={d.v} type="button" className={DAY_BTN} aria-pressed={g.days.includes(d.v)} title={d.l} onClick={() => toggleDay(d.v)}>{d.s}</button>)}
            </div>
            <div className="flex gap-1.5 flex-wrap">
              {[['1,3,5', 'Mon · Wed · Fri'], ['2,4,6', 'Tue · Thu · Sat'], ['1,2,3,4,5,6', 'Every day']].map(([v, l]) => (
                <button key={v} type="button" className={chip('button')} onClick={() => setG({ ...g, days: v.split(',').map(Number) })}>{l}</button>
              ))}
            </div>
          </div>
          <div className={fieldRow}>
            <label className={field}><span className={fieldLabel}>Start time</span><input className={inp()} type="time" value={g.time} onChange={ch('time')} /></label>
            <div className={field}><span className={fieldLabel}>Duration</span>
              <Select
                aria-label="Duration"
                value={g.duration}
                options={DURATIONS.map((m) => ({ value: m, label: m >= 60 && m % 30 === 0 ? `${m} min · ${m / 60} h` : `${m} min` }))}
                onChange={(v) => setG((x) => ({ ...x, duration: Number(v) }))}
              />
            </div>
          </div>
          <div className={field}><span className={fieldLabel}>Color</span>
            <div className="flex gap-2 flex-wrap">
              {HUES.map((h) => <button key={h} type="button" className={HUE_BTN} style={{ '--hue': h }} aria-pressed={h === g.hue} aria-label={`Color ${h}`} onClick={() => setG({ ...g, hue: h })} />)}
            </div>
          </div>
          <div className={formErr} role="alert">{err}</div>
          <button type="submit" hidden />
        </form>
      </SheetBody>
      <SheetFoot>
        {group ? <button className={btn({ variant: 'ghost' }, dangerText)} onClick={archive}><Icon name="archive" size={17} /> Archive</button> : null}
        <span className="flex-1" />
        <button className={btn({ variant: 'primary' })} onClick={save}><Icon name="check" size={18} sw={2.2} /> {group ? 'Save' : 'Create'}</button>
      </SheetFoot>
    </>
  );
}

export function openGroupForm(app, group = null, onSaved) {
  openSheet({
    title: group ? 'Edit group' : 'New group',
    sub: group ? group.name : 'Enter the group details',
    content: (sheet) => <GroupForm sheet={sheet} app={app} group={group} onSaved={onSaved} />,
  });
}

// ───────────── Ota-onani botga ulash kartasi ─────────────
export function InviteCard({ student, link }) {
  if (!link) {
    return (
      <div
        className={cn(
          INVITE,
          'flex gap-2.5 p-3.5 rounded-field bg-late/8 border border-late/22 text-fg-2 text-[13.5px]',
        )}
      >
        <Icon name="alert" size={18} /> <span>The bot isn't connected yet, so no link can be created. Check <b>BOT_TOKEN</b> in the <b>.env</b> file.</span>
      </div>
    );
  }
  return (
    <div
      className={cn(
        INVITE,
        'grid grid-cols-[auto_1fr] gap-[18px] p-4 rounded-panel border border-tg/22 mobile:grid-cols-1 mobile:justify-items-center',
        'bg-[linear-gradient(135deg,rgb(42_171_238/0.09),rgb(255_255_255/0.02))]',
      )}
    >
      <div className="p-2.5 rounded-[18px] bg-[#f4f6fb] shadow-[0_10px_30px_-10px_rgb(42_171_238/0.5)]"><img className="size-28" src={apiUrl(`/api/qr?text=${encodeURIComponent(link)}`)} alt="QR code" width="132" height="132" /></div>
      <div className="[&_p]:my-2 [&_p]:text-[13.5px] [&_p]:text-fg-2">
        <p className={cn(eyebrow, 'my-2 text-[13.5px] leading-none text-fg-2')}>Connect parent on Telegram</p>
        <p>Send this personal link to the parent or show them the QR code. They're connected as soon as they tap <b>Start</b>.</p>
        <code
          className={cn(
            'block px-2.5 py-2 rounded-[10px] bg-black/30 font-mono text-[12px] font-medium leading-[normal] text-tg-2',
            'overflow-hidden text-ellipsis whitespace-nowrap mobile:max-w-[260px] mobile:mx-auto',
          )}
        >{link.replace('https://', '')}</code>
        <div className="flex gap-2 mt-2.5 flex-wrap mobile:justify-center">
          <button className={btn({ size: 'sm' })} onClick={() => copyText(link)}><Icon name="copy" size={16} /> Copy</button>
          <button
            className={btn({ variant: 'tg', size: 'sm' })}
            onClick={() => shareTelegram(link, `Assalomu alaykum! ${student.full_name} ning davomati va baholari haqida xabar olish uchun botni oching va «Start» tugmasini bosing:`)}
          >
            <Icon name="send" size={16} /> Send via Telegram
          </button>
        </div>
      </div>
    </div>
  );
}

// ───────────── O'quvchi formasi ─────────────
function StudentForm({ sheet, groupId, student, onSaved, onMore }) {
  const s = student || { parent_relation: 'ona' };
  const [f, setF] = useState({
    full_name: s.full_name || '',
    phone: phoneMask(s.phone),
    parent_relation: s.parent_relation || 'ona',
    parent_name: s.parent_name || '',
    parent_phone: phoneMask(s.parent_phone),
    parent2_phone: phoneMask(s.parent2_phone),
    note: s.note || '',
  });
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const [added, setAdded] = useState(null); // { student, invite_link }
  const nameRef = useRef(null);
  const saveRef = useRef(null);
  const set = (k) => (v) => setF((x) => ({ ...x, [k]: v }));
  const ch = (k) => (e) => set(k)(e.target.value);

  useEffect(() => {
    if (!student) { const t = setTimeout(() => nameRef.current?.focus(), 350); return () => clearTimeout(t); }
  }, []);

  const save = async (e) => {
    e?.preventDefault();
    const phone = phoneValue(f.phone);
    const pphone = phoneValue(f.parent_phone);
    const p2 = phoneValue(f.parent2_phone);
    if (!f.full_name.trim()) { setErr('Enter a full name'); return; }
    if (phone === null) { setErr("Student's phone is incomplete (9 digits)"); return; }
    if (pphone === null) { setErr("Parent's phone is incomplete (9 digits)"); return; }
    if (p2 === null) { setErr('Extra phone is incomplete'); return; }
    const body = {
      full_name: f.full_name.trim(),
      phone,
      parent_phone: pphone,
      parent2_phone: p2,
      parent_name: f.parent_name.trim(),
      parent_relation: f.parent_relation,
      note: f.note.trim(),
    };
    setBusy(true);
    try {
      if (student) {
        const r = await api.put(`/api/students/${student.id}`, body);
        sheet.close();
        toast('Changes saved', { sub: body.full_name });
        onSaved?.(r.student);
      } else {
        const r = await api.post(`/api/groups/${groupId}/students`, body);
        sparks(saveRef.current);
        onSaved?.(r.student);
        setAdded(r);
      }
    } catch (ex) {
      setErr(ex.message);
      setBusy(false);
    }
  };

  // Muvaffaqiyat + ota-onani ulash
  if (added) {
    const st = added.student;
    return (
      <>
        <SheetBody>
          <div className="grid justify-items-center text-center gap-1.5 pt-2.5">
            <div className="relative animate-[pop_0.6s_var(--ease-spring)]"><Avatar name={st.full_name} size="xl" />
              <div className="absolute -right-2 -bottom-2 size-[38px] rounded-full grid place-items-center bg-volt text-volt-ink shadow-[0_0_0_4px_#0e1117,0_0_24px_rgb(212_255_63/0.6)]"><Icon name="check" size={20} sw={3} /></div></div>
            <h3 className="mt-[18px] font-display text-[21px] font-semibold leading-[normal] tracking-[-0.03em]">{st.full_name} added</h3>
            <p className="mb-3.5 text-fg-2">{st.parent_phone ? <>Parent: <b>{fmtPhone(st.parent_phone)}</b></> : 'No parent phone — notifications won\'t be sent'}</p>
            <InviteCard student={st} link={added.invite_link} />
            <p className={cn(hint, 'justify-center text-center mb-3.5')}><Icon name="sparkle" size={13} /><span>If the parent opens the bot via the general link and shares <b>this number</b>, they're connected automatically.</span></p>
          </div>
        </SheetBody>
        <SheetFoot>
          <button className={btn()} onClick={sheet.close}>Done</button>
          <span className="flex-1" />
          <button className={btn({ variant: 'primary' })} onClick={() => { sheet.close(); setTimeout(onMore, 250); }}><Icon name="userPlus" size={18} /> Add another</button>
        </SheetFoot>
      </>
    );
  }

  return (
    <>
      <SheetBody>
        <form className={form} autoComplete="off" onSubmit={save}>
          <label className={field}><span className={fieldLabel}>Full name *</span><input ref={nameRef} className={inp()} value={f.full_name} onChange={ch('full_name')} placeholder="Ali Valiyev" required maxLength={80} /></label>
          <label className={field}><span className={fieldLabel}>Student's phone</span><PhoneInput name="phone" value={f.phone} onChange={set('phone')} /></label>
          <div className={fieldSep}><span><Icon name="users" size={16} /> Parent</span></div>
          <div className={field}><span className={fieldLabel}>Relation</span>
            <Segment full value={f.parent_relation} onChange={set('parent_relation')} options={[['ona', 'Mother'], ['ota', 'Father'], ['vasiy', 'Guardian']]} />
          </div>
          <label className={field}><span className={fieldLabel}>Parent's name</span><input className={inp()} value={f.parent_name} onChange={ch('parent_name')} placeholder="Gulnora Valiyeva" maxLength={80} /></label>
          <label className={field}><span className={fieldLabel}>Parent's phone</span><PhoneInput name="parent_phone" value={f.parent_phone} onChange={set('parent_phone')} />
            <small className={hint}><Icon name="send" size={13} /> If the student is absent or gets a low grade, a message goes to the Telegram linked to this number</small></label>
          <label className={field}><span className={fieldLabel}>Extra phone (optional)</span><PhoneInput name="parent2_phone" value={f.parent2_phone} onChange={set('parent2_phone')} placeholder="second parent" /></label>
          <label className={field}><span className={fieldLabel}>Note</span><textarea className={textarea()} rows={2} maxLength={300} value={f.note} onChange={ch('note')} placeholder="e.g. has allergies, attends the 2nd shift" /></label>
          <div className={formErr} role="alert">{err}</div>
          <button type="submit" hidden />
        </form>
      </SheetBody>
      <SheetFoot>
        <span className="flex-1" />
        <button ref={saveRef} className={btn({ variant: 'primary' })} disabled={busy} onClick={save}><Icon name="check" size={18} sw={2.2} /> {student ? 'Save' : 'Add'}</button>
      </SheetFoot>
    </>
  );
}

export function openStudentForm(app, groupId, student = null, onSaved) {
  openSheet({
    title: student ? 'Edit student' : 'New student',
    sub: student ? student.full_name : 'Parent phone is used for notifications',
    content: (sheet) => (
      <StudentForm
        sheet={sheet}
        groupId={groupId}
        student={student}
        onSaved={onSaved}
        onMore={() => openStudentForm(app, groupId, null, onSaved)}
      />
    ),
  });
}
