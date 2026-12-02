// Baraban sahnasi: to'liq ekran, ikki ko'rinish — 3D silindr yoki dumaloq g'ildirak, g'olibni zarrachalar va konfetti bilan e'lon qilish.
// G'olib SERVERDA tanlanadi (kriptografik tasodif); baraban esa shu raqamga to'xtaydigan animatsiya.
// Har aylantirishda barabandagi raqamlar tartibi yangidan aralashtiriladi.
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api } from '../lib/api.js';
import { sound } from '../lib/sound.js';
import { haptic, reducedMotion, shuffle } from '../lib/format.js';
import { COL, textShape } from '../lib/shapes.js';
import { Icon, Letters, Segment, sparks } from '../components/ui.jsx';
import { buildSegs, Wheel } from './LotteryWheel.jsx';
import { toast } from '../components/overlays.jsx';
import { btn, chip, cn, eyebrow, iconBtn } from '../lib/cn.js';

/** Sahnani ochish. onClose — yopilganda (sahifa ma'lumotini yangilash uchun) */
export function openDrawStage({ app, data, onClose }) {
  const host = document.createElement('div');
  document.body.append(host);
  const root = createRoot(host);
  const close = () => {
    root.unmount();
    host.remove();
    onClose?.();
  };
  root.render(<Stage app={app} data={data} close={close} />);
}

const MIN_FACES = 14;
const MAX_FACES = 30;
const CONFETTI = ['#d4ff3f', '#9583ff', '#5ce1ff', '#3be39b', '#ffc43d', '#ff75bd', '#ffffff'];

/** Kriptografik tasodifiy butun son [0, n) */
function rnd(n) {
  const r = new Uint32Array(1);
  crypto.getRandomValues(r);
  return r[0] % n;
}

/** Baraban yuzlari: g'olib raqami tasodifiy joyda, qolganlari aralash; 0-o'rinda hozir ko'rinib turgan raqam (sakrash bo'lmasin) */
function buildFaces(pool, target, front) {
  let others = shuffle(pool.filter((n) => n !== target));
  const want = Math.max(MIN_FACES, Math.min(MAX_FACES, pool.length + 1));
  while (others.length && others.length < want - 2) others = others.concat(shuffle(others)).slice(0, want - 2);
  others = others.slice(0, want - 2);
  const faces = [front ?? others.pop() ?? target, ...others];
  while (faces.length < want - 1) faces.push(faces[faces.length - 1] ?? target);
  const at = Math.floor(faces.length / 3) + rnd(Math.ceil((faces.length * 2) / 3)); // oldinroq emas — kamida bir necha yuz o'tsin
  faces.splice(at, 0, target);
  return { faces, targetIdx: at };
}

function confetti(layer) {
  if (!layer || reducedMotion()) return;
  const W = innerWidth;
  for (let i = 0; i < 110; i++) {
    const el = document.createElement('i');
    const s = 6 + rnd(7);
    const round = rnd(3) === 0;
    el.style.cssText = `position:absolute;left:${rnd(W)}px;top:-20px;width:${s}px;height:${round ? s : s * 0.45}px;border-radius:${round ? '50%' : '2px'};background:${CONFETTI[rnd(CONFETTI.length)]};pointer-events:none`;
    layer.append(el);
    const dx = (rnd(400) - 200);
    const a = el.animate(
      [
        { transform: 'translate(0,0) rotate(0deg)', opacity: 1 },
        { transform: `translate(${dx}px, ${innerHeight + 60}px) rotate(${360 + rnd(720)}deg)`, opacity: 0.9 },
      ],
      { duration: 2200 + rnd(1800), delay: rnd(500), easing: 'cubic-bezier(.2,.6,.4,1)', fill: 'forwards' },
    );
    a.onfinish = () => el.remove();
  }
}

function Stage({ app, data, close }) {
  const cosmos = app.cosmos;
  const openDraw = data.draws.find((x) => x.status === 'open') || null;
  const activeNumbers = data.tickets.filter((t) => !t.archived).map((t) => t.number);
  const players = new Set(data.tickets.filter((t) => !t.archived).map((t) => t.student_id)).size;

  const [phase, setPhase] = useState(openDraw ? 'loading' : 'intro'); // intro | loading | ready | spinning | landed | reveal | done
  const [draw, setDraw] = useState(openDraw);
  const [eligible, setEligible] = useState([]);
  const [spins, setSpins] = useState(Math.min(data.spins, Math.max(1, players)));
  const [faces, setFaces] = useState(() => buildFaces(activeNumbers, activeNumbers[0] ?? 1, null).faces);
  const [winner, setWinner] = useState(null);
  const [landIdx, setLandIdx] = useState(-1);
  // Baraban turi: 'drum' — silindr, 'wheel' — dumaloq g'ildirak (tanlov eslab qolinadi)
  const [kind, setKindState] = useState(() => localStorage.getItem('theone:drum') === 'wheel' ? 'wheel' : 'drum');
  const kindRef = useRef(kind);
  kindRef.current = kind;
  const setKind = (k) => { localStorage.setItem('theone:drum', k); setKindState(k); sound.tick(true); };
  const hueMap = useMemo(() => new Map(data.tickets.map((t) => [t.number, t.hue ?? 75])), []);
  const [segs, setSegs] = useState(() => buildSegs(activeNumbers, hueMap));
  const [wLand, setWLand] = useState(-1);
  const wheel = useRef(null);
  const pointer = useRef(null);
  const phi = useRef(0);
  const [err, setErr] = useState('');

  const drum = useRef(null);
  const theta = useRef(0);
  const idle = useRef(true);
  const layer = useRef(null);
  const cardRef = useRef(null);
  const small = innerWidth <= 640;
  const WD = Math.round(Math.min(560, innerHeight * 0.62, innerWidth * 0.9)); // g'ildirak diametri
  const H = small ? 96 : 124; // yuz balandligi

  const F = faces.length;
  const step = 360 / F;
  const R = H / 2 / Math.tan(Math.PI / F) + 2;
  const rRef = useRef(R);
  rRef.current = R;
  const apply = () => { if (drum.current) drum.current.style.transform = `translateZ(${-rRef.current}px) rotateX(${-theta.current}deg)`; };
  useLayoutEffect(apply, [faces, kind]);
  const applyWheel = () => { if (wheel.current) wheel.current.style.transform = `rotate(${phi.current}deg)`; };
  useLayoutEffect(applyWheel, [segs, kind]);

  /** Ikkala barabanni ham ishtirokchi raqamlar bilan yangidan aralash to'ldirish */
  const refill = (list) => {
    const nums = list.map((t) => t.number);
    if (!nums.length) return;
    setFaces(buildFaces(nums, nums[0], null).faces);
    setSegs(buildSegs(nums, hueMap));
    setWLand(-1);
    setLandIdx(-1);
  };

  // ── Sahna ochilishi / yopilishi ──
  useEffect(() => {
    document.body.classList.add('stage');
    document.documentElement.style.overflow = 'hidden';
    if (openDraw) resume();
    // sekin "kutish" aylanishi
    let raf;
    let last = performance.now();
    const loop = (t) => {
      const dt = (t - last) / 1000;
      last = t;
      if (idle.current && !reducedMotion()) {
        if (kindRef.current === 'wheel') { phi.current += dt * 7; applyWheel(); } else { theta.current += dt * 9; apply(); }
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => {
      cancelAnimationFrame(raf);
      document.body.classList.remove('stage');
      document.documentElement.style.overflow = '';
      cosmos.stop();
      cosmos.layout = null;
    };
  }, []);

  const resume = async () => {
    setErr('');
    try {
      const r = await api.post('/api/lottery/draws', {});
      setDraw(r.draw);
      setEligible(r.eligible);
      refill(r.eligible);
      setPhase(r.draw.winners.length >= r.draw.spins || !r.eligible.length ? 'done' : 'ready');
    } catch (e) {
      setErr(e.message);
      setPhase('intro');
    }
  };

  const begin = async () => {
    setPhase('loading');
    setErr('');
    try {
      const r = await api.post('/api/lottery/draws', { spins });
      setDraw(r.draw);
      setEligible(r.eligible);
      refill(r.eligible);
      setPhase('ready');
      sound.whoosh();
    } catch (e) {
      setErr(e.message);
      setPhase('intro');
    }
  };

  // ── Aylantirish animatsiyalari ──
  /** Silindr: yangi aralash yuzlar (oldingi ko'rinib turgan raqam 0-o'rinda, θ = 0 — sakrash sezilmaydi) */
  const spinDrum = async (res, quick) => {
    const oldStep = 360 / faces.length;
    const frontIdx = ((Math.round(theta.current / oldStep) % faces.length) + faces.length) % faces.length;
    const { faces: next, targetIdx } = buildFaces(res.pool, res.winner.number, faces[frontIdx]);
    theta.current = 0;
    setLandIdx(-1);
    setFaces(next);
    await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
    const st = 360 / next.length;
    const zR = H / 2 / Math.tan(Math.PI / next.length) + 2;
    const to = (quick ? 1 : 5 + rnd(3)) * 360 + targetIdx * st;
    await animate(quick ? 900 : 6800 + rnd(1600), (e) => {
      theta.current = to * e;
      if (drum.current) drum.current.style.transform = `translateZ(${-zR}px) rotateX(${-theta.current}deg)`;
      return Math.round(theta.current / st);
    });
    setLandIdx(targetIdx);
  };

  /** G'ildirak: g'olib raqami segmentlarda bo'lmasa (40+ bilet) — qayta aralashtiriladi */
  const spinWheel = async (res, quick) => {
    let list = segs;
    let at = list.map((x, i) => (x.n === res.winner.number ? i : -1)).filter((i) => i >= 0);
    if (!at.length) {
      list = buildSegs(res.pool, hueMap, res.winner.number);
      setSegs(list);
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      at = list.map((x, i) => (x.n === res.winner.number ? i : -1)).filter((i) => i >= 0);
    }
    setWLand(-1);
    const st = 360 / list.length;
    const idx = at[rnd(at.length)];
    const jitter = ((rnd(1000) / 1000) - 0.5) * st * 0.6; // segment ichida tabiiy to'xtash joyi
    const want = -(idx + 0.5) * st + jitter;
    const from = phi.current;
    const delta = ((((want - from) % 360) + 360) % 360) + (quick ? 360 : (5 + rnd(3)) * 360);
    await animate(quick ? 900 : 7000 + rnd(1500), (e) => {
      phi.current = from + delta * e;
      applyWheel();
      return Math.floor(phi.current / st);
    }, true);
    setWLand(idx);
  };

  /** Umumiy sekinlashuvchi animatsiya; frame() segment/yuz indeksini qaytaradi — o'zgarsa "chiq" ovozi */
  const animate = (T, frame, flap = false) => new Promise((done) => {
    const t0 = performance.now();
    let lastIdx = null;
    let lastTick = 0;
    const loop = (t) => {
      const p = Math.min(1, (t - t0) / T);
      const idx = frame(1 - Math.pow(1 - p, 4.4)); // oxirida juda sekin — hayajon uchun
      if (lastIdx !== null && idx !== lastIdx && t - lastTick > 32) {
        sound.tick(idx % 2 === 0);
        lastTick = t;
        if (flap && pointer.current) pointer.current.animate([{ rotate: '0deg' }, { rotate: '-16deg' }, { rotate: '0deg' }], { duration: 110 });
      }
      lastIdx = idx;
      if (p < 1) requestAnimationFrame(loop);
      else done();
    };
    requestAnimationFrame(loop);
  });

  // ── Aylantirish ──
  const spin = async () => {
    if (phase !== 'ready' || !draw) return;
    setPhase('spinning');
    setErr('');
    let res;
    try {
      res = await api.post(`/api/lottery/draws/${draw.id}/spin`);
    } catch (e) {
      setErr(e.message);
      setPhase('ready');
      return;
    }
    if (!res.winner) { setDraw(res.draw); setPhase('done'); return; }

    const quick = reducedMotion();
    idle.current = false;
    sound.whoosh();
    if (kindRef.current === 'wheel') await spinWheel(res, quick);
    else await spinDrum(res, quick);
    setPhase('landed');
    haptic([20, 40, 20]);
    sound.tick(true);
    await new Promise((r) => setTimeout(r, quick ? 200 : 1100));

    setWinner(res.winner);
    setEligible(res.eligible);
    setDraw(res.draw);
    setPhase('reveal');
    sound.bang();
    setTimeout(() => sound.success(), 450);
    confetti(layer.current);
    // raqam zarrachalardan
    try {
      cosmos.layout = 'stage';
      cosmos.start();
      const sh = textShape(String(res.winner.number), cosmos.N - cosmos.dustN, { colA: COL.volt, colB: COL.violet });
      if (sh) cosmos.applyShape(sh);
    } catch { /* zarrachalarsiz ham ishlaydi */ }
    setTimeout(() => sparks(cardRef.current, 'var(--color-volt)'), 500);
    setTimeout(() => sparks(cardRef.current, 'var(--color-violet)'), 900);
  };

  const next = () => {
    try { cosmos.implode(); } catch { /* */ }
    setTimeout(() => cosmos.stop(), 700);
    setWinner(null);
    idle.current = true;
    refill(eligible); // keyingi aylantirish uchun raqamlar yana aralashadi
    setPhase(draw?.status === 'done' ? 'done' : 'ready');
  };

  const finishEarly = async () => {
    try {
      const d = await api.post(`/api/lottery/draws/${draw.id}/finish`);
      setDraw(d);
      setPhase('done');
    } catch (e) { setErr(e.message); }
  };

  const tryClose = () => {
    if (phase === 'spinning' || phase === 'landed') return;
    if (draw?.status === 'open' && draw.winners.length) toast('Game saved', { type: 'info', sub: 'Tap "Resume" later to finish the remaining spins' });
    close();
  };

  // klaviatura: Probel/Enter — asosiy amal, Esc — yopish
  const keyRef = useRef(null);
  keyRef.current = (e) => {
    if (e.key === 'Escape') { e.preventDefault(); tryClose(); return; }
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat && !(e.target instanceof HTMLInputElement)) {
      e.preventDefault();
      if (phase === 'ready') spin();
      else if (phase === 'reveal') next();
      else if (phase === 'intro') begin();
    }
  };
  useEffect(() => {
    const h = (e) => keyRef.current(e);
    addEventListener('keydown', h, true);
    return () => removeEventListener('keydown', h, true);
  }, []);

  const done = draw?.winners.length || 0;
  const startBtn = (size) => (
    <button
      className={cn(
        'relative rounded-full grid place-items-center font-display font-bold tracking-[0.08em] cursor-pointer',
        'bg-volt text-volt-ink shadow-[0_0_0_10px_rgb(212_255_63/0.1),0_18px_50px_-12px_rgb(212_255_63/0.8)]',
        'transition-[transform,opacity,box-shadow] duration-300 ease-spring hover:scale-105 active:scale-95 disabled:opacity-60 disabled:pointer-events-none',
        phase === 'ready' && "after:content-[''] after:absolute after:-inset-2 after:rounded-full after:border-2 after:border-volt/60 after:animate-[core-ping_1.6s_ease-out_infinite]",
      )}
      style={{ width: size, height: size, fontSize: Math.max(14, size * 0.17) }}
      onClick={spin}
      disabled={phase !== 'ready'}
    >
      {phase === 'spinning' || phase === 'landed' ? <Icon name="refresh" size={Math.round(size * 0.3)} className="animate-spin" /> : 'START'}
    </button>
  );
  const total = draw?.spins || spins;
  const showDrum = phase !== 'reveal' && phase !== 'done' && phase !== 'intro';

  return (
    <div
      className={cn(
        'fixed inset-0 z-88 overflow-hidden text-fg animate-[fade-in_0.5s_var(--ease-smooth)_both] opacity-0',
        'bg-[radial-gradient(1000px_700px_at_50%_40%,#0f1320,#040507_75%)]',
      )}
      role="dialog"
      aria-modal="true"
      aria-label="Drum"
    >
      {/* fon yorug'liklari */}
      <div className="absolute inset-0 pointer-events-none bg-[radial-gradient(600px_400px_at_20%_10%,rgb(149_131_255/0.14),transparent_70%),radial-gradient(700px_500px_at_85%_95%,rgb(212_255_63/0.09),transparent_70%)]" />
      <div ref={layer} className="absolute inset-0 pointer-events-none z-3" />
      {phase === 'reveal' ? <div className="absolute inset-0 z-2 pointer-events-none opacity-0 bg-[radial-gradient(circle_at_50%_45%,#fff,rgb(230_255_160/0.7)_18%,rgb(212_255_63/0.18)_45%,transparent_70%)] animate-flash" /> : null}

      {/* yuqori panel */}
      <header className="absolute inset-x-0 top-0 z-6 flex items-center justify-between gap-4 px-[clamp(16px,4vw,40px)] pt-[max(18px,env(safe-area-inset-top))]">
        <div className="grid gap-1">
          <p className={eyebrow}><Icon name="ticket" size={14} /> {app.settings.center_name || 'The-One'} Lottery</p>
          {draw ? <b className="font-display text-[15px] font-semibold tnum">Spin {Math.min(done + (phase === 'ready' || phase === 'spinning' || phase === 'landed' ? 1 : 0), total)} / {total}</b> : null}
        </div>
        <div className="flex items-center gap-2.5">
          {phase === 'intro' || phase === 'ready' || phase === 'loading' ? (
            <Segment size="sm" value={kind} onChange={setKind} options={[['drum', 'Cylinder'], ['wheel', 'Wheel']]} aria-label="Drum style" />
          ) : null}
          <button className={iconBtn('size-11 border border-white/12 bg-white/5')} onClick={tryClose} aria-label="Close" disabled={phase === 'spinning' || phase === 'landed'}>
            <Icon name="x" size={22} />
          </button>
        </div>
      </header>

      {/* ── Kirish ── */}
      {phase === 'intro' || phase === 'loading' && !draw ? (
        <section className="absolute inset-0 z-4 grid place-content-center justify-items-center gap-6 px-5 text-center">
          <div className="grid gap-3 justify-items-center">
            <Icon name="trophy" size={44} className="text-volt drop-shadow-[0_0_24px_rgb(212_255_63/0.6)]" />
            <h1 className="m-0 font-display text-[clamp(40px,7vw,84px)] font-semibold leading-none tracking-[-0.04em]">Monthly drum</h1>
            <p className="m-0 max-w-[520px] text-fg-2 text-[16px]">
              <b className="text-fg">{activeNumbers.length}</b> {activeNumbers.length === 1 ? 'ticket' : 'tickets'} · <b className="text-fg">{players}</b> {players === 1 ? 'participant' : 'participants'}.
              One winner per spin; a winner's other tickets sit out the rest of this game.
            </p>
          </div>
          <div className="flex items-center gap-4">
            <span className="text-fg-2 text-[14px]">How many spins?</span>
            <div className="flex items-center gap-2">
              <button className={iconBtn('border border-line-2 text-[20px] font-medium')} onClick={() => setSpins((s) => Math.max(1, s - 1))} aria-label="Decrease">−</button>
              <b className="min-w-12 font-display text-[34px] font-semibold tnum text-volt">{spins}</b>
              <button className={iconBtn('border border-line-2 text-[20px] font-medium')} onClick={() => setSpins((s) => Math.min(Math.max(1, players), 50, s + 1))} aria-label="Increase">+</button>
            </div>
          </div>
          {err ? <p className="m-0 text-absent font-medium">{err}</p> : null}
          <button className={btn({ variant: 'primary', size: 'lg' }, 'h-16 px-10 text-[18px]')} onClick={begin} disabled={phase === 'loading' || !players}>
            <Icon name="play" size={20} /> Start
          </button>
          <p className="m-0 text-fg-3 text-[12.5px] flex items-center gap-2"><kbd>Space</kbd> — start / spin</p>
        </section>
      ) : null}

      {/* ── Baraban ── */}
      <section
        className={cn(
          'absolute inset-0 z-1 grid place-content-center justify-items-center gap-8 pt-16 px-4 transition-[opacity,scale] duration-700 ease-smooth',
          showDrum ? 'opacity-100 scale-100' : 'opacity-0 scale-90 pointer-events-none',
        )}
        aria-hidden={!showDrum}
      >
        {kind === 'wheel' ? (
          <Wheel segs={segs} landIdx={wLand} size={WD} wheelRef={wheel} pointerRef={pointer} spinning={phase === 'spinning'}>
            {startBtn(Math.round(Math.max(76, WD * 0.25)))}
          </Wheel>
        ) : (
          <>
            <div className="relative w-[min(460px,84vw)]" style={{ height: H * 3 }}>
              {/* markaziy ramka */}
              <div
                className={cn(
                  'absolute -inset-x-3 top-1/2 -translate-y-1/2 z-2 rounded-[26px] pointer-events-none border-2 transition-[border-color,box-shadow] duration-500',
                  phase === 'landed' ? 'border-volt shadow-[0_0_0_6px_rgb(212_255_63/0.18),0_0_60px_rgb(212_255_63/0.55)]' : 'border-volt/45 shadow-[0_0_40px_-10px_rgb(212_255_63/0.5)]',
                )}
                style={{ height: H + 8 }}
              >
                <i className="absolute -left-3 top-1/2 -translate-y-1/2 size-0 border-y-[10px] border-y-transparent border-l-[12px] border-l-volt drop-shadow-[0_0_8px_var(--color-volt)]" />
                <i className="absolute -right-3 top-1/2 -translate-y-1/2 size-0 border-y-[10px] border-y-transparent border-r-[12px] border-r-volt drop-shadow-[0_0_8px_var(--color-volt)]" />
              </div>
              <div className="absolute inset-0 [perspective:900px] [mask-image:linear-gradient(to_bottom,transparent,#000_26%,#000_74%,transparent)]">
                <div ref={drum} className="absolute inset-x-0 top-1/2 [transform-style:preserve-3d]" style={{ height: H, marginTop: -H / 2 }}>
                  {faces.map((n, i) => (
                    <div
                      key={i}
                      className="absolute inset-0 [backface-visibility:hidden] px-1"
                      style={{ transform: `rotateX(${i * step}deg) translateZ(${R}px)` }}
                    >
                      <div
                        className={cn(
                          'h-full grid place-items-center rounded-[20px] border font-display font-bold leading-none tnum tracking-[-0.03em]',
                          'bg-[linear-gradient(180deg,#1b2030,#0d1017)] border-white/10 text-white',
                          i === landIdx && 'text-volt-ink bg-[linear-gradient(180deg,#e6ff8a,#c4f02a)] border-transparent',
                        )}
                        style={{ fontSize: H * 0.62 }}
                      >
                        {n}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </>
        )}

        <div className={cn('grid justify-items-center gap-3', kind === 'drum' ? 'min-h-[120px]' : 'min-h-10')}>
          {err ? <p className="m-0 text-absent font-medium">{err}</p> : null}
          {kind === 'drum' ? startBtn(104) : null}
          {phase === 'ready' && done > 0 ? (
            <button className={btn({ variant: 'ghost', size: 'sm' })} onClick={finishEarly}>End game here</button>
          ) : null}
        </div>
      </section>

      {/* ── G'olib ── */}
      {phase === 'reveal' && winner ? (
        <section className="absolute inset-x-0 bottom-[max(6vh,24px)] z-4 grid justify-items-center gap-4 px-5 text-center" style={{ '--hue': winner.hue ?? 75 }}>
          <p className={cn(eyebrow, 'text-volt text-[12px] tracking-[0.32em]')}><Icon name="trophy" size={15} /> Winner · Spin {winner.spin_no}</p>
          <h2 ref={cardRef} className="m-0 font-display text-[clamp(38px,7.2vw,96px)] font-semibold leading-[1.02] tracking-[-0.04em] drop-shadow-[0_0_40px_rgb(212_255_63/0.35)]">
            <Letters text={winner.full_name} delay={350} step={34} />
          </h2>
          <div className="flex items-center gap-2.5 flex-wrap justify-center animate-[rise_0.7s_var(--ease-smooth)_1.2s_both]">
            {winner.group_name ? <span className={chip('hue', 'h-8 px-3.5 text-[14px]')}>{winner.group_name}</span> : null}
            <span className={chip('default', 'h-8 px-3.5 text-[14px] font-display')}><Icon name="ticket" size={14} /> №{winner.number}</span>
          </div>
          <button className={btn({ variant: 'primary', size: 'lg' }, 'mt-2 animate-[rise_0.7s_var(--ease-smooth)_1.8s_both]')} onClick={next}>
            {draw?.status === 'done' ? <><Icon name="trophy" size={18} /> Results</> : <><Icon name="play" size={18} /> Next spin</>}
          </button>
        </section>
      ) : null}

      {/* ── Yakun ── */}
      {phase === 'done' ? (
        <section className="absolute inset-0 z-4 grid place-content-center justify-items-center gap-6 px-5 py-24 overflow-y-auto">
          <div className="grid justify-items-center gap-2 text-center">
            <Icon name="gift" size={40} className="text-volt" />
            <h1 className="m-0 font-display text-[clamp(32px,5vw,60px)] font-semibold leading-none tracking-[-0.04em]">Winners</h1>
            <p className="m-0 text-fg-2">Here's the list for picking prizes. Add prize names and mark them "Given" on the Lottery page.</p>
          </div>
          <ol className="m-0 p-0 list-none grid gap-2.5 w-[min(560px,92vw)]">
            {(draw?.winners || []).map((w, i) => (
              <li
                key={w.id}
                className="grid grid-cols-[36px_64px_minmax(0,1fr)] gap-3.5 items-center p-3 rounded-panel border border-white/10 bg-white/[0.04] animate-[rise_0.6s_var(--ease-smooth)_both]"
                style={{ '--hue': w.hue ?? 75, animationDelay: `${i * 120}ms` }}
              >
                <span className="font-display text-[15px] font-semibold text-fg-3 text-center">{w.spin_no}</span>
                <span className="grid place-items-center h-12 rounded-[14px] font-display text-[22px] font-bold text-white bg-[linear-gradient(140deg,hsl(var(--hue)_80%_52%/0.6),hsl(var(--hue)_70%_30%/0.4))] border border-[hsl(var(--hue)_90%_62%/0.45)]">{w.number}</span>
                <div className="grid min-w-0 text-left">
                  <b className="font-display text-[18px] font-semibold truncate">{w.full_name}</b>
                  <small className="text-fg-3 text-[13px] truncate">{w.group_name || '—'}</small>
                </div>
              </li>
            ))}
          </ol>
          {!draw?.winners.length ? <p className="m-0 text-fg-2">No winners this time.</p> : null}
          <button className={btn({ variant: 'primary', size: 'lg' })} onClick={close}><Icon name="check" size={18} sw={2.2} /> Done</button>
        </section>
      ) : null}
    </div>
  );
}
