// Sozlamalar: profil, markaz, baholash shkalasi, xabarnomalar (shablon + jonli Telegram ko'rinishi), o'qituvchilar
import { Fragment, useLayoutEffect, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { sound } from '../lib/sound.js';
import { fmtPhone, IDLE_OPTIONS, idleSeconds, phoneMask, phoneValue, plural, prefs } from '../lib/format.js';
import { useApp, useDirtyGuard } from '../app.jsx';
import { Avatar, Icon, PhoneInput, Segment, sparks } from '../components/ui.jsx';
import { openSheet, SheetBody, SheetFoot, toast } from '../components/overlays.jsx';
import { SaveBar } from './common.jsx';
import { changePassword } from '../Shell.jsx';
import { btn, card, chip, cn, displaySm, eyebrow, field, fieldLabel, form, formErr, hint, iconBtn, inp, pageHead, textarea } from '../lib/cn.js';
import { Select } from '../components/Select.jsx';

const TPL = [
  { k: 'tpl_absent', sw: 'notify_absent', l: 'Absent from lesson', i: 'x', c: 'var(--color-absent)' },
  { k: 'tpl_late', sw: 'notify_late', l: 'Late for lesson', i: 'clock', c: 'var(--color-late)' },
  { k: 'tpl_low', sw: 'notify_low', l: 'Low grade', i: 'star', c: 'var(--color-violet)' },
];
const VARS = [
  ['{name}', 'Student'], ['{group}', 'Group'], ['{date}', 'Date'], ['{score}', 'Score'], ['{max}', 'Max score'], ['{note}', 'Note'], ['{center}', 'Center'],
];
const SCALES = [100, 10, 5].map((v) => [v, `${v}-point`]);
// Umumiy uslublar
const secSup = 'static align-top ml-0.5 font-sans text-[12px] font-semibold leading-[normal] text-fg-3';
/** Sozlama kartasi (kartalar orasidagi 16px — `mt-4` alohida beriladi) */
const setCard = cn(card, 'grid gap-[18px] content-start py-[22px] px-6');
const setH3 = 'm-0 flex items-center gap-2.5 font-display text-[18px] font-semibold leading-[normal] tracking-[-0.02em]';
const setRow = 'flex items-center justify-between gap-4 py-3 border-t border-line';
const setRowSmall = 'text-fg-3 text-[12.5px]';
const stepBtn = cn(
  'size-11 rounded-[14px] border border-line-2 bg-white/4 font-sans text-[20px] font-medium leading-[normal] cursor-pointer',
  'transition-all duration-200 ease-spring hover:bg-white/9 active:scale-90',
);
// Telegram pufakchasi (katta variant)
const tgBubbleBig = cn(
  'relative max-w-full pt-2.5 px-3.5 pb-5 rounded-[16px_16px_16px_6px] bg-[#182533] text-[#e9eef4] text-[14px] leading-[1.5] whitespace-pre-line',
  'shadow-[inset_0_1px_0_rgb(255_255_255/0.05)] [&_b]:font-bold [&_b]:text-white [&_i]:text-[#a9c2da]',
);
// Faqat ko'rish rejimi: tugmalar bosilmaydi
const ro = 'pointer-events-none opacity-50';

const KEYS = ['center_name', 'grade_max', 'low_threshold', 'notify_absent', 'notify_late', 'notify_low', 'tpl_absent', 'tpl_late', 'tpl_low'];
const pick = (s) => Object.fromEntries(KEYS.map((k) => [k, s[k]]));

// Belgilar: shablon ichida HTML o'rniga ishlatiladigan maxsus belgilar (matndan oldindan tozalanadi)
const B1 = '\u0001', B0 = '\u0002', I1 = '\u0003', I0 = '\u0004';

/** Telegram shablonini React tugunlariga aylantirish: *qalin*, _kursiv_, {o'rinbosar} */
function renderTpl(tpl, vars) {
  const marked = String(tpl)
    .replace(/[\u0001-\u0004]/g, '')
    .replace(/\*([^*\n]+)\*/g, `${B1}$1${B0}`)
    .replace(/(^|[\s(])_([^_\n]+)_(?=$|[\s.,!?)])/gm, `$1${I1}$2${I0}`)
    .replace(/\{(\w+)\}/g, (m, k) => (k in vars ? String(vars[k]).replace(/[\u0001-\u0004]/g, '') : m));
  const out = [];
  let b = false;
  let it = false;
  let buf = '';
  const flush = () => {
    if (!buf) return;
    let n = buf;
    if (it) n = <i>{n}</i>;
    if (b) n = <b>{n}</b>;
    out.push(<Fragment key={out.length}>{n}</Fragment>);
    buf = '';
  };
  for (const ch of marked) {
    if (ch === B1 || ch === B0 || ch === I1 || ch === I0) {
      flush();
      if (ch === B1) b = true; else if (ch === B0) b = false;
      else if (ch === I1) it = true; else it = false;
    } else buf += ch;
  }
  flush();
  return out;
}

function Switch({ on, name, onToggle, readOnly = false }) {
  return (
    <button
      type="button"
      className={cn(
        'relative flex-none w-12 h-7 border-0 rounded-full bg-white/12 cursor-pointer transition-[background-color] duration-300 aria-checked:bg-volt',
        "after:content-[''] after:absolute after:top-[3px] after:left-[3px] after:size-[22px] after:rounded-full after:bg-white",
        'after:shadow-[0_2px_6px_rgb(0_0_0/0.4)] after:[transition:translate_0.4s_var(--ease-spring),background-color_0.3s]',
        'aria-checked:after:translate-x-5 aria-checked:after:bg-[#0b0f00]',
        readOnly && ro,
      )}
      role="switch"
      aria-checked={!!on}
      data-sw={name}
      onClick={(e) => { e.stopPropagation(); onToggle?.(); }}
    />
  );
}

export async function load(params, app) {
  const teachers = app.user.role === 'admin' ? await api.get('/api/teachers') : [];
  return { teachers };
}

export default function Settings({ data }) {
  const app = useApp();
  const admin = app.user.role === 'admin';
  const [s, setS] = useState(() => ({ ...app.settings }));
  const [original, setOriginal] = useState(() => JSON.stringify(pick(app.settings)));
  const [teachers, setTeachers] = useState(() => data?.teachers || []);
  const [active, setActive] = useState('tpl_absent');
  const [busy, setBusy] = useState(false);
  const [soundOn, setSoundOn] = useState(() => !sound.muted);
  const [motionOn, setMotionOn] = useState(() => !document.documentElement.classList.contains('calm'));
  const [idle, setIdle] = useState(() => idleSeconds());
  const ta = useRef(null);
  const caret = useRef(null);
  const saveBtn = useRef(null);

  const dirty = admin && JSON.stringify(pick(s)) !== original;
  useDirtyGuard(() => dirty);

  // O'rinbosar qo'shilgandan keyin kursorni joyiga qo'yish
  useLayoutEffect(() => {
    if (caret.current == null || !ta.current) return;
    ta.current.focus();
    ta.current.setSelectionRange(caret.current, caret.current);
    caret.current = null;
  });

  const patch = (p) => setS((x) => ({ ...x, ...p }));

  // ───── Profil / ilova ─────
  const toggleSound = () => {
    const on = !soundOn;
    setSoundOn(on);
    if (sound.muted === on) sound.toggle();
    if (on) sound.tick(true);
  };
  const toggleMotion = () => {
    const on = !motionOn;
    setMotionOn(on);
    document.documentElement.classList.toggle('calm', !on);
    localStorage.setItem('theone:calm', on ? '0' : '1');
  };
  const changeIdle = (e) => {
    const v = Number(e.target.value);
    setIdle(v);
    prefs.set('idle', v);
    dispatchEvent(new Event('theone:idle-changed'));
    const label = IDLE_OPTIONS.find(([x]) => x === v)?.[1];
    toast(v ? `Screensaver: after ${label}` : 'Screensaver off', { type: 'info', ms: 2000 });
  };

  // ───── Baholash ─────
  const setScale = (v) => {
    setS((x) => {
      const old = Number(x.grade_max);
      const grade_max = Number(v);
      let low = Math.max(0, Math.round((x.low_threshold / old) * grade_max));
      if (low >= grade_max) low = Math.round(grade_max * 0.6);
      return { ...x, grade_max, low_threshold: low };
    });
  };
  const step = (dir) => {
    if (!admin) return;
    setS((x) => {
      const st = Number(x.grade_max) === 100 ? 5 : 1;
      return { ...x, low_threshold: Math.max(0, Math.min(Number(x.grade_max) - 1, Number(x.low_threshold) + dir * st)) };
    });
  };

  // ───── Shablonlar ─────
  const insertVar = (v) => {
    if (!admin) return;
    const el = ta.current;
    const cur = s[active] || '';
    const a = el?.selectionStart ?? cur.length;
    const b = el?.selectionEnd ?? a;
    caret.current = a + v.length;
    patch({ [active]: cur.slice(0, a) + v + cur.slice(b) });
  };
  const vars = {
    name: 'Ali Valiyev', group: 'General English', date: '1-dekabr (seshanba)', center: s.center_name || 'The-One',
    score: String(Math.max(0, Number(s.low_threshold) - (Number(s.grade_max) === 100 ? 10 : 1))), max: String(s.grade_max), note: '\nNote: homework not done',
  };
  // Eski (o'zbekcha) o'rinbosarlar server tomonida ham qabul qilinadi — ko'rinishda ham to'ldiramiz
  Object.assign(vars, { ism: vars.name, guruh: vars.group, sana: vars.date, ball: vars.score, izoh: vars.note, markaz: vars.center });

  // ───── Saqlash ─────
  const save = async () => {
    setBusy(true);
    try {
      const res = await api.put('/api/settings', pick(s));
      app.setSettings(res);
      const next = { ...s, ...res };
      setS(next);
      setOriginal(JSON.stringify(pick(next)));
      sparks(saveBtn.current);
      toast('Settings saved');
    } catch (ex) { toast(ex.message, { type: 'err' }); }
    setBusy(false);
  };
  const reset = () => {
    const o = JSON.parse(original);
    setS((x) => ({ ...x, ...o }));
  };

  // ───── O'qituvchilar ─────
  const teacherForm = (t = null) => {
    openSheet({
      title: t ? 'Edit teacher' : 'New teacher',
      sub: t ? '@' + t.login : 'Share the login and password with the teacher',
      content: (sheet) => <TeacherForm t={t} sheet={sheet} onSaved={setTeachers} />,
    });
  };

  return (
    <div>
      <section className={pageHead}>
        <p className={eyebrow}><Icon name="sliders" size={14} /> Admin</p>
        <h1 className={displaySm}>Settings</h1>
      </section>

      <div className="grid grid-cols-2 gap-4 mt-[22px] tablet:grid-cols-1">
        <section className={setCard}>
          <div className="flex gap-4 items-center">
            <Avatar name={app.user.name} size="lg" />
            <div>
              <h3 className={setH3}>{app.user.name}</h3>
              <p className="mt-1.5 mb-0 text-[13.5px] text-fg-2">{admin ? (app.solo ? 'Director · Teacher' : 'Director') : 'Teacher'} · login: <b>{app.user.login}</b></p>
            </div>
          </div>
          <div>
            <button className={btn()} onClick={changePassword}><Icon name="key" size={17} /> Change password</button>
          </div>
          <div className="grid gap-1">
            <div className={setRow}><div className="grid"><b>Sound effects</b><small className={setRowSmall}>Sounds for sign-in and marking attendance</small></div><Switch name="sound" on={soundOn} onToggle={toggleSound} /></div>
            <div className={setRow}><div className="grid"><b>Full animations</b><small className={setRowSmall}>Turn off on slower computers</small></div><Switch name="motion" on={motionOn} onToggle={toggleMotion} /></div>
            <div className={setRow}><div className="grid"><b>Screensaver</b><small className={setRowSmall}>Clock and animation when idle</small></div>
              <div className="w-[200px] max-w-[48vw]">
                <Select aria-label="Screensaver" data-saver value={idle} options={IDLE_OPTIONS.map(([v, l]) => ({ value: v, label: l }))} onChange={(v) => changeIdle({ target: { value: v } })} />
              </div>
            </div>
          </div>
        </section>

        <section className={setCard}>
          <h3 className={setH3}><Icon name="star" size={18} className="text-volt" /> Grading</h3>
          <div className={field}><span className={fieldLabel}>Scale</span>
            <Segment full readOnly={!admin} data-scale="" value={Number(s.grade_max)} options={SCALES} onChange={admin ? setScale : undefined} />
          </div>
          <div className={field}><span className={fieldLabel}>Low score threshold</span>
            <div className="flex items-center gap-3 flex-wrap">
              <button type="button" className={cn(stepBtn, !admin && ro)} data-step="-1" aria-label="Decrease" onClick={() => step(-1)}>−</button>
              <b className="min-w-[46px] text-center font-display text-[26px] font-semibold leading-[normal] text-absent" data-low="">{s.low_threshold}</b>
              <button type="button" className={cn(stepBtn, !admin && ro)} data-step="1" aria-label="Increase" onClick={() => step(1)}>+</button>
              <small className="basis-full text-fg-3 text-[12.5px]" data-low-hint="">{`Score of ${s.low_threshold} or below → message to parent`}</small>
            </div>
          </div>
          <label className={field}><span className={fieldLabel}>Center name</span>
            <input className={inp()} data-center="" value={s.center_name ?? ''} maxLength={60} disabled={!admin} onChange={(e) => patch({ center_name: e.target.value })} />
          </label>
        </section>
      </div>

      <section className={cn(setCard, 'mt-4')}>
        <div>
          <h3 className={setH3}><Icon name="bell" size={18} className="text-volt" /> Parent notifications</h3>
          <p className="mt-2 mb-0 text-fg-2 text-[13px]">Messages are sent automatically only for <b>today's and yesterday's</b> lessons. One message per event — re-saving won't send it again.</p>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_360px] gap-6 items-start laptop:grid-cols-1">
          <div className="grid gap-2">
            {TPL.map((t) => {
              const on = t.k === active;
              return (
                <div
                  key={t.k}
                  className={cn(
                    'grid grid-cols-[auto_1fr_auto] gap-3 items-center py-2.5 px-3 rounded-[16px] border border-line bg-white/2 cursor-pointer',
                    'transition-all duration-250 hover:bg-white/5',
                    on && 'border-[color:color-mix(in_srgb,var(--c)_55%,transparent)] bg-[color:color-mix(in_srgb,var(--c)_9%,transparent)] hover:bg-[color:color-mix(in_srgb,var(--c)_9%,transparent)]',
                  )}
                  data-tpl={t.k}
                  style={{ '--c': t.c }}
                  onClick={() => setActive(t.k)}
                >
                  <span className="size-8 flex-none grid place-items-center rounded-[11px] text-(--c) bg-[color:color-mix(in_srgb,var(--c)_15%,transparent)]">
                    <Icon name={t.i} size={16} sw={2.2} />
                  </span>
                  <b>{t.l}</b>
                  <Switch name={t.sw} on={s[t.sw]} readOnly={!admin} onToggle={() => { if (admin) patch({ [t.sw]: !s[t.sw] }); }} />
                </div>
              );
            })}
            <label className={cn(field, 'mt-2')}><span className={fieldLabel}>Message text</span>
              <textarea ref={ta} className={textarea()} rows={6} data-tpl-text="" maxLength={1000} disabled={!admin} value={s[active] ?? ''} onChange={(e) => patch({ [active]: e.target.value })} /></label>
            <div className="flex flex-wrap gap-1.5">
              {VARS.map(([v, l]) => (
                <button key={v} type="button" className={chip('button', 'font-mono text-[11.5px]')} data-var={v} title={l} onClick={() => insertVar(v)}>{v}</button>
              ))}
            </div>
            <p className={hint}>*bold* · _italic_ · placeholders are filled in automatically</p>
            <p className={hint}><Icon name="send" size={13} /> Parents receive notifications in Uzbek.</p>
          </div>
          <div className="rounded-[26px] overflow-hidden border border-white/10 bg-[#0e1621] shadow-[0_30px_60px_-30px_rgb(0_0_0/0.9)]">
            <div className="flex items-center gap-2.5 py-3 px-3.5 bg-[#17212b]">
              <span className="size-9 rounded-full grid place-items-center bg-[linear-gradient(140deg,#37b5f5,#1a7fd0)] text-white"><Icon name="send" size={16} sw={2} /></span>
              <div className="grid leading-[1.2]"><b>{s.center_name}</b><small className="text-[#6d8aa6] text-[12px]">bot</small></div>
            </div>
            <div className="min-h-[260px] py-[18px] px-3.5 [background:radial-gradient(circle_at_20%_20%,rgb(42_171_238/0.06),transparent_50%),#0e1621]">
              <div className={tgBubbleBig} data-preview="">
                {renderTpl(s[active] || '', vars)}
                <span className="absolute right-2.5 bottom-[5px] inline-flex items-center gap-[3px] text-[11px] text-[#6d8aa6] not-italic">
                  {new Date().toTimeString().slice(0, 5)}
                </span>
              </div>
            </div>
          </div>
        </div>
      </section>

      {admin ? (
        <section className={cn(setCard, 'mt-4')}>
          <div className="flex items-center justify-between gap-3.5 flex-wrap m-0">
            <h3 className={setH3}><Icon name="cap" size={18} className="text-volt" /> Teachers <sup className={secSup}>{teachers.length}</sup></h3>
            <button className={btn({ variant: 'primary', size: 'sm' })} data-add-t="" onClick={() => teacherForm()}><Icon name="plus" size={16} sw={2.2} /> Add</button>
          </div>
          <div className="grid gap-1" data-tlist="">
            {teachers.map((t) => (
              <div
                key={t.id}
                className={cn(
                  'grid grid-cols-[36px_minmax(0,1fr)_auto_auto_auto_40px] gap-3.5 items-center py-2.5 pr-1.5 pl-2 rounded-[16px] cursor-pointer',
                  'transition-[background-color] duration-200 hover:bg-white/4 tablet:grid-cols-[36px_minmax(0,1fr)_auto_40px]',
                  !t.active && 'opacity-50',
                )}
                data-id={t.id}
                onClick={() => teacherForm(t)}
              >
                <Avatar name={t.name} size="sm" />
                <div className="grid min-w-0"><b className="font-semibold">{t.name}</b><small className="text-fg-3 text-[12.5px]">@{t.login}{t.phone ? ' · ' + fmtPhone(t.phone) : ''}</small></div>
                <span className={t.role === 'admin' ? chip('hue') : chip('default', 'tablet:hidden')} style={{ '--hue': 75 }}>{t.role === 'admin' ? 'Director' : 'Teacher'}</span>
                <span className="text-[12.5px] text-fg-2 whitespace-nowrap tablet:hidden">{plural(t.group_count, 'group')} · {plural(t.student_count, 'student')}</span>
                {t.active ? null : <span className={chip('default', 'tablet:hidden')}>Deactivated</span>}
                <button className={iconBtn()} data-edit-t="" aria-label="Edit"><Icon name="edit" size={17} /></button>
              </div>
            ))}
          </div>
        </section>
      ) : null}

      {admin ? (
        <SaveBar
          show={dirty}
          title="Unsaved changes"
          sub="Your settings haven't been saved yet"
          busy={busy}
          onSave={save}
          onReset={reset}
          saveRef={saveBtn}
        />
      ) : null}
    </div>
  );
}

const genPassword = () => Array.from(crypto.getRandomValues(new Uint8Array(8)), (b) => 'abcdefghjkmnpqrstuvwxyz23456789'[b % 31]).join('');

function TeacherForm({ t, sheet, onSaved }) {
  const [name, setName] = useState(t?.name || '');
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState(() => (t ? '' : genPassword()));
  const [phone, setPhone] = useState(() => phoneMask(t?.phone || ''));
  const [role, setRole] = useState(t?.role || 'teacher');
  const [active, setActive] = useState(t ? !!t.active : true);
  const [err, setErr] = useState('');

  const submit = async () => {
    const ph = phoneValue(phone);
    if (ph === null) { setErr('Phone number is incomplete'); return; }
    const body = { name: name.trim(), phone: ph, role, password };
    try {
      if (t) {
        body.active = active;
        if (!body.password) delete body.password;
        await api.put(`/api/teachers/${t.id}`, body);
      } else {
        body.login = login.trim().toLowerCase();
        await api.post('/api/teachers', body);
      }
      sheet.close();
      toast(t ? 'Changes saved' : 'Teacher added', { sub: t ? body.name : `Login: ${body.login} · Password: ${body.password}`, ms: t ? 3000 : 9000 });
      onSaved(await api.get('/api/teachers'));
    } catch (ex) { setErr(ex.message); }
  };

  return (
    <>
      <SheetBody>
        <form className={form} id="tf" autoComplete="off" onSubmit={(e) => e.preventDefault()}>
          <label className={field}><span className={fieldLabel}>Full name *</span><input className={inp()} name="name" value={name} onChange={(e) => setName(e.target.value)} required /></label>
          {t ? null : (
            <label className={field}><span className={fieldLabel}>Login *</span>
              <input className={inp()} name="login" placeholder="e.g. aziza" autoCapitalize="off" spellCheck={false} required pattern="[A-Za-z0-9_.\-]{2,32}" value={login} onChange={(e) => setLogin(e.target.value)} />
            </label>
          )}
          <label className={field}><span className={fieldLabel}>{t ? 'New password (optional)' : 'Password *'}</span>
            <div className="flex gap-2">
              <input className={inp('font-mono tracking-[0.06em]')} name="password" type="text" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="new-password" required={!t} minLength={4} />
              <button type="button" className={btn({ size: 'sm' })} data-gen="" onClick={() => setPassword(genPassword())}><Icon name="refresh" size={15} /> Generate</button>
            </div>
          </label>
          <label className={field}><span className={fieldLabel}>Phone</span><PhoneInput name="phone" value={phone} onChange={setPhone} /></label>
          <div className={field}><span className={fieldLabel}>Role</span>
            <Segment full data-role="" value={role} options={[['teacher', 'Teacher'], ['admin', 'Director']]} onChange={setRole} />
          </div>
          {t ? (
            <div className={setRow}><div className="grid"><b>Active</b><small className={setRowSmall}>When off, they can't sign in</small></div><Switch name="active" on={active} onToggle={() => setActive((v) => !v)} /></div>
          ) : null}
          <div className={formErr} role="alert">{err}</div>
        </form>
      </SheetBody>
      <SheetFoot>
        <span className="flex-1" />
        <button className={btn({ variant: 'primary' })} data-save-t="" onClick={submit}><Icon name="check" size={18} sw={2.2} /> {t ? 'Save' : 'Create'}</button>
      </SheetFoot>
    </>
  );
}
