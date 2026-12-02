// Kirish sahnasi: "Hammasi bir nuqtadan boshlanadi".
// 1) Qorong'ulikda bitta yorug' nuqta. Uni bosib turing → zarrachalar yig'iladi → portlash → orbita va kirish oynasi.
// 2) 20 soniya hech narsa bosilmasa — kutish animatsiyasi ("shou"): shakllar (Hello, globus, kitob, atom, 8.0 ...).
// 3) Sichqoncha qimirlasa yoki ekranga tegilsa — shou to'xtaydi, orbita va kirish oynasi qaytadi.
import { useEffect, useRef, useState } from 'react';
import { api } from './lib/api.js';
import { sound } from './lib/sound.js';
import { haptic, hm, idleSeconds, isTouch, plural, reducedMotion } from './lib/format.js';
import { Icon, Letters, Logo } from './components/ui.jsx';
import { btn, cn, eyebrow, field, fieldLabel, iconBtn, inp } from './lib/cn.js';

export default function Login({ cosmos, publicInfo = {}, onSuccess }) {
  const nodeRef = useRef(null);
  const formRef = useRef(null);
  const loginRef = useRef(null);
  const passRef = useRef(null);
  const m = useRef({}); // holat mashinasi amallari

  const [phase, setPhase] = useState('void');
  const [cap, setCap] = useState(null);
  const [err, setErr] = useState('');
  const [clock, setClock] = useState(hm());
  const [muted, setMuted] = useState(sound.muted);
  const [showPass, setShowPass] = useState(false);
  const [caps, setCaps] = useState(false);
  const [login, setLogin] = useState('');
  const [password, setPassword] = useState('');

  useEffect(() => {
    const t = setInterval(() => setClock(hm()), 1000);
    return () => clearInterval(t);
  }, []);

  // ───── Holat mashinasi (kadrlar tsikli, kosmos, ovoz) ─────
  useEffect(() => {
    const node = nodeRef.current;
    const form = formRef.current;
    const calm = reducedMotion();
    const idleMs = idleSeconds() * 1000 || Infinity;
    let state = 'void';
    let charge = 0;
    let holding = false;
    let auto = false;
    let toShow = false;
    let lastInput = performance.now();
    let lastFocus = null;
    let destroyed = false;
    let busy = false;
    let capN = 0;
    const timers = [];
    const later = (fn, ms) => timers.push(setTimeout(fn, ms));

    const set = (s) => { state = s; setPhase(s); };
    const focusField = () => (loginRef.current.value ? passRef.current : loginRef.current).focus({ preventScroll: true });

    cosmos.layout = 'login';
    cosmos.start();
    cosmos.toVoid();

    function beginCharge(isAuto, show = false) {
      if (state !== 'void' && state !== 'charge') return;
      auto = isAuto;
      toShow = show;
      if (state === 'void') {
        set('charge');
        cosmos.beginCharge();
        if (!show) sound.humStart();
      }
    }

    function bang() {
      set('bang');
      sound.humStop();
      if (!toShow) { sound.bang(); haptic([18, 30, 40]); }
      node.classList.remove('banged');
      node.classList.toggle('soft', toShow);
      void node.offsetWidth;
      node.classList.add('banged');
      if (toShow) {
        cosmos.bang('show', onScene);
        later(() => { if (state === 'bang') set('show'); }, 380);
      } else {
        cosmos.bang('ring');
        later(() => {
          if (state !== 'bang') return;
          set('login');
          lastInput = performance.now();
          if (!isTouch()) later(focusField, 650);
        }, 520);
      }
    }

    // ───── Shou (kutish animatsiyasi) ─────
    function onScene(idx, text, total) {
      setCap({ idx, text, total, k: ++capN });
    }
    function startShow() {
      if (calm) return;
      lastFocus = document.activeElement && form.contains(document.activeElement) ? document.activeElement : null;
      document.activeElement?.blur?.();
      set('show');
      cosmos.startShow(onScene);
    }
    function wake() {
      if (state !== 'show' && state !== 'bang') return;
      if (state === 'bang' && !toShow) return;
      cosmos.toRing(false);
      set('login');
      lastInput = performance.now();
      if (lastFocus && !isTouch()) later(() => lastFocus?.focus({ preventScroll: true }), 500);
    }

    // ───── Kirish ─────
    function fail(msg) {
      setErr(msg);
      form.classList.remove('shake');
      void form.offsetWidth;
      form.classList.add('shake');
      sound.error();
      haptic([30, 40, 30]);
      cosmos.pulse([1, 0.3, 0.42]);
      focusField();
    }
    function success(session) {
      set('success');
      sound.success();
      haptic(25);
      cosmos.implode();
      later(() => {
        node.classList.add('leaving');
        later(() => { destroyed = true; onSuccess(session); }, 560);
      }, 700);
    }
    async function submit() {
      if (busy || state !== 'login') return;
      setErr('');
      const l = loginRef.current.value.trim();
      const p = passRef.current.value;
      if (!l || !p) return fail('Enter your username and password');
      busy = true;
      form.classList.add('busy');
      try {
        success(await api.post('/api/auth/login', { login: l, password: p }));
      } catch (e) {
        busy = false;
        form.classList.remove('busy');
        setPassword('');
        fail(e.data?.left != null && e.data.left < 5 ? `${e.message} · ${plural(e.data.left, 'attempt')} left` : e.message);
      }
    }
    m.current = { submit, touch: () => { lastInput = performance.now(); } };

    // ───── Kiritish hodisalari ─────
    let lastMove = null;
    const onPointerMove = (e) => {
      cosmos.pointer(e.clientX, e.clientY);
      if (lastMove && Math.hypot(e.clientX - lastMove.x, e.clientY - lastMove.y) > 6) {
        lastInput = performance.now();
        if (state === 'show') wake();
      }
      lastMove = { x: e.clientX, y: e.clientY };
    };
    const onPointerDown = (e) => {
      lastInput = performance.now();
      if (e.target.closest('[data-sound]')) return;
      if (state === 'show') { wake(); return; }
      if (state === 'void') {
        holding = true;
        node.setPointerCapture?.(e.pointerId);
        beginCharge(false);
      } else if (state === 'charge') {
        holding = true;
        if (toShow) { toShow = false; auto = false; sound.humStart(); }
      } else if (state === 'login' && !e.target.closest('[data-lcard]')) {
        cosmos.ripple(e.clientX, e.clientY);
        sound.tick(true);
      }
    };
    const onPointerUp = () => {
      if (state === 'charge' && holding && charge < 0.3) auto = true; // qisqa bosish ham yetadi
      holding = false;
    };
    const onKey = (e) => {
      lastInput = performance.now();
      if (state === 'show') { wake(); if (e.key !== 'Tab') e.preventDefault(); return; }
      if (state === 'void' && !e.metaKey && !e.ctrlKey && !e.altKey) { e.preventDefault(); beginCharge(true); }
      else if (state === 'charge' && toShow) { toShow = false; auto = true; sound.humStart(); }
      if (state === 'login' && e.getModifierState) setCaps(e.getModifierState('CapsLock') && document.activeElement === passRef.current);
    };
    const onLeave = () => cosmos.pointerOut();
    const onWheel = () => { lastInput = performance.now(); if (state === 'show') wake(); };

    node.addEventListener('pointermove', onPointerMove);
    node.addEventListener('pointerdown', onPointerDown);
    node.addEventListener('pointerleave', onLeave);
    node.addEventListener('wheel', onWheel, { passive: true });
    addEventListener('pointerup', onPointerUp);
    addEventListener('pointercancel', onPointerUp);
    addEventListener('keydown', onKey, true);

    // ───── Asosiy tsikl: zaryad va kutish taymerlari ─────
    let lastT = performance.now();
    let raf;
    const loop = (t) => {
      if (destroyed) return;
      const dt = Math.min(0.05, (t - lastT) / 1000);
      lastT = t;
      if (state === 'charge') {
        if (holding || auto) charge = Math.min(1, charge + dt / (auto ? (toShow ? 1.5 : 0.75) : 1.05));
        else charge = Math.max(0, charge - dt * 1.4);
        node.style.setProperty('--p', charge.toFixed(3));
        cosmos.chargeP = charge;
        sound.humUpdate(charge);
        if (charge >= 1) bang();
        else if (charge <= 0 && !holding && !auto) { set('void'); sound.humStop(); cosmos.toVoid(); }
      }
      const idle = performance.now() - lastInput;
      // 20 soniya harakatsizlik → kutish animatsiyasi
      if (state === 'void' && idle > idleMs && !calm) beginCharge(true, true);
      if (state === 'login' && idle > idleMs && !busy && !document.hidden) startShow();
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);

    // Harakatni kamaytirish rejimi: to'g'ridan-to'g'ri kirish oynasi
    if (calm) {
      cosmos.toRing(true);
      set('login');
    }

    return () => {
      destroyed = true;
      cancelAnimationFrame(raf);
      timers.forEach(clearTimeout);
      node.removeEventListener('pointermove', onPointerMove);
      node.removeEventListener('pointerdown', onPointerDown);
      node.removeEventListener('pointerleave', onLeave);
      node.removeEventListener('wheel', onWheel);
      removeEventListener('pointerup', onPointerUp);
      removeEventListener('pointercancel', onPointerUp);
      removeEventListener('keydown', onKey, true);
      sound.humStop();
      cosmos.stopShow();
    };
  }, []);

  const usable = phase === 'login';
  const tab = usable ? 0 : -1;
  const onInput = (setter) => (e) => { setter(e.target.value); setErr(''); m.current.touch?.(); };
  const dark = phase !== 'void' && phase !== 'charge'; // nuqta yo'qolgan holatlar

  return (
    // Ildiz va forma klasslari o'zgarmas: banged/soft/leaving/shake/busy JS orqali qo'shiladi (React ularni o'chirib yubormasin)
    <div
      className={cn(
        'group/login fixed inset-0 overflow-hidden select-none touch-manipulation [--p:0] [&_input]:select-text',
        '[&.leaving]:animate-fade-out',
      )}
      data-state={phase}
      ref={nodeRef}
    >
      <div
        className={cn(
          'absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 pointer-events-none whitespace-nowrap',
          'font-display text-[clamp(80px,19vw,300px)] font-extrabold leading-none text-transparent [-webkit-text-stroke:1px_rgb(255_255_255/0.045)]',
          '[transition:opacity_2s_var(--ease-smooth),letter-spacing_2.4s_var(--ease-smooth)]',
          phase === 'login' || phase === 'success' ? 'opacity-100 tracking-[0.02em]' : 'opacity-0 tracking-[-0.04em]',
        )}
        aria-hidden="true"
      >
        THE ONE
      </div>
      <header
        className={cn(
          'absolute inset-x-0 top-0 z-8 flex items-center justify-between transition-opacity duration-1000',
          'pt-[max(20px,env(safe-area-inset-top))] px-[clamp(18px,3vw,34px)] pb-5',
          phase === 'login' || phase === 'show' ? 'opacity-100' : 'opacity-55',
        )}
      >
        <div className="inline-flex items-center gap-[11px] no-underline">
          <Logo />
          <b className="font-display text-[13px] font-bold leading-none tracking-[0.3em]">THE ONE</b>
          <small className="ml-0.5 font-sans text-[10.5px] font-medium leading-none tracking-[0.16em] uppercase text-fg-3 mobile:hidden">learning center</small>
        </div>
        <div className="flex items-center gap-2">
          <span
            className={cn(
              'font-display font-medium leading-none tracking-[0.06em] tnum',
              phase === 'show' ? 'text-[15px] text-fg' : 'text-[13px] text-fg-2',
            )}
          >
            {clock}
          </span>
          <button className={iconBtn()} data-sound aria-label="Sound" onClick={(e) => { e.stopPropagation(); setMuted(sound.toggle()); }}>
            <Icon name={muted ? 'volumeX' : 'volume'} size={18} />
          </button>
        </div>
      </header>

      {/* Yagona nuqta */}
      <div className="absolute left-1/2 top-1/2 size-0 z-4 pointer-events-none" aria-hidden="true">
        <svg
          className={cn(
            'absolute -left-[66px] -top-[66px] size-[132px] [transform:rotate(-90deg)] transition-opacity duration-300',
            phase === 'charge' ? 'opacity-100' : 'opacity-0',
          )}
          viewBox="0 0 120 120"
        >
          <circle className="fill-none stroke-white/8 stroke-[1.5]" cx="60" cy="60" r="54" />
          <circle
            className={cn(
              'fill-none stroke-volt stroke-[1.5] [stroke-dasharray:100] [stroke-dashoffset:calc(100_-_var(--p)_*_100)] [stroke-linecap:round]',
              'drop-shadow-[0_0_6px_var(--color-volt)]',
            )}
            cx="60"
            cy="60"
            r="54"
            pathLength="100"
          />
        </svg>
        <div
          className={cn(
            'absolute -left-[7px] -top-[7px] size-[14px] rounded-full bg-white',
            'shadow-[0_0_10px_2px_#fff,0_0_34px_8px_rgb(212_255_63/0.65),0_0_110px_34px_rgb(212_255_63/0.2),0_0_220px_80px_rgb(149_131_255/0.1)]',
            phase === 'void' && 'animate-breathe [transition:opacity_0.5s,transform_0.2s]',
            phase === 'charge' && cn(
              '[transform:scale(calc(1_+_var(--p)_*_2.6))] [transition:opacity_0.5s,transform_0.2s]',
              "after:content-[''] after:absolute after:-inset-1.5 after:rounded-full after:border after:border-volt/80 after:animate-core-ping",
            ),
            dark && 'opacity-0 [transform:scale(6)] [transition:opacity_0.35s,transform_0.5s_var(--ease-smooth)]',
          )}
        />
        <div
          className={cn(
            'absolute top-[70px] left-0 w-[min(92vw,640px)] -translate-x-1/2 text-center mobile:top-[60px]',
            '[transition:opacity_0.6s,transform_0.8s_var(--ease-smooth)]',
            phase === 'charge' && 'opacity-[calc(1_-_var(--p)_*_1.6)]',
            dark && 'opacity-0 [transform:translateY(20px)]',
          )}
        >
          <p className="m-0 font-display text-[clamp(19px,2.6vw,30px)] font-light leading-[1.3] tracking-[-0.015em]">
            <Letters text="Everything starts from a single point" delay={500} step={38} />
          </p>
          <p
            className={cn(
              'mt-[18px] mb-0 inline-flex items-center gap-2.5 font-sans text-[11px] font-semibold leading-none tracking-[0.24em] uppercase text-fg-3',
              'opacity-0 animate-[fade-in_1s_2.2s_forwards,hint-pulse_2.6s_3.2s_ease-in-out_infinite]',
            )}
          >
            <span
              className={cn(
                'relative size-4 rounded-full border-[1.5px] border-volt',
                "after:content-[''] after:absolute after:inset-[3px] after:rounded-full after:bg-volt after:animate-hold-dot",
              )}
            />
            Press and hold the dot
          </p>
        </div>
      </div>
      {/* Portlash to'lqini (soft — shou uchun binafsha) */}
      <div
        className={cn(
          'absolute left-1/2 top-1/2 z-3 size-[170vmax] -mt-[85vmax] -ml-[85vmax] rounded-full pointer-events-none opacity-0 [transform:scale(0.002)]',
          'border-2 border-volt/85 shadow-[0_0_60px_rgb(212_255_63/0.4),inset_0_0_60px_rgb(212_255_63/0.3)]',
          'group-[.banged]/login:animate-shock group-[.soft]/login:border-violet/60',
        )}
        aria-hidden="true"
      />

      <form
        className={cn(
          'group/lcard absolute left-1/2 top-1/2 z-6 grid gap-4 w-[min(408px,calc(100vw_-_28px))] -translate-x-1/2 -translate-y-1/2',
          'px-7 pt-[30px] pb-6 rounded-[32px] mobile:px-5 mobile:pt-[26px] mobile:pb-5 mobile:rounded-[28px]',
          'bg-[linear-gradient(160deg,rgb(255_255_255/0.085),rgb(255_255_255/0.02)_42%,rgb(9_11_16/0.6))] border border-white/10',
          'backdrop-blur-[24px] backdrop-saturate-150',
          'shadow-[inset_0_1px_0_rgb(255_255_255/0.14),0_50px_100px_-40px_rgb(0_0_0/0.95),0_0_90px_-30px_rgb(212_255_63/0.28)]',
          "before:content-[''] before:absolute before:-top-px before:left-[16%] before:right-[16%] before:h-px",
          'before:bg-[linear-gradient(90deg,transparent,rgb(212_255_63/0.9),transparent)]',
          // yashirin holat
          'opacity-0 [transform:translateY(34px)_scale(0.92)] [filter:blur(12px)] pointer-events-none',
          '[transition:opacity_0.7s_var(--ease-smooth),transform_0.9s_var(--ease-spring-soft),filter_0.7s_var(--ease-smooth)]',
          // kirish holati
          'group-data-[state=login]/login:opacity-100 group-data-[state=login]/login:[transform:none] group-data-[state=login]/login:[filter:none]',
          'group-data-[state=login]/login:pointer-events-auto group-data-[state=login]/login:delay-80',
          // muvaffaqiyat: karta nuqtaga yutiladi
          'group-data-[state=success]/login:[transform:scale(0.2)] group-data-[state=success]/login:[filter:blur(10px)_brightness(3)]',
          'group-data-[state=success]/login:[transition:opacity_0.6s,transform_0.65s_cubic-bezier(0.6,0,0.8,0.2),filter_0.5s]',
          '[&.shake]:animate-shake',
        )}
        data-lcard
        ref={formRef}
        noValidate
        autoComplete="on"
        onSubmit={(e) => { e.preventDefault(); m.current.submit?.(); }}
      >
        <div className="flex items-center gap-3.5 mb-1.5">
          <Logo className="size-[52px] drop-shadow-[0_8px_24px_rgb(212_255_63/0.35)]" />
          <div>
            <p className={eyebrow}>Teacher panel</p>
            <h1 className="mt-2 mb-0 font-display text-[26px] font-semibold leading-[1.05] tracking-[-0.03em]">Welcome back</h1>
          </div>
        </div>
        <label className={field}>
          <span className={fieldLabel}>Username</span>
          <div className="group/iw relative">
            <Icon name="user" size={18} className={wrapIcon} />
            <input ref={loginRef} className={inp('pl-[46px] pr-12')} name="login" autoComplete="username" autoCapitalize="off" spellCheck="false" required tabIndex={tab} value={login} onChange={onInput(setLogin)} />
          </div>
        </label>
        <label className={field}>
          <span className={fieldLabel}>Password</span>
          <div className="group/iw relative">
            <Icon name="lock" size={18} className={wrapIcon} />
            <input
              ref={passRef}
              className={inp('pl-[46px] pr-12')}
              name="password"
              type={showPass ? 'text' : 'password'}
              autoComplete="current-password"
              required
              tabIndex={tab}
              value={password}
              onChange={onInput(setPassword)}
              onBlur={() => setCaps(false)}
            />
            <button
              type="button"
              className={cn(
                'absolute right-1.5 top-1/2 -translate-y-1/2 size-[38px] grid place-items-center rounded-tile border-0 bg-transparent text-fg-3 cursor-pointer',
                'hover:text-fg hover:bg-white/6',
              )}
              aria-label={showPass ? 'Hide password' : 'Show password'}
              tabIndex={-1}
              onClick={() => { setShowPass((v) => !v); passRef.current.focus(); }}
            >
              <Icon name={showPass ? 'eyeOff' : 'eye'} size={18} />
            </button>
          </div>
          <small className={cn('items-center gap-1.5 text-[12px] text-late', caps ? 'flex' : 'hidden')}><Icon name="alert" size={13} /> Caps Lock is on</small>
        </label>
        <div className="min-h-0 text-center text-[13.5px] font-medium text-absent empty:hidden" role="alert">{err}</div>
        <button
          className={btn(
            { variant: 'primary', size: 'lg' },
            'group/lbtn w-full mt-1',
            // yuborilmoqda: matn yashirinadi, aylanuvchi halqa
            'group-[.busy]/lcard:pointer-events-none group-[.busy]/lcard:text-transparent',
            "group-[.busy]/lcard:after:content-[''] group-[.busy]/lcard:after:absolute group-[.busy]/lcard:after:size-5 group-[.busy]/lcard:after:rounded-full",
            'group-[.busy]/lcard:after:border-[2.5px] group-[.busy]/lcard:after:border-volt-ink/25 group-[.busy]/lcard:after:border-t-volt-ink',
            'group-[.busy]/lcard:after:animate-[spin_0.7s_linear_infinite]',
          )}
          type="submit"
          tabIndex={tab}
        >
          <span>Sign in</span>
          <Icon name="arrowR" size={19} sw={2} className="transition-transform duration-300 ease-spring group-hover/lbtn:translate-x-1" />
        </button>
        {import.meta.env.VITE_DEMO === '1'
          ? <p className="mt-0.5 mb-0 text-center text-[12.5px] text-fg-3">Demo: <b className="text-volt font-semibold">demo</b> / <b className="text-volt font-semibold">demo</b></p>
          : <p className="mt-0.5 mb-0 text-center text-[12.5px] text-fg-3">For teachers only</p>}
      </form>

      <div className={cn(showCap, phase === 'show' && 'opacity-100')} aria-live="polite">
        <span className={showIdx}>{cap ? `${String(cap.idx + 1).padStart(2, '0')} / ${String(cap.total).padStart(2, '0')}` : ''}</span>
        <p className={showTxt} key={cap?.k || 0}>{cap ? <Letters text={cap.text} /> : null}</p>
      </div>
      <div className={cn(showHint, phase === 'show' && 'opacity-100 delay-3000 animate-[hint-pulse_3s_3s_infinite]')}>
        {isTouch() ? 'Tap the screen to continue' : 'Move the mouse to continue'}
      </div>
      {/* Chaqnash: portlashda (soft/shou holatida emas) va chiqishda */}
      <div
        className={cn(
          'absolute inset-0 z-9 pointer-events-none opacity-0',
          'bg-[radial-gradient(circle_at_50%_50%,#fff_0%,rgb(230_255_160/0.75)_18%,rgb(212_255_63/0.2)_45%,transparent_70%)]',
          phase !== 'show' && 'group-[.banged:not(.soft):not(.leaving)]/login:animate-flash',
          'group-[.leaving]/login:animate-flash-out',
        )}
        aria-hidden="true"
      />
    </div>
  );
}

// Maydon ichidagi ikonka (fokusda volt rangga o'tadi)
const wrapIcon = 'absolute left-[15px] top-1/2 -translate-y-1/2 text-fg-3 pointer-events-none transition-colors duration-200 group-focus-within/iw:text-volt';

// Shou yozuvlari (Saver.jsx da ham xuddi shunday)
const showCap = 'absolute inset-x-0 bottom-[clamp(80px,13vh,140px)] z-7 px-5 text-center pointer-events-none opacity-0 transition-opacity duration-800';
const showIdx = 'font-sans text-[11px] font-semibold leading-none tracking-[0.32em] text-volt';
const showTxt = 'mt-3.5 mb-0 font-display text-[clamp(21px,3.1vw,38px)] font-light leading-[1.22] tracking-[-0.02em]';
const showHint = cn(
  'absolute left-1/2 bottom-[max(26px,env(safe-area-inset-bottom))] -translate-x-1/2 z-7 whitespace-nowrap opacity-0 transition-opacity duration-1000',
  'font-sans text-[10.5px] font-semibold leading-none tracking-[0.26em] uppercase text-fg-3',
);
