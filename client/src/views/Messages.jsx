// Xabarlar: bot holati, ota-onalarni ulash, yuborilgan xabarlar tarixi
import { Fragment, useState } from 'react';
import { api, apiUrl } from '../lib/api.js';
import { fmtPhone, NSTAT, NTYPE, timeAgo } from '../lib/format.js';
import { Avatar, copyText, EmptyState, Icon, Segment, shareTelegram } from '../components/ui.jsx';
import { toast } from '../components/overlays.jsx';
import { useApp } from '../app.jsx';
import { openComposer } from './Compose.jsx';
import { btn, chip, cn, displaySm, eyebrow, iconBtn, pageHead, secH2, secHead } from '../lib/cn.js';

const BOT_ST = {
  online: { l: 'Online', t: 'The bot is running — parents can connect and receive messages.' },
  starting: { l: 'Connecting…', t: 'Connecting to Telegram…' },
  error: { l: 'Error', t: '' },
  disabled: { l: 'Off', t: 'BOT_TOKEN is not set — check your .env file. Messages won\'t be sent.' },
};

const FILTERS = [['all', 'All'], ['sent', 'Sent'], ['no_link', 'Not connected'], ['failed', 'Failed']];
const PAGE = 40;

// Bot holatiga qarab rang klasslari
const AVA_DOT = { online: 'bg-present shadow-[0_0_10px_var(--color-present)]', error: 'bg-absent', disabled: 'bg-fg-3' };
const ST_TEXT = { online: 'text-present', error: 'text-absent', disabled: 'text-fg-3' };
// Xabar holati yorlig'i ranglari (NSTAT.cls bo'yicha)
const NST_CLS = { ok: 'text-present bg-present/12', warn: 'text-late bg-late/12', err: 'text-absent bg-absent/13', muted: 'text-violet bg-violet/13' };

// Eski `var(--absent)` ko'rinishidagi ranglarni tema o'zgaruvchilariga moslash
const tokenColor = (c) =>
  String(c).replace(/var\(--(text-3|absent|late|present|violet|volt|excused|cyan)\)/, (m, k) => `var(--color-${k === 'text-3' ? 'fg-3' : k})`);

// Sahifa va bo'lim sarlavhalari
const secSup = 'static align-top ml-0.5 font-sans text-[12px] font-semibold leading-[normal] text-fg-3';

// Telegram pufakchasi
const tgBubble = cn(
  'relative max-w-[520px] pt-2.5 px-3.5 pb-5 rounded-[16px_16px_16px_6px] bg-[#182533] text-[#e9eef4] text-[13.5px] leading-[1.5] whitespace-pre-line',
  'shadow-[inset_0_1px_0_rgb(255_255_255/0.05)] [&_b]:font-bold [&_b]:text-white [&_i]:text-[#a9c2da]',
);
const tgTime = 'absolute right-2.5 bottom-[5px] inline-flex items-center gap-[3px] text-[11px] text-[#6d8aa6] not-italic';

/** Telegram HTML'ini xavfsiz ko'rsatish: faqat <b> va <i> qoladi (React elementlari sifatida) */
export function safeTg(text) {
  const t = document.createElement('template');
  t.innerHTML = String(text ?? '');
  const walk = (n) => [...n.childNodes].map((c, i) => {
    if (c.nodeType === 3) return c.textContent;
    if (c.nodeType !== 1) return null;
    const tag = c.tagName.toLowerCase();
    const inner = walk(c);
    if (tag === 'b') return <b key={i}>{inner}</b>;
    if (tag === 'i') return <i key={i}>{inner}</i>;
    return <Fragment key={i}>{inner}</Fragment>;
  });
  return walk(t.content);
}

export async function load() {
  const [bot, notes] = await Promise.all([api.get('/api/bot'), api.get(`/api/notifications?limit=${PAGE}`)]);
  return { bot, notes };
}

function NoteItem({ n, onResend }) {
  const [busy, setBusy] = useState(false);
  const t = NTYPE[n.type] || { l: n.type, c: 'var(--color-fg-3)', i: 'bell' };
  const s = NSTAT[n.status] || { l: n.status, cls: '' };
  const resend = async () => {
    setBusy(true);
    await onResend(n);
    setBusy(false);
  };
  return (
    <article
      className={cn(
        'grid grid-cols-[auto_1fr_auto] gap-3.5 items-start p-3.5 rounded-panel bg-white/[0.022] border border-line',
        'animate-[rise_0.45s_var(--ease-smooth)_both]',
      )}
      style={{ '--c': tokenColor(t.c) }}
    >
      <span className="size-8 flex-none grid place-items-center rounded-[11px] text-(--c) bg-[color-mix(in_srgb,var(--c)_15%,transparent)]">
        <Icon name={t.i} size={16} sw={2.2} />
      </span>
      <div className="min-w-0 grid gap-2">
        <div className="flex items-center gap-2 flex-wrap">
          <b className="font-semibold">{n.full_name || 'Deleted student'}</b>
          {n.group_name ? <span className={chip('hue')} style={{ '--hue': n.hue }}>{n.group_name}</span> : null}
          <span
            className={cn(
              'inline-flex items-center gap-[5px] h-6 px-[9px] rounded-full font-sans text-[11.5px] font-semibold leading-none whitespace-nowrap',
              NST_CLS[s.cls],
            )}
          >
            <Icon name={s.i || 'bell'} size={13} sw={2.2} /> {s.l}
          </span>
        </div>
        <div className={tgBubble}>
          {safeTg(n.text)}
          <span className={tgTime}>
            {timeAgo(n.created_at)}
            {n.status === 'sent' ? <> <Icon name="checks" size={13} sw={2.2} className="text-[#5eb5f7]" /></> : null}
          </span>
        </div>
        {n.status === 'failed' && n.error ? <small className="text-absent [font-size:smaller]">{n.error}</small> : null}
        {n.status === 'no_link' ? <small className="text-fg-2 [font-size:smaller]">Once the parent connects to the bot, tap "Resend"</small> : null}
      </div>
      {n.status === 'no_link' || n.status === 'failed'
        ? <button className={btn({ size: 'sm' })} data-resend={n.id} disabled={busy} onClick={resend}><Icon name="refresh" size={15} /> Resend</button>
        : null}
    </article>
  );
}

export default function Messages({ data }) {
  const app = useApp();
  const { bot } = data;
  const [notes, setNotes] = useState(data.notes);
  const [filter, setFilter] = useState('all');
  const [loadingMore, setLoadingMore] = useState(false);

  const st = BOT_ST[bot.status] || BOT_ST.error;
  const pct = bot.total ? Math.round((bot.linked / bot.total) * 100) : 0;
  const R = 46;
  const C = 2 * Math.PI * R;
  const shareText = `Assalomu alaykum, hurmatli ota-onalar! Farzandingiz darsga kelmasa yoki past baho olsa, darhol xabar olish uchun ${app.settings.center_name} botini oching va telefon raqamingizni yuboring:`;

  const resend = async (n) => {
    try {
      const res = await api.post(`/api/notifications/${n.id}/resend`);
      setNotes((list) => list.map((x) => (x.id === n.id ? { ...x, status: res.status } : x)));
      toast(
        res.status === 'sent' ? 'Message sent' : res.status === 'no_link' ? 'Parent not connected yet' : 'Couldn\'t send',
        { type: res.status === 'sent' ? 'ok' : 'err', sub: res.error || '' },
      );
      app.refreshBadge();
      return true;
    } catch (ex) {
      toast(ex.message, { type: 'err' });
      return false;
    }
  };

  // Yangi xabar yuborilgandan keyin tarixni boshidan yangilash
  const reload = async () => {
    try {
      setNotes(await api.get(`/api/notifications?limit=${PAGE}`));
    } catch { /* ro'yxat eski holicha qoladi */ }
  };
  const compose = () => openComposer(app, { onSent: reload });

  const more = async () => {
    if (!notes.length || loadingMore) return;
    setLoadingMore(true);
    try {
      const next = await api.get(`/api/notifications?limit=${PAGE}&before=${notes[notes.length - 1].id}`);
      setNotes((list) => list.concat(next));
    } catch (ex) {
      toast(ex.message, { type: 'err' });
    } finally {
      setLoadingMore(false);
    }
  };

  const list = filter === 'all' ? notes : notes.filter((n) => n.status === filter);

  return (
    <div>
      <section className={cn(pageHead, 'flex items-end justify-between gap-4 flex-wrap')}>
        <div>
          <p className={eyebrow}><Icon name="send" size={14} /> Parent communication</p>
          <h1 className={displaySm}>Messages</h1>
        </div>
        <button className={btn({ variant: 'primary' }, 'mobile:w-full')} onClick={compose}>
          <Icon name="send" size={18} sw={2} /> New message
        </button>
      </section>

      <section
        className={cn(
          'grid grid-cols-[1fr_auto_auto] gap-7 items-center mt-[22px] py-[22px] px-6 rounded-card border border-line',
          'bg-[radial-gradient(80%_140%_at_0%_0%,rgb(42_171_238/0.13),transparent_60%),linear-gradient(180deg,rgb(255_255_255/0.05),rgb(255_255_255/0.015))]',
          // laptop: va mobile: bir xossada to'qnashadi — tartib to'g'ri bo'lishi uchun max-[...] ishlatiladi
          'max-[1080px]:grid-cols-[1fr_auto] max-[640px]:grid-cols-1 mobile:p-5',
        )}
      >
        <div className="flex gap-[18px] items-center min-w-0 mobile:flex-col mobile:items-start">
          <div
            className={cn(
              'relative size-[68px] flex-none rounded-[22px] grid place-items-center text-white bg-[linear-gradient(140deg,#37b5f5,#1a7fd0)]',
              'shadow-[0_14px_34px_-12px_#2aabee,inset_0_1px_0_rgb(255_255_255/0.4)]',
            )}
          >
            <Icon name="send" size={30} sw={1.8} />
            <i className={cn('absolute -right-[3px] -bottom-[3px] size-4 rounded-full border-[3px] border-[#0c0f15] bg-fg-3', AVA_DOT[bot.status])} />
          </div>
          <div>
            <span
              className={cn(
                'inline-flex items-center gap-[7px] font-sans text-[11px] font-semibold leading-none tracking-[0.14em] uppercase text-fg-3',
                ST_TEXT[bot.status],
              )}
            >
              <i className={cn('size-[7px] rounded-full bg-current', bot.status === 'online' && 'animate-[blink_1.6s_infinite]')} />{st.l}
            </span>
            <h2 className="mt-2 mb-1 font-display text-[22px] font-semibold leading-[1.1] tracking-[-0.03em] [overflow-wrap:anywhere] mobile:text-[20px]">
              {bot.username ? '@' + bot.username : 'Bot not connected'}
            </h2>
            <p className="m-0 text-[13.5px] max-w-[420px] text-fg-2">{bot.status === 'error' ? bot.error : st.t}</p>
          </div>
        </div>
        <div className="relative size-[116px] mobile:justify-self-center">
          <svg viewBox="0 0 108 108" className="size-full -rotate-90">
            <circle cx="54" cy="54" r={R} className="fill-none stroke-7 [stroke-linecap:round] stroke-white/7" />
            <circle
              cx="54"
              cy="54"
              r={R}
              className="fill-none stroke-7 [stroke-linecap:round] stroke-tg drop-shadow-[0_0_6px_#2aabee] transition-[stroke-dashoffset] duration-1400 ease-smooth"
              style={{ strokeDasharray: C, strokeDashoffset: C * (1 - pct / 100) }}
            />
          </svg>
          <div className="absolute inset-0 grid place-items-center content-center text-center">
            <b className="font-display text-[24px] font-semibold leading-none">{bot.linked}</b>
            <span className="text-[12px] text-fg-3">/ {bot.total}</span>
            <small className="text-[9.5px] tracking-[0.06em] uppercase text-fg-3 mt-1 max-w-[70px] leading-[1.2]">parents connected</small>
          </div>
        </div>
        {bot.link ? (
          <div className="flex gap-4 items-center laptop:col-span-full mobile:flex-col mobile:text-center">
            <div className="p-[9px] rounded-[18px] bg-[#f4f6fb] shadow-[0_14px_34px_-14px_rgb(42_171_238/0.6)]">
              <img className="block size-[104px]" src={apiUrl(`/api/qr?text=${encodeURIComponent(bot.link)}`)} alt="Bot QR code" width="124" height="124" />
            </div>
            <div className="grid gap-2">
              <code className="font-mono text-[12px] font-medium leading-[normal] text-tg-2">{bot.link.replace('https://', '')}</code>
              <button className={btn({ size: 'sm' })} data-copy={bot.link} onClick={() => copyText(bot.link)}><Icon name="copy" size={16} /> Copy link</button>
              <button className={btn({ variant: 'tg', size: 'sm' })} data-share-all onClick={() => shareTelegram(bot.link, shareText)}>
                <Icon name="send" size={16} /> Send to parents
              </button>
            </div>
          </div>
        ) : null}
      </section>

      <section className="grid grid-cols-3 gap-3 mt-3.5 tablet:grid-cols-1">
        <HowStep n="01" title="Share the link" text="Post the link in the parents' chat or show the QR code." />
        <HowStep n="02" title="Parent shares their number" text={'The bot shows a «Telefon raqamni yuborish» button — one tap is enough.'} />
        <HowStep n="03" title="Connected automatically" text="If the number matches the one on the student's profile, they're in. Multiple children are all linked at once." />
      </section>

      <div className="grid grid-cols-[minmax(0,1fr)_360px] gap-[26px] items-start laptop:grid-cols-1">
        <section className="mt-[38px]">
          <div className={secHead}>
            <h2 className={secH2}>Sent messages</h2>
            <Segment size="sm" data-filter value={filter} options={FILTERS} onChange={setFilter} />
          </div>
          <div className="grid gap-2.5" data-feed>
            {list.length
              ? list.map((n) => <NoteItem key={n.id} n={n} onResend={resend} />)
              : <EmptyState
                title={filter === 'all' ? 'No messages sent yet' : 'Nothing here'}
                text={filter === 'all' ? 'When a student misses a lesson or gets a low grade, messages sent to parents will appear here.' : ''}
              />}
          </div>
          <div className="text-center justify-center" data-more-wrap>
            {notes.length >= PAGE && filter === 'all'
              ? <button className={btn({ variant: 'ghost' })} data-more disabled={loadingMore} onClick={more}>Load more</button>
              : null}
          </div>
        </section>
        <aside className="mt-[38px]">
          <div className={secHead}><h2 className={secH2}>Not connected <sup className={secSup}>{bot.unlinked.length}</sup></h2></div>
          <p className="my-[1em] text-fg-2 text-[13px]">These students' parents haven't joined the bot yet. Send them a personal link:</p>
          <div className="grid gap-1 mt-3 max-h-[620px] overflow-y-auto">
            {bot.unlinked.length
              ? bot.unlinked.slice(0, 60).map((s, i) => (
                <div
                  className="grid grid-cols-[36px_1fr_auto_auto] gap-2.5 items-center py-2 pr-1 pl-2 rounded-[14px] transition-[background-color] duration-200 hover:bg-white/[0.035]"
                  key={s.id ?? i}
                >
                  <Avatar name={s.full_name} size="sm" />
                  <div className="min-w-0 grid">
                    <b className="text-[14px] font-semibold whitespace-nowrap overflow-hidden text-ellipsis">{s.full_name}</b>
                    <small className="flex items-center gap-1.5 text-fg-3 text-[12px] whitespace-nowrap overflow-hidden">
                      <span className="size-[7px] rounded-full bg-[hsl(var(--hue)_90%_65%)] flex-none" style={{ '--hue': s.hue }} />
                      {s.group_name} · {s.parent_phone ? fmtPhone(s.parent_phone) : <em className="not-italic text-late">no number</em>}
                    </small>
                  </div>
                  {s.invite_link ? (
                    <>
                      <button className={iconBtn()} data-copy={s.invite_link} aria-label="Copy link" onClick={() => copyText(s.invite_link)}>
                        <Icon name="copy" size={17} />
                      </button>
                      <button
                        className={iconBtn('text-tg-2')}
                        data-share={s.invite_link}
                        data-name={s.full_name}
                        aria-label="Send via Telegram"
                        onClick={() => shareTelegram(s.invite_link, `Assalomu alaykum! ${s.full_name} ning davomati va baholari haqida xabar olish uchun botni oching va «Start» tugmasini bosing:`)}
                      ><Icon name="send" size={17} /></button>
                    </>
                  ) : null}
                </div>
              ))
              : <div className="grid justify-items-center gap-2 p-[30px] text-present text-center"><Icon name="checks" size={22} /><b>All parents are connected!</b></div>}
          </div>
        </aside>
      </div>
    </div>
  );
}

/** "Qanday ishlaydi" qadami */
function HowStep({ n, title, text }) {
  return (
    <div className="flex gap-3.5 py-4 px-[18px] rounded-panel border border-line bg-white/2">
      <span className="font-display text-[13px] font-bold leading-[normal] text-volt">{n}</span>
      <div>
        <b className="block text-[14.5px]">{title}</b>
        <p className="mt-[5px] mb-0 text-[13px] text-fg-2">{text}</p>
      </div>
    </div>
  );
}
