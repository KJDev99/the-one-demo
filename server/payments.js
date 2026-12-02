// To'lovlar hisob-kitobi (sof funksiyalar). MUHIM: supabase/functions/_shared/payments.ts bilan BIR XIL.
//  due    — shu oy to'lashi kerak bo'lgan summa: bepul → 0, chegirma → kelishilgan summa, aks holda guruh narxi
//  status — paid | partial | unpaid | free | no_price (guruh narxi hali kiritilmagan)

export const MONTH_RE = /^\d{4}-(0[1-9]|1[0-2])$/;
export const MAX_SUM = 1_000_000_000;

export function dueFor(price, kind, amount) {
  if (kind === 'free') return 0;
  if (kind === 'discount') return Math.max(0, Math.round(Number(amount) || 0));
  return Math.max(0, Math.round(Number(price) || 0));
}

export function statusOf(kind, due, paid) {
  if (kind === 'free' || (kind === 'discount' && due <= 0)) return 'free';
  if (due <= 0) return paid > 0 ? 'paid' : 'no_price';
  if (paid >= due) return 'paid';
  return paid > 0 ? 'partial' : 'unpaid';
}

/** "1 250 000" kabi butun son (so'm) — kiritilgan qiymatni tekshirish */
export function parseSum(v) {
  if (v === null || v === undefined || v === '') return 0;
  const n = Math.round(Number(String(v).replace(/[\s,]/g, '')));
  return Number.isFinite(n) && n >= 0 && n <= MAX_SUM ? n : NaN;
}

/**
 * groups:   [{ id, name, hue, price }]
 * students: [{ id, full_name, archived, group_id, fee_kind, fee_amount, fee_note, paid, paid_at }]
 */
export function buildMonth(month, groups, students) {
  const totals = { expected: 0, collected: 0, remaining: 0, students: 0, paid: 0, partial: 0, unpaid: 0, free: 0, discount: 0, no_price: 0 };
  const byGroup = new Map(groups.map((g) => [Number(g.id), { id: Number(g.id), name: g.name, hue: g.hue, price: Number(g.price) || 0, students: [] }]));
  for (const s of students) {
    const g = byGroup.get(Number(s.group_id));
    if (!g) continue;
    const kind = s.fee_kind || 'full';
    const due = dueFor(g.price, kind, s.fee_amount);
    const paid = Math.max(0, Number(s.paid) || 0);
    const status = statusOf(kind, due, paid);
    g.students.push({
      id: Number(s.id),
      full_name: s.full_name,
      archived: !!s.archived,
      fee_kind: kind,
      fee_amount: s.fee_amount == null ? null : Number(s.fee_amount),
      fee_note: s.fee_note || null,
      due,
      paid,
      paid_at: s.paid_at || null,
      status,
    });
    totals.students++;
    totals.expected += due;
    totals.collected += paid;
    totals.remaining += Math.max(0, due - paid);
    totals[status]++;
    if (kind === 'discount') totals.discount++;
  }
  return { month, totals, groups: [...byGroup.values()] };
}

/** Joriy oy (Toshkent vaqti bo'yicha, todayISO dan) */
export const monthOf = (isoDate) => String(isoDate).slice(0, 7);
