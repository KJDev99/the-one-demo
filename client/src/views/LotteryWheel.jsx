// Dumaloq baraban (g'ildirak): segmentlar — ishtirokchi biletlar (guruh rangida), tepada ko'rsatkich.
// Faqat chizadi; aylantirish animatsiyasini LotteryStage boshqaradi (wheelRef orqali).
import { shuffle } from '../lib/format.js';

const MIN_SEGS = 12;
const MAX_SEGS = 40;
const R = 96; // segment radiusi (viewBox birligida)
const BULBS = 28;

/** Kriptografik tasodifiy butun son [0, n) */
function rnd(n) {
  const r = new Uint32Array(1);
  crypto.getRandomValues(r);
  return r[0] % n;
}

/**
 * G'ildirak segmentlari: raqamlar aralash tartibda, guruh rangi bilan.
 * force — albatta bo'lishi kerak bo'lgan raqam (g'olib), tasodifiy joyga qo'yiladi.
 */
export function buildSegs(pool, hueMap, force = null) {
  const want = Math.max(MIN_SEGS, Math.min(MAX_SEGS, pool.length));
  let list = shuffle(pool.filter((n) => n !== force)).slice(0, force == null ? want : want - 1);
  while (list.length && list.length < (force == null ? want : want - 1)) list = list.concat(shuffle(pool.filter((n) => n !== force)));
  list = list.slice(0, force == null ? want : want - 1);
  if (force != null) list.splice(rnd(list.length + 1), 0, force);
  return list.map((n) => ({ n, hue: hueMap.get(n) ?? 75 }));
}

const pt = (deg, r) => {
  const a = (deg * Math.PI) / 180;
  return [Math.sin(a) * r, -Math.cos(a) * r];
};

export function Wheel({ segs, landIdx, size, wheelRef, pointerRef, spinning, children }) {
  const N = segs.length || 1;
  const step = 360 / N;
  const fs = Math.max(6.5, Math.min(15, ((2 * Math.PI * R) / N) * 0.42));

  return (
    <div className="relative" style={{ width: size, height: size }}>
      {/* orqa yorug'lik */}
      <div className="absolute -inset-[8%] rounded-full bg-[radial-gradient(circle,rgb(212_255_63/0.16),transparent_62%)] pointer-events-none" />

      {/* tashqi halqa va chiroqlar (aylanmaydi) */}
      <svg className="absolute inset-0 size-full" viewBox="-110 -110 220 220" aria-hidden="true">
        <defs>
          <linearGradient id="lw-rim" x1="0" y1="-1" x2="0" y2="1">
            <stop offset="0" stopColor="#2a3142" />
            <stop offset="1" stopColor="#0b0d13" />
          </linearGradient>
        </defs>
        <circle r="106" fill="url(#lw-rim)" stroke="rgb(255 255 255 / 0.14)" strokeWidth="0.8" />
        {Array.from({ length: BULBS }, (_, i) => {
          const [x, y] = pt((i * 360) / BULBS, 101.5);
          return (
            <circle
              key={i}
              cx={x}
              cy={y}
              r="1.9"
              className={spinning ? 'animate-[blink_0.35s_steps(2)_infinite]' : 'animate-[blink_1.6s_ease-in-out_infinite]'}
              style={{ animationDelay: `${(i % 2) * (spinning ? 175 : 800)}ms` }}
              fill={i % 2 ? '#d4ff3f' : '#ffffff'}
              filter="drop-shadow(0 0 2px #d4ff3f)"
            />
          );
        })}
      </svg>

      {/* aylanuvchi qism */}
      <div ref={wheelRef} className="absolute inset-0 will-change-transform">
        <svg className="size-full" viewBox="-110 -110 220 220" role="img" aria-label="Lottery wheel">
          <defs>
            <radialGradient id="lw-shade" cx="0" cy="0" r="1">
              <stop offset="0.55" stopColor="#000" stopOpacity="0" />
              <stop offset="1" stopColor="#000" stopOpacity="0.35" />
            </radialGradient>
          </defs>
          {segs.map((s, i) => {
            const a0 = i * step;
            const a1 = (i + 1) * step;
            const [x0, y0] = pt(a0, R);
            const [x1, y1] = pt(a1, R);
            const won = i === landIdx;
            const fill = won ? '#d4ff3f' : `hsl(${s.hue} ${i % 2 ? 58 : 72}% ${i % 2 ? 27 : 38}%)`;
            return (
              <g key={i}>
                <path d={`M0 0 L${x0} ${y0} A${R} ${R} 0 ${step > 180 ? 1 : 0} 1 ${x1} ${y1} Z`} fill={fill} stroke="#05060a" strokeWidth="0.7" />
                <text
                  transform={`rotate(${a0 + step / 2}) translate(0 ${-R * 0.77})`}
                  textAnchor="middle"
                  dominantBaseline="central"
                  fontFamily="Unbounded, 'Segoe UI', sans-serif"
                  fontWeight="700"
                  fontSize={fs}
                  fill={won ? '#0b0f00' : '#ffffff'}
                  style={{ paintOrder: 'stroke', stroke: won ? 'none' : 'rgb(0 0 0 / 0.35)', strokeWidth: 0.6 }}
                >
                  {s.n}
                </text>
              </g>
            );
          })}
          <circle r={R} fill="url(#lw-shade)" pointerEvents="none" />
          <circle r="27" fill="#0b0d13" stroke="rgb(255 255 255 / 0.12)" strokeWidth="1" />
        </svg>
      </div>

      {/* ko'rsatkich (tepada) */}
      <div ref={pointerRef} className="absolute left-1/2 top-0 z-2 -translate-x-1/2 -translate-y-[38%] origin-[50%_25%]" style={{ width: size * 0.09 }}>
        <svg viewBox="0 0 40 52" className="w-full drop-shadow-[0_0_10px_rgb(212_255_63/0.8)]" aria-hidden="true">
          <path d="M20 50 L4 14 A17 17 0 1 1 36 14 Z" fill="#d4ff3f" stroke="#0b0f00" strokeWidth="2" />
          <circle cx="20" cy="17" r="6" fill="#0b0f00" />
        </svg>
      </div>

      {/* markaz: START tugmasi */}
      <div className="absolute inset-0 grid place-items-center pointer-events-none [&>*]:pointer-events-auto">{children}</div>
    </div>
  );
}
