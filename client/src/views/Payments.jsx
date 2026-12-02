// To'lovlar (faqat direktor): oylik to'lov holati, chegirma va bepul o'quvchilar, guruh narxi.
// Bu ma'lumotlar FAQAT shu sahifada ko'rsatiladi — boshqa sahifalarda (ro'yxat, baho, davomat) yo'q.
import { useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../lib/api.js';
import { MONTHS_S, money, monthISO, monthLabel, plural, shiftMonth, thousands, utcDate } from '../lib/format.js';
import { Avatar, EmptyState, Icon, MoneyInput, Segment } from '../components/ui.jsx';
import { confirmDialog, openSheet, popMenu, SheetBody, SheetFoot, toast } from '../components/overlays.jsx';
import { btn, card, chip, cn, displaySm, eyebrow, field, fieldLabel, form, formErr, hint, iconBtn, inp, pageHead } from '../lib/cn.js';

const fetchMonth = (m) => api.get(`/api/payments?month=${m}`);

export async function load(params, app) {
  if (app?.user?.role !== 'admin') throw Object.assign(new Error('This page is only available to the director.'), { status: 403 });
  return fetchMonth(monthISO());
}

// ───────────── Ko'rinish konstantalari ─────────────
const FILTERS = [
  ['all', 'All'],
  ['unpaid', 'Unpaid'],
  ['paid', 'Paid'],
  ['discount', 'Discount'],
  ['free', 'Free'],
];
const matchFilter = (s, f) =>
  f === 'all' ? true
    : f === 'unpaid' ? s.status === 'unpaid' || s.status === 'partial'
      : f === 'paid' ? s.status === 'paid'
        : s.fee_kind === f;

const PILL = 'inline-flex items-center gap-[5px] h-[26px] px-2.5 rounded-full border font-sans text-[12px] font-semibold leading-none whitespace-nowrap';
const STATUS_CLS = {
  paid: 'text-present bg-present/12 border-present/30',
  partial: 'text-late bg-late/12 border-late/30',
  unpaid: 'text-absent bg-absent/12 border-absent/30',
  free: 'text-fg-3 bg-white/4 border-line',
  no_price: 'text-fg-3 bg-white/4 border-line',
};
// Maxsus narx belgilari — ko'zga tashlanib tursin
const FEE_CLS = {
  discount: 'text-[#cdc4ff] bg-violet/16 border-violet/45',
  free: 'text-cyan bg-cyan/12 border-cyan/40',
};

const shortDate = (s) => { if (!s) return ''; const d = utcDate(s); return Number.isNaN(+d) ? '' : `${d.getDate()} ${MONTHS_S[d.getMonth()]}`; };

/** Mahalliy (optimistik) holat: to'langan summaga qarab */
function withPaid(s, paid) {
  if (s.status === 'free' || s.status === 'no_price') return { ...s, paid };
  return { ...s, paid, status: paid <= 0 ? 'unpaid' : paid >= s.due ? 'paid' : 'partial' };
}

// ───────────── Sahifa ─────────────
export default function Payments({ data }) {
  const [d, setD] = useState(data);
  const [month, setMonth] = useState(data.month);
  const [loading, setLoading] = useState(false);
  const [filter, setFilter] = useState('all');
  const [q, setQ] = useState('');
  const [busy, setBusy] = useState(() => new Set());
  const busyRef = useRef(new Set());
  const seq = useRef(0);
  const shown = useRef(data.month); // hozir ekranda turgan oy

  const maxMonth = shiftMonth(monthISO(), 1);
  const curMonth = monthISO();

  const loadMonth = async (m, { quiet = false } = {}) => {
    const s = ++seq.current;
    if (!quiet) setLoading(true);
    try {
      const r = await fetchMonth(m);
      if (s !== seq.current) return;
      shown.current = r.month || m;
      setD(r);
      setMonth(r.month || m);
    } catch (e) {
      if (s !== seq.current) return;
      toast(e.message, { type: 'err' });
      setMonth(shown.current);
    } finally {
      if (s === seq.current) setLoading(false);
    }
  };

  const goMonth = (n) => {
    const m = shiftMonth(month, n);
    if (m > maxMonth) return;
    setMonth(m);
    loadMonth(m);
  };

  /** O'quvchi bo'yicha amal: ikki marta bosishdan himoya, keyin oyni qayta yuklash */
  const run = async (id, fn) => {
    if (busyRef.current.has(id)) return false;
    busyRef.current.add(id);
    setBusy(new Set(busyRef.current));
    try {
      await fn();
      return true;
    } catch (e) {
      toast(e.message, { type: 'err' });
      return false;
    } finally {
      await loadMonth(shown.current, { quiet: true });
      busyRef.current.delete(id);
      setBusy(new Set(busyRef.current));
    }
  };

  const patch = (id, fn) => setD((x) => ({ ...x, groups: x.groups.map((g) => ({ ...g, students: g.students.map((s) => (s.id === id ? fn(s) : s)) })) }));

  const setPaid = (s, amount, { undo = true } = {}) => {
    const before = s.paid || 0;
    const m = shown.current;
    return run(s.id, async () => {
      patch(s.id, (x) => withPaid(x, amount || 0));
      await api.put(`/api/payments/${s.id}`, { month: m, amount: amount || 0 });
      if (!undo) return;
      toast(amount ? (amount >= s.due ? 'Marked as paid' : 'Payment saved') : 'Marked as unpaid', {
        sub: `${s.full_name} · ${amount ? money(amount) : monthLabel(m)}`,
        action: { label: 'Undo', onClick: () => setPaid({ ...s, paid: amount }, before, { undo: false }) },
      });
    });
  };

  const markUnpaid = async (s) => {
    if (!(await confirmDialog({
      title: `Mark ${s.full_name} as unpaid?`,
      text: `The ${money(s.paid)} recorded for ${monthLabel(shown.current)} will be cleared.`,
      ok: 'Mark unpaid',
      danger: true,
    }))) return;
    setPaid(s, 0);
  };

  const changeAmount = (s) => openSheet({
    title: 'Paid amount',
    sub: `${s.full_name} · ${monthLabel(shown.current)}`,
    content: (sheet) => <AmountForm sheet={sheet} s={s} onSave={(v) => setPaid(s, v)} />,
  });

  const changeFee = (s, g) => openSheet({
    title: 'Pricing',
    sub: `${s.full_name} · ${g.name}`,
    content: (sheet) => (
      <FeeForm
        sheet={sheet}
        s={s}
        g={g}
        onSave={(body) => run(s.id, async () => {
          await api.put(`/api/fees/${s.id}`, body);
          toast('Pricing updated', { sub: `${s.full_name} · ${body.kind === 'free' ? 'Free' : body.kind === 'discount' ? 'Discount · ' + thousands(body.amount) : 'Full price'}` });
        })}
      />
    ),
  });

  const changePrice = (g) => openSheet({
    title: 'Monthly price',
    sub: g.name,
    content: (sheet) => (
      <PriceForm
        sheet={sheet}
        g={g}
        onSave={(price) => run('g' + g.id, async () => {
          await api.put(`/api/group-price/${g.id}`, { price });
          toast('Price saved', { sub: `${g.name} · ${money(price)} / month` });
        })}
      />
    ),
  });

  const rowMenu = (anchor, s, g) => {
    const special = s.status === 'free' || s.status === 'no_price';
    const items = [];
    if (!special) items.push({ icon: 'edit', label: 'Change paid amount', onClick: () => changeAmount(s) });
    if (s.paid > 0) items.push({ icon: 'undo', label: 'Mark unpaid', danger: true, onClick: () => markUnpaid(s) });
    if (items.length) items.push('-');
    items.push({ icon: 'sliders', label: 'Pricing: full / discount / free', onClick: () => changeFee(s, g) });
    popMenu(anchor, items);
  };

  // ───── Filtrlash ─────
  const query = q.trim().toLowerCase();
  const filtering = filter !== 'all' || !!query;
  const groups = useMemo(() => d.groups.map((g) => ({
    ...g,
    shown: g.students.filter((s) => matchFilter(s, filter) && (!query || s.full_name.toLowerCase().includes(query))),
  })), [d.groups, filter, query]);
  const visible = filtering ? groups.filter((g) => g.shown.length) : groups;
  const allStudents = d.groups.flatMap((g) => g.students);
  const counts = useMemo(() => Object.fromEntries(FILTERS.map(([k]) => [k, allStudents.filter((s) => matchFilter(s, k)).length])), [d.groups]);

  const t = d.totals || {};
  const countLine = [
    [t.paid, 'paid'],
    [t.partial, 'partly paid'],
    [t.unpaid, 'unpaid'],
    [t.discount, 'discount'],
    [t.free, 'free'],
    [t.no_price, 'no price'],
  ].filter(([n]) => n > 0).map(([n, l]) => `${n} ${l}`);

  return (
    <div>
      <section className={cn(pageHead, 'flex items-end justify-between gap-4 flex-wrap')}>
        <div>
          <p className={eyebrow}><Icon name="wallet" size={14} /> Finance</p>
          <h1 className={displaySm}>Payments</h1>
        </div>
        <div className="flex items-center gap-2 mobile:w-full">
          <div className="flex items-center gap-1 p-1 rounded-full border border-line bg-white/[0.035] mobile:flex-1 mobile:justify-between">
            <button className={iconBtn('size-9 rounded-full')} aria-label="Previous month" onClick={() => goMonth(-1)}><Icon name="chevL" size={19} /></button>
            <b className="min-w-[150px] text-center font-display text-[16px] font-semibold tracking-[-0.01em] tnum">{monthLabel(month)}</b>
            <button className={iconBtn('size-9 rounded-full')} aria-label="Next month" disabled={shiftMonth(month, 1) > maxMonth} onClick={() => goMonth(1)}><Icon name="chevR" size={19} /></button>
          </div>
          {month !== curMonth ? (
            <button className={btn({ variant: 'ghost', size: 'sm' })} onClick={() => { setMonth(curMonth); loadMonth(curMonth); }}>This month</button>
          ) : null}
        </div>
      </section>

      <div className={cn('transition-opacity duration-200', loading && 'opacity-45 pointer-events-none')} aria-busy={loading}>
        {/* Umumiy summa */}
        <section className="mt-6 grid grid-cols-3 gap-3 tablet:grid-cols-1 tablet:gap-2">
          <Total label="Collected" value={t.collected} cls="text-present" />
          <Total label="Expected" value={t.expected} cls="text-fg" />
          <Total label="Remaining" value={t.remaining} cls={t.remaining > 0 ? 'text-absent' : 'text-fg-3'} />
        </section>
        <p className="mt-3 mb-0 text-[13.5px] text-fg-2">
          <b className="text-fg font-semibold">{plural(t.students || 0, 'student')}</b>
          {countLine.length ? <> · {countLine.join(' · ')}</> : null}
        </p>

        {/* Filtrlar va qidiruv */}
        <section className="mt-7 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex gap-1.5 flex-wrap" role="group" aria-label="Filter">
            {FILTERS.map(([k, l]) => (
              <button
                key={k}
                type="button"
                aria-pressed={filter === k}
                className={chip('button', 'h-[34px] px-3.5 text-[13px] aria-pressed:bg-volt aria-pressed:text-volt-ink aria-pressed:border-transparent aria-pressed:hover:bg-volt')}
                onClick={() => setFilter(k)}
              >
                {l} <span className="opacity-60 tnum">{counts[k]}</span>
              </button>
            ))}
          </div>
          <div className="relative w-[280px] max-w-full mobile:w-full">
            <Icon name="search" size={17} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-fg-3 pointer-events-none" />
            <input className={inp('h-10 pl-10 rounded-full text-[14px]')} placeholder="Search by name…" value={q} onChange={(e) => setQ(e.target.value)} />
          </div>
        </section>

        {/* Guruhlar */}
        <div className="mt-5 grid gap-4">
          {!d.groups.length || !allStudents.length ? (
            <EmptyState title="No students yet" text="Once groups and students are added, their monthly payments will appear here." />
          ) : !visible.length ? (
            <EmptyState title="Nothing here" text={query ? `No student matches “${q.trim()}”.` : 'No students in this list for this month.'} />
          ) : visible.map((g) => (
            <GroupBlock
              key={g.id}
              g={g}
              students={g.shown}
              busy={busy}
              onPrice={() => changePrice(g)}
              onPaid={(s) => setPaid(s, s.due)}
              onMenu={rowMenu}
            />
          ))}
        </div>
      </div>
    </div>
  );
}

function Total({ label, value, cls }) {
  return (
    <div className={cn(card, 'grid gap-2 px-5 py-[18px] tablet:flex tablet:items-center tablet:justify-between tablet:py-3.5')}>
      <small className="text-[11px] font-semibold tracking-[0.12em] uppercase text-fg-3">{label}</small>
      <b className={cn('font-display text-[30px] font-semibold leading-none tracking-[-0.03em] tnum laptop:text-[25px] tablet:text-[21px]', cls)}>
        {thousands(value || 0)}<span className="ml-1.5 text-[0.5em] font-medium text-fg-3 tracking-normal">so'm</span>
      </b>
    </div>
  );
}

// ───────────── Guruh bo'limi ─────────────
function GroupBlock({ g, students, busy, onPrice, onPaid, onMenu }) {
  const price = Number(g.price) || 0;
  const payable = g.students.filter((s) => s.status !== 'free' && s.status !== 'no_price');
  const paidN = payable.filter((s) => s.status === 'paid').length;
  return (
    <section className={cn(card, 'p-2 mobile:p-1.5')} style={{ '--hue': g.hue ?? 75 }}>
      <header className="flex items-center justify-between gap-3 flex-wrap px-3 pt-2.5 pb-3 mobile:px-2.5">
        <div className="min-w-0 flex items-center gap-2.5">
          <span className="size-2.5 flex-none rounded-full bg-[hsl(var(--hue)_90%_62%)] shadow-[0_0_10px_hsl(var(--hue)_90%_55%/0.7)]" />
          <h2 className="m-0 font-display text-[18px] font-semibold leading-[1.15] tracking-[-0.02em] truncate">{g.name}</h2>
          {payable.length ? <small className="text-[12.5px] text-fg-3 whitespace-nowrap tnum">{paidN} of {payable.length} paid</small> : null}
        </div>
        {price > 0 ? (
          <div className="flex items-center gap-1 text-[13.5px] text-fg-2">
            <span>Price: <b className="text-fg font-semibold tnum">{money(price)}</b> / month</span>
            <button className={iconBtn('size-8 rounded-[10px]')} aria-label="Edit price" disabled={busy.has('g' + g.id)} onClick={onPrice}><Icon name="edit" size={16} /></button>
          </div>
        ) : (
          <button className={btn({ size: 'sm' }, 'border-late/40 bg-late/12 text-late hover:bg-late/20 hover:border-late/60')} disabled={busy.has('g' + g.id)} onClick={onPrice}>
            <Icon name="alert" size={15} /> Set the monthly price
          </button>
        )}
      </header>
      {students.length ? (
        <div className="grid gap-1">
          {students.map((s) => <Row key={s.id} s={s} busy={busy.has(s.id)} onPaid={() => onPaid(s)} onMenu={(el) => onMenu(el, s, g)} />)}
        </div>
      ) : (
        <p className="m-0 px-3 pb-3 text-[13.5px] text-fg-3">No students in this group.</p>
      )}
    </section>
  );
}

// ───────────── O'quvchi qatori ─────────────
function Row({ s, busy, onPaid, onMenu }) {
  const owes = s.status === 'unpaid' || s.status === 'partial';
  const st = {
    paid: <><Icon name="check" size={14} sw={2.6} /> Paid</>,
    partial: <>Partly paid · <span className="tnum">{thousands(s.paid)} of {thousands(s.due)}</span></>,
    unpaid: <>Unpaid</>,
    free: <>Free</>,
    no_price: <>No price</>,
  }[s.status] || s.status;
  const sub = s.status === 'free' ? 'No charge'
    : s.status === 'no_price' ? 'Group price not set'
      : `Due ${money(s.due)}${s.paid_at && s.paid > 0 ? ' · paid ' + shortDate(s.paid_at) : ''}`;

  return (
    <div
      className={cn(
        'grid grid-cols-[40px_minmax(0,1fr)_auto] gap-x-3 gap-y-2.5 items-center px-2.5 py-2 rounded-[16px] transition-[background-color,opacity] duration-200 hover:bg-white/[0.03]',
        'mobile:grid-cols-[36px_minmax(0,1fr)] mobile:px-2',
        s.archived && 'opacity-55',
        busy && 'opacity-60',
      )}
    >
      <Avatar name={s.full_name} size={40} className="mobile:size-9" />
      <div className="min-w-0 grid gap-1">
        <div className="flex items-center gap-2 flex-wrap min-w-0">
          <b className="font-semibold truncate max-w-full">{s.full_name}</b>
          {s.fee_kind === 'discount' ? (
            <span className={cn(PILL, FEE_CLS.discount)} title={s.fee_note || 'Discount'}><Icon name="sparkle" size={13} /> Discount · <span className="tnum">{thousands(s.fee_amount ?? s.due)}</span></span>
          ) : s.fee_kind === 'free' ? (
            <span className={cn(PILL, FEE_CLS.free)} title={s.fee_note || 'Free'}><Icon name="gift" size={13} /> Free</span>
          ) : null}
          {s.archived ? <span className={chip('default', 'h-[22px] text-[11px]')}>archived</span> : null}
        </div>
        <small className="text-[12.5px] text-fg-3 tnum">
          {sub}{s.fee_note ? <span className="text-fg-2"> · {s.fee_note}</span> : null}
        </small>
      </div>
      <div className="flex items-center gap-2 justify-end mobile:col-span-full mobile:pl-12 mobile:justify-between">
        <span className={cn(PILL, STATUS_CLS[s.status] || STATUS_CLS.no_price)}>{st}</span>
        <div className="flex items-center gap-1.5">
          {owes ? (
            <button className={btn({ variant: 'primary', size: 'sm' })} disabled={busy} onClick={onPaid}>
              <Icon name="check" size={15} sw={2.4} /> Mark paid
            </button>
          ) : null}
          <button className={iconBtn('size-[34px] rounded-[11px] border border-line')} aria-label="More" disabled={busy} onClick={(e) => onMenu(e.currentTarget)}>
            <Icon name="more" size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}

// ───────────── Sheet formalari ─────────────
function useAutoFocus() {
  const ref = useRef(null);
  useEffect(() => { const t = setTimeout(() => ref.current?.focus(), 350); return () => clearTimeout(t); }, []);
  return ref;
}

function AmountForm({ sheet, s, onSave }) {
  const [v, setV] = useState(s.paid > 0 ? s.paid : s.due);
  const [busy, setBusy] = useState(false);
  const ref = useAutoFocus();
  const save = async (e) => {
    e?.preventDefault();
    if (busy) return;
    setBusy(true);
    if (await onSave(v === '' ? 0 : v)) sheet.close();
    else setBusy(false);
  };
  return (
    <>
      <SheetBody>
        <form className={form} onSubmit={save}>
          <label className={field}><span className={fieldLabel}>Paid this month</span><MoneyInput inputRef={ref} value={v} onChange={setV} /></label>
          <div className="flex gap-1.5 flex-wrap">
            <button type="button" className={chip('button')} onClick={() => setV(s.due)}>Full · {thousands(s.due)}</button>
            <button type="button" className={chip('button')} onClick={() => setV(0)}>Nothing paid</button>
          </div>
          <p className={hint}><Icon name="wallet" size={13} /> Due this month: <b className="text-fg-2">{money(s.due)}</b></p>
          {v !== '' && v > s.due ? <p className={cn(hint, 'text-late')}><Icon name="alert" size={13} /> More than the amount due</p> : null}
          <button type="submit" hidden />
        </form>
      </SheetBody>
      <SheetFoot>
        <span className="flex-1" />
        <button className={btn({ variant: 'primary' })} disabled={busy} onClick={save}><Icon name="check" size={18} sw={2.2} /> Save</button>
      </SheetFoot>
    </>
  );
}

function FeeForm({ sheet, s, g, onSave }) {
  const price = Number(g.price) || 0;
  const [kind, setKind] = useState(s.fee_kind || 'full');
  const [amount, setAmount] = useState(s.fee_kind === 'discount' && s.fee_amount != null ? s.fee_amount : '');
  const [note, setNote] = useState(s.fee_note || '');
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  const save = async (e) => {
    e?.preventDefault();
    if (busy) return;
    if (kind === 'discount' && !(amount > 0)) { setErr('Enter how much this student pays per month'); return; }
    setBusy(true);
    const body = { kind, ...(kind === 'discount' ? { amount } : {}), note: kind === 'full' ? '' : note.trim() };
    if (await onSave(body)) sheet.close();
    else setBusy(false);
  };
  return (
    <>
      <SheetBody>
        <form className={form} onSubmit={save}>
          <Segment full value={kind} onChange={(k) => { setKind(k); setErr(''); }} options={[['full', 'Full price'], ['discount', 'Discount'], ['free', 'Free']]} />
          <p className={hint}>
            <Icon name="wallet" size={13} />
            {price > 0 ? <>Group price: <b className="text-fg-2">{money(price)}</b> / month</> : <span className="text-late">The group price is not set yet</span>}
          </p>
          {kind === 'discount' ? (
            <label className={field}><span className={fieldLabel}>Pays per month</span>
              <MoneyInput value={amount} onChange={(v) => { setAmount(v); setErr(''); }} placeholder={price ? thousands(Math.round(price / 2)) : '0'} />
              {price > 0 && amount > 0 && amount < price ? <small className={hint}>Saves {money(price - amount)} a month</small> : null}
              {price > 0 && amount >= price ? <small className={cn(hint, 'text-late')}>Not less than the full price</small> : null}
            </label>
          ) : null}
          {kind === 'free' ? <p className={cn(hint, 'text-cyan')}><Icon name="gift" size={13} /> This student pays nothing and is not counted as owing.</p> : null}
          {kind !== 'full' ? (
            <label className={field}><span className={fieldLabel}>Note (optional)</span>
              <input className={inp()} value={note} maxLength={120} onChange={(e) => setNote(e.target.value)} placeholder={kind === 'free' ? 'e.g. scholarship' : 'e.g. sibling discount'} />
            </label>
          ) : null}
          <div className={formErr} role="alert">{err}</div>
          <button type="submit" hidden />
        </form>
      </SheetBody>
      <SheetFoot>
        <span className="flex-1" />
        <button className={btn({ variant: 'primary' })} disabled={busy} onClick={save}><Icon name="check" size={18} sw={2.2} /> Save</button>
      </SheetFoot>
    </>
  );
}

function PriceForm({ sheet, g, onSave }) {
  const [v, setV] = useState(Number(g.price) > 0 ? Number(g.price) : '');
  const [busy, setBusy] = useState(false);
  const ref = useAutoFocus();
  const save = async (e) => {
    e?.preventDefault();
    if (busy) return;
    setBusy(true);
    if (await onSave(v === '' ? 0 : v)) sheet.close();
    else setBusy(false);
  };
  return (
    <>
      <SheetBody>
        <form className={form} onSubmit={save}>
          <label className={field}><span className={fieldLabel}>Price per month</span><MoneyInput inputRef={ref} value={v} onChange={setV} placeholder="e.g. 500 000" /></label>
          <p className={hint}><Icon name="users" size={13} /> Applies to every student in the group, except those with a discount or free place.</p>
          <button type="submit" hidden />
        </form>
      </SheetBody>
      <SheetFoot>
        <span className="flex-1" />
        <button className={btn({ variant: 'primary' })} disabled={busy} onClick={save}><Icon name="check" size={18} sw={2.2} /> Save</button>
      </SheetFoot>
    </>
  );
}
