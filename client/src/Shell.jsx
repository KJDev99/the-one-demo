// Ilova qobig'i: yuqori panel, pastki "dock", marshrutlash, kutish animatsiyasi (ekran saqlovchi)
import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { api } from './lib/api.js';
import { sound } from './lib/sound.js';
import { hm, longDate, reducedMotion } from './lib/format.js';
import { AppCtx, parseHash, useNow } from './app.jsx';
import { Avatar, Icon, Logo } from './components/ui.jsx';
import { closeAllOverlays, confirmDialog, openSheet, OverlayHost, popMenu, SheetBody, toast } from './components/overlays.jsx';
import Saver from './Saver.jsx';
import { btn, cn, field, fieldLabel, form, formErr, inp, wrap } from './lib/cn.js';

const ROUTES = [
  { re: /^\/?$/, mod: () => import('./views/Home.jsx'), nav: 'home' },
  { re: /^\/group\/(\d+)(?:\/(\w+))?$/, mod: () => import('./views/Group.jsx'), params: (m) => ({ id: Number(m[1]), tab: m[2] || 'students' }), key: (p) => 'group:' + p.id, nav: 'home' },
  { re: /^\/transfer$/, mod: () => import('./views/Transfer.jsx'), nav: 'transfer' },
  { re: /^\/lottery$/, mod: () => import('./views/Lottery.jsx'), nav: 'lottery' },
  { re: /^\/payments$/, mod: () => import('./views/Payments.jsx'), nav: 'payments' },
  { re: /^\/messages$/, mod: () => import('./views/Messages.jsx'), nav: 'messages' },
  { re: /^\/settings$/, mod: () => import('./views/Settings.jsx'), nav: 'settings' },
];

function matchRoute(hash) {
  const { path, query } = parseHash(hash);
  const r = ROUTES.find((x) => x.re.test(path));
  if (!r) return null;
  const params = { ...(r.params ? r.params(path.match(r.re)) : {}), query };
  return { r, params, key: r.key ? r.key(params) : path };
}

function FatalView({ error }) {
  return (
    <div className="grid justify-items-center gap-2.5 px-5 py-20 text-center">
      <div className="relative size-24">
        <i className="absolute inset-0 rounded-full border border-white/10" />
        <i className="absolute inset-4 rounded-full border border-violet/30" />
        <i className="absolute -inset-3.5 rounded-full border border-dashed border-volt/20 animate-[spin_20s_linear_infinite]" />
        <b className="absolute left-1/2 top-1/2 size-3 -m-1.5 rounded-full bg-white shadow-[0_0_20px_var(--color-volt),0_0_50px_rgb(212_255_63/0.5)] animate-[breathe_3s_ease-in-out_infinite]" />
      </div>
      <h2 className="mt-4 mb-0 font-display text-[24px] font-semibold leading-[normal]">{error.status === 404 ? 'Not found' : 'Error'}</h2>
      <p className="my-[1em]">{error.message}</p>
      <a className={btn()} href="#/"><Icon name="arrowL" size={18} /> Home</a>
    </div>
  );
}

export default function Shell({ session, cosmos, onLogout, entering = false }) {
  const [sess, setSess] = useState(session);
  const [view, setView] = useState(null); // { key, Comp, params, data, error, nav, hash }
  const [progress, setProgress] = useState('');
  const [badge, setBadge] = useState(false);
  const [enter, setEnter] = useState(entering);
  const dirty = useRef(() => false);
  const cur = useRef(null);
  const navSeq = useRef(0);
  const now = useNow(10000);

  const refreshBadge = async () => {
    try {
      const rows = await api.get('/api/notifications?status=failed&limit=1');
      setBadge(rows.length > 0);
    } catch { /* */ }
  };

  const logout = async () => {
    if (dirty.current() && !(await confirmDialog({ title: 'You have unsaved changes', text: 'If you sign out, they will be lost.', ok: 'Sign out', danger: true }))) return;
    await api.post('/api/auth/logout').catch(() => {});
    dirty.current = () => false;
    closeAllOverlays();
    history.replaceState(null, '', '#/');
    onLogout();
  };

  const app = useMemo(() => ({
    ...sess,
    cosmos,
    dirty,
    refreshBadge,
    logout,
    setSettings: (settings) => setSess((s) => ({ ...s, settings })),
    setUser: (user) => setSess((s) => ({ ...s, user })),
  }), [sess]);

  const appRef = useRef(app);
  appRef.current = app;

  useEffect(() => {
    document.title = `${sess.settings.center_name || 'The-One'} — Teacher panel`;
  }, [sess.settings.center_name]);

  // Kirish animatsiyasi tugagach kosmosni to'xtatish
  useEffect(() => {
    if (entering) {
      const a = setTimeout(() => cosmos.stop(), 50);
      const b = setTimeout(() => setEnter(false), 1400);
      return () => { clearTimeout(a); clearTimeout(b); };
    }
    cosmos.stop();
  }, []);

  // ───── Marshrutlash ─────
  useEffect(() => {
    const route = async () => {
      const hash = location.hash || '#/';
      const m = matchRoute(hash);
      if (!m) { location.hash = '#/'; return; }
      const prev = cur.current;
      if (prev && hash !== prev.hash && dirty.current()) {
        const ok = await confirmDialog({ title: 'You have unsaved changes', text: 'If you leave this page, your changes won’t be saved.', ok: 'Leave anyway', danger: true });
        if (!ok) { history.replaceState(null, '', prev.hash); return; }
        dirty.current = () => false;
      }
      const seq = ++navSeq.current;
      // Xuddi shu sahifa (masalan, guruh ichida bo'lim almashishi) — qayta yuklamasdan
      if (prev && prev.key === m.key && !prev.error) {
        const next = { ...prev, params: m.params, hash };
        cur.current = next;
        setView(next);
        return;
      }
      setProgress('run');
      let next;
      try {
        const mod = await m.r.mod();
        const data = mod.load ? await mod.load(m.params, appRef.current) : null;
        next = { key: m.key, Comp: mod.default, params: m.params, data, nav: m.r.nav, hash };
      } catch (error) {
        next = { key: m.key + ':err', Comp: null, error, params: m.params, nav: m.r.nav, hash };
      }
      if (seq !== navSeq.current) return;
      setProgress('done');
      setTimeout(() => setProgress((p) => (p === 'done' ? '' : p)), 500);
      const swap = () => {
        dirty.current = () => false;
        cur.current = next;
        flushSync(() => setView(next));
        scrollTo({ top: 0 });
      };
      if (document.startViewTransition && !reducedMotion() && prev) document.startViewTransition(swap);
      else swap();
    };
    const onBeforeUnload = (e) => { if (dirty.current()) { e.preventDefault(); e.returnValue = ''; } };
    addEventListener('hashchange', route);
    addEventListener('beforeunload', onBeforeUnload);
    route();
    refreshBadge();
    return () => {
      removeEventListener('hashchange', route);
      removeEventListener('beforeunload', onBeforeUnload);
    };
  }, []);

  // Sessiya tugasa (API 401) — kirish sahnasiga qaytish
  useEffect(() => {
    const onExpired = () => { dirty.current = () => false; closeAllOverlays(); onLogout({ expired: true }); };
    addEventListener('theone:logout', onExpired);
    return () => removeEventListener('theone:logout', onExpired);
  }, []);

  const first = sess.user.name.split(' ')[0];
  const isAdmin = sess.user.role === 'admin';
  // Direktorda 6 ta tugma — mobil ekranga sig'ishi uchun ichki bo'shliqlar kichrayadi
  const tightDock = isAdmin;
  const Comp = view?.Comp;

  return (
    <AppCtx.Provider value={app}>
      <div
        className={cn(
          'relative min-h-dvh pb-[calc(var(--dock-h)_+_60px_+_env(safe-area-inset-bottom))] transition-[padding] duration-400 ease-smooth',
          // saqlash paneli ko'ringanda (views/common.jsx: data-savebar="show") — pastdan ko'proq joy
          '[body:has([data-savebar=show])_&]:pb-[calc(var(--dock-h)_+_150px_+_env(safe-area-inset-bottom))]',
          enter && 'animate-app-in',
        )}
      >
        <div
          className={cn(
            'fixed inset-x-0 top-0 z-60 h-0.5 pointer-events-none origin-left',
            'bg-[linear-gradient(90deg,var(--color-violet),var(--color-volt))] shadow-[0_0_12px_var(--color-volt)]',
            progress === 'run' && 'opacity-100 animate-prog [transform:scaleX(0)]',
            progress === 'done' && 'opacity-0 [transform:scaleX(1)] [transition:opacity_0.4s_0.15s]',
            !progress && 'opacity-0 [transform:scaleX(0)]',
          )}
          aria-hidden="true"
        />
        <header
          className={cn(
            'sticky top-0 z-30 flex items-center justify-between gap-4',
            'pt-[max(14px,env(safe-area-inset-top))] px-[clamp(16px,4vw,40px)] pb-3.5',
            'bg-[linear-gradient(to_bottom,rgb(5_6_8/0.92),rgb(5_6_8/0.6)_70%,transparent)] backdrop-blur-[10px]',
            '[mask-image:linear-gradient(to_bottom,#000_calc(100%_-_12px),transparent)] [view-transition-name:topbar]',
          )}
        >
          <a className="inline-flex items-center gap-[11px] no-underline" href="#/" aria-label="Home">
            <Logo /><b className="font-display text-[13px] font-bold leading-none tracking-[0.3em]">THE ONE</b>
          </a>
          <div className="flex items-center gap-2.5">
            {import.meta.env.VITE_DEMO === '1' ? (
              <span
                className="px-2.5 py-1.5 rounded-full border border-violet/30 bg-violet/12 font-display text-[10.5px] font-bold leading-none tracking-[0.18em] text-violet"
                title="Demo version: sample data only, nothing is saved or sent. Reloading the page resets everything."
              >
                DEMO
              </span>
            ) : null}
            <div className="grid text-right leading-[1.15] mobile:hidden">
              <b className="font-display text-[14px] font-medium leading-[normal] tracking-[0.04em] tnum">{hm(now)}</b>
              <small className="text-[11.5px] text-fg-3">{longDate(now)}</small>
            </div>
            <button
              className={cn(
                'flex items-center gap-2 h-[46px] py-1 pl-1 pr-2.5 mobile:pr-2 rounded-field border border-line bg-white/3 cursor-pointer',
                'transition-[background-color,border-color] duration-200 hover:bg-white/7 hover:border-line-2',
              )}
              aria-label="Profile menu"
              onClick={(e) => userMenu(e.currentTarget, app)}
            >
              <Avatar name={sess.user.name} size="sm" className="rounded-[12px]" />
              <span className="font-semibold text-[14px] mobile:hidden">{first}</span>
              <Icon name="chevD" size={16} className="text-fg-3" />
            </button>
          </div>
        </header>
        <main className={cn(wrap, 'relative z-1')} id="view">
          {view?.error ? <FatalView error={view.error} /> : Comp ? <Comp key={view.key} params={view.params} data={view.data} /> : null}
        </main>
        <nav
          className={cn(
            'fixed left-1/2 bottom-[calc(16px_+_env(safe-area-inset-bottom))] -translate-x-1/2 z-40 flex gap-1 p-[7px] rounded-[26px]',
            'bg-[rgb(14_16_22/0.74)] border border-white/10 backdrop-blur-[22px] backdrop-saturate-170',
            'shadow-[0_24px_60px_-14px_rgb(0_0_0/0.85),inset_0_1px_0_rgb(255_255_255/0.07)] [view-transition-name:dock]',
            'mobile:w-[calc(100vw_-_20px)] mobile:justify-between mobile:bottom-[calc(10px_+_env(safe-area-inset-bottom))]',
            tightDock && 'mobile:gap-0.5',
          )}
          aria-label="Main menu"
        >
          <DockLink href="#/" on={view?.nav === 'home'} icon="orbit" iconSize={22} label="Groups" tight={tightDock} />
          <DockLink href="#/transfer" on={view?.nav === 'transfer'} icon="transfer" iconSize={22} label="Transfer" tight={tightDock} />
          <DockLink href="#/lottery" on={view?.nav === 'lottery'} icon="ticket" iconSize={21} label="Lottery" tight={tightDock} />
          {isAdmin ? <DockLink href="#/payments" on={view?.nav === 'payments'} icon="wallet" iconSize={21} label="Payments" tight={tightDock} /> : null}
          <DockLink href="#/messages" on={view?.nav === 'messages'} icon="send" iconSize={21} label="Messages" tight={tightDock}>
            <i
              className="absolute top-[9px] right-2.5 size-2 rounded-full bg-absent shadow-[0_0_0_2.5px_#0e1016,0_0_10px_var(--color-absent)]"
              hidden={!badge}
            />
          </DockLink>
          <DockLink href="#/settings" on={view?.nav === 'settings'} icon="sliders" iconSize={21} label="Settings" tight={tightDock} />
        </nav>
        <Saver cosmos={cosmos} />
      </div>
      <OverlayHost />
    </AppCtx.Provider>
  );
}

// ───────────── Pastki dock havolasi ─────────────
function DockLink({ href, on, icon, iconSize, label, tight = false, children }) {
  return (
    <a
      href={href}
      className={cn(
        'relative flex items-center h-[50px] rounded-[19px] no-underline font-sans text-[13.5px] font-semibold leading-none mobile:flex-none mobile:h-[46px]',
        '[transition:background-color_0.4s_var(--ease-smooth),color_0.3s,padding_0.45s_var(--ease-spring-soft),gap_0.45s_var(--ease-spring-soft),transform_0.3s_var(--ease-spring)]',
        on
          ? 'gap-[9px] pl-4 pr-[19px] mobile:pl-[13px] mobile:pr-4 bg-volt text-volt-ink shadow-[0_8px_26px_-10px_rgb(212_255_63/0.8)] active:[transform:scale(0.94)]'
          : 'gap-0 px-[15px] mobile:px-[14px] text-fg-2 hover:bg-white/8 hover:text-fg hover:[transform:translateY(-3px)]',
        tight && (on ? 'mobile:pl-[11px] mobile:pr-[13px]' : 'mobile:px-[11px]'),
      )}
    >
      <Icon name={icon} size={iconSize} />
      <span
        className={cn(
          'overflow-hidden whitespace-nowrap [transition:max-width_0.5s_var(--ease-spring-soft),opacity_0.3s]',
          on ? 'max-w-[130px] opacity-100 mobile:max-w-[96px] mobile:text-[13px]' : 'max-w-0 opacity-0',
        )}
      >
        {label}
      </span>
      {children}
    </a>
  );
}

// ───────────── Foydalanuvchi menyusi ─────────────
function userMenu(anchor, app) {
  const calm = document.documentElement.classList.contains('calm');
  popMenu(anchor, [
    { icon: 'key', label: 'Change password', onClick: changePassword },
    {
      icon: sound.muted ? 'volumeX' : 'volume',
      label: sound.muted ? 'Sound: off' : 'Sound: on',
      onClick: () => { const m = sound.toggle(); toast(m ? 'Sound off' : 'Sound on', { type: 'info', ms: 1800 }); },
    },
    {
      icon: 'moon',
      label: calm ? 'Animations: reduced' : 'Animations: full',
      onClick: () => {
        const on = document.documentElement.classList.toggle('calm');
        localStorage.setItem('theone:calm', on ? '1' : '0');
        toast(on ? 'Animations reduced' : 'Full animations on', { type: 'info', ms: 1800 });
      },
    },
    '-',
    { icon: 'logout', label: 'Sign out', danger: true, onClick: app.logout },
  ]);
}

function PasswordForm({ sheet }) {
  const [f, setF] = useState({ current: '', next: '', again: '' });
  const [err, setErr] = useState('');
  const first = useRef(null);
  useEffect(() => { first.current?.focus(); }, []);
  const ch = (k) => (e) => setF({ ...f, [k]: e.target.value });
  const submit = async (e) => {
    e.preventDefault();
    if (f.next !== f.again) { setErr('New passwords don’t match'); return; }
    try {
      await api.post('/api/me/password', { current: f.current, next: f.next });
      sheet.close();
      toast('Password changed');
    } catch (ex) { setErr(ex.message); }
  };
  return (
    <SheetBody>
      <form className={form} onSubmit={submit}>
        <label className={field}><span className={fieldLabel}>Current password</span><input ref={first} className={inp()} type="password" autoComplete="current-password" required value={f.current} onChange={ch('current')} /></label>
        <label className={field}><span className={fieldLabel}>New password</span><input className={inp()} type="password" autoComplete="new-password" minLength={4} required value={f.next} onChange={ch('next')} /></label>
        <label className={field}><span className={fieldLabel}>Repeat new password</span><input className={inp()} type="password" autoComplete="new-password" required value={f.again} onChange={ch('again')} /></label>
        <div className={formErr} role="alert">{err}</div>
        <button className={btn({ variant: 'primary', size: 'lg' }, 'w-full')} type="submit"><Icon name="check" size={18} sw={2.2} /> Save</button>
      </form>
    </SheetBody>
  );
}

export function changePassword() {
  openSheet({ title: 'Change password', sub: 'At least 4 characters', content: (sheet) => <PasswordForm sheet={sheet} /> });
}
