// Telegram bot: ota-onalarni ulash (telefon raqami yoki shaxsiy havola orqali) va xabar yuborish.
// Long polling ishlatiladi — server qayerda bo'lishidan qat'i nazar (hatto ofis kompyuterida ham) ishlaydi.

import { normPhone, fmtPhone, sleep } from './util.js';
import { BTN_ABOUT, BTN_KIDS, CONTACT_KB, MAIN_KB, T } from './bot-texts.js';


export function createBot({ token, db, getSettings, log = console, fetchImpl = globalThis.fetch }) {
  const state = { status: 'starting', username: null, error: null, startedAt: null };
  const pending = new Map(); // chatId → studentId (shaxsiy havola orqali kelgan, raqami yo'q)
  let stopped = false;

  async function call(method, params = {}, timeoutMs = 15000) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
      const res = await fetchImpl(`https://api.telegram.org/bot${token}/${method}`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(params),
        signal: ctrl.signal,
      });
      const j = await res.json();
      if (!j.ok) {
        const e = new Error(j.description || 'Telegram error');
        e.code = j.error_code;
        e.retryAfter = j.parameters?.retry_after;
        throw e;
      }
      return j.result;
    } finally {
      clearTimeout(timer);
    }
  }

  const center = () => getSettings().center_name || 'The-One';

  function studentsByPhone(phone) {
    if (!phone) return [];
    return db.all(
      `SELECT s.id, s.full_name, g.name AS group_name
         FROM students s LEFT JOIN groups g ON g.id = s.group_id
        WHERE s.archived = 0 AND (s.parent_phone = ? OR s.parent2_phone = ?)
        ORDER BY s.full_name`,
      phone, phone,
    );
  }

  function link(chatId, phone, from = {}) {
    const name = [from.first_name, from.last_name].filter(Boolean).join(' ') || null;
    db.run(
      `INSERT INTO parent_links(phone, chat_id, tg_name, tg_username, active) VALUES(?, ?, ?, ?, 1)
       ON CONFLICT(phone, chat_id) DO UPDATE SET active = 1, tg_name = excluded.tg_name, tg_username = excluded.tg_username`,
      phone, chatId, name, from.username || null,
    );
  }

  function linkedChildren(chatId) {
    return db.all(
      `SELECT DISTINCT s.id, s.full_name, g.name AS group_name
         FROM parent_links pl
         JOIN students s ON (s.parent_phone = pl.phone OR s.parent2_phone = pl.phone) AND s.archived = 0
         LEFT JOIN groups g ON g.id = s.group_id
        WHERE pl.chat_id = ? AND pl.active = 1
        ORDER BY s.full_name`,
      chatId,
    );
  }

  async function reply(chatId, text, markup) {
    return call('sendMessage', {
      chat_id: chatId,
      text,
      parse_mode: 'HTML',
      disable_web_page_preview: true,
      ...(markup ? { reply_markup: markup } : {}),
    });
  }

  async function sendLinked(chatId, kids) {
    await reply(chatId, T.linked(kids, center()), MAIN_KB);
  }

  async function handleUpdate(update) {
    const msg = update.message;
    if (!msg || !msg.chat || msg.chat.type !== 'private') return;
    const chatId = msg.chat.id;
    const from = msg.from || {};
    const text = (msg.text || '').trim();
    // "/haqida@bot_nomi" → "/haqida"
    const cmd = text.startsWith('/') ? text.split(/\s+/)[0].split('@')[0].toLowerCase() : '';

    // 1) Kontakt yuborildi
    if (msg.contact) {
      if (msg.contact.user_id && msg.contact.user_id !== from.id) return reply(chatId, T.notOwnPhone, CONTACT_KB);
      const phone = normPhone(msg.contact.phone_number);
      if (!phone) return reply(chatId, T.badPhone, CONTACT_KB);

      const pendingStudent = pending.get(chatId);
      if (pendingStudent) {
        pending.delete(chatId);
        db.run(
          `UPDATE students SET parent_phone = ? WHERE id = ? AND (parent_phone IS NULL OR parent_phone = '')`,
          phone, pendingStudent,
        );
      }
      const kids = studentsByPhone(phone);
      if (!kids.length) return reply(chatId, T.notFound(fmtPhone(phone)), CONTACT_KB);
      link(chatId, phone, from);
      return sendLinked(chatId, kids);
    }

    // 2) /start [kod]
    if (cmd === '/start') {
      const code = text.split(/\s+/)[1];
      if (code) {
        const s = db.get(
          `SELECT s.id, s.full_name, s.parent_phone FROM students s WHERE s.invite_code = ? AND s.archived = 0`,
          code,
        );
        if (s) {
          if (s.parent_phone) {
            link(chatId, s.parent_phone, from);
            return sendLinked(chatId, linkedChildren(chatId));
          }
          pending.set(chatId, s.id);
          return reply(chatId, T.inviteWelcome(s.full_name), CONTACT_KB);
        }
      }
      const kids = linkedChildren(chatId);
      if (kids.length) return reply(chatId, T.already(kids), MAIN_KB);
      return reply(chatId, T.welcome(center()), CONTACT_KB);
    }

    // 3) Bot haqida
    if (cmd === '/haqida' || cmd === '/help' || text === BTN_ABOUT) {
      return reply(chatId, T.about(center()), linkedChildren(chatId).length ? MAIN_KB : CONTACT_KB);
    }

    // 4) Farzandlarim
    if (cmd === '/farzandlarim' || text === BTN_KIDS) {
      const kids = linkedChildren(chatId);
      return kids.length ? reply(chatId, T.kids(kids), MAIN_KB) : reply(chatId, T.notLinkedKids, CONTACT_KB);
    }

    // 5) /stop — xabarnomalarni o'chirish
    if (cmd === '/stop') {
      db.run('UPDATE parent_links SET active = 0 WHERE chat_id = ?', chatId);
      return reply(chatId, T.stopped, CONTACT_KB);
    }

    // 6) Boshqa xabarlar
    const kids = linkedChildren(chatId);
    if (kids.length) return reply(chatId, T.other(kids), MAIN_KB);
    return reply(chatId, T.connectPrompt, CONTACT_KB);
  }

  async function loop() {
    let offset = Number(db.get("SELECT value FROM settings WHERE key = 'tg_offset'")?.value || 0);
    let backoff = 2000;
    while (!stopped) {
      try {
        const updates = await call('getUpdates', { offset, timeout: 25, allowed_updates: ['message'] }, 40000);
        state.status = 'online';
        state.error = null;
        backoff = 2000;
        for (const u of updates) {
          offset = u.update_id + 1;
          db.run(`INSERT INTO settings(key, value) VALUES('tg_offset', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`, String(offset));
          try {
            await handleUpdate(u);
          } catch (e) {
            log.warn('[bot] xabarni qayta ishlashda xato:', e.message);
          }
        }
      } catch (e) {
        if (stopped) break;
        state.status = 'error';
        state.error =
          e.code === 409
            ? 'The bot is running elsewhere (a webhook or another server). Only one instance can run at a time.'
            : e.code === 401
              ? 'Bot token is invalid or revoked'
              : e.message;
        log.warn('[bot]', state.error);
        await sleep(backoff);
        backoff = Math.min(backoff * 2, 60000);
      }
    }
  }

  async function start() {
    try {
      const me = await call('getMe');
      state.username = me.username;
      state.status = 'online';
      state.startedAt = new Date().toISOString();
      log.log(`[bot] @${me.username} ishga tushdi`);
    } catch (e) {
      state.status = 'error';
      state.error = e.code === 401 ? 'Bot token is invalid' : `Could not connect to Telegram: ${e.message}`;
      log.warn('[bot]', state.error);
      // keyinroq qayta urinish
      if (!stopped) setTimeout(start, 30000);
      return;
    }
    loop();
  }

  /** O'quvchining ulangan ota-onalari (chat_id lar) */
  function recipients(student) {
    const phones = [student.parent_phone, student.parent2_phone].filter(Boolean);
    if (!phones.length) return [];
    return db.all(
      `SELECT DISTINCT chat_id FROM parent_links WHERE active = 1 AND phone IN (${phones.map(() => '?').join(',')})`,
      ...phones,
    ).map((r) => r.chat_id);
  }

  /** Ota-onaga xabar: { status: 'sent' | 'no_link' | 'failed', sent, error } */
  async function deliver(student, html) {
    const chats = recipients(student);
    if (!chats.length) return { status: 'no_link', sent: 0 };
    let sent = 0;
    let error = null;
    for (const chatId of chats) {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          await reply(chatId, html);
          sent++;
          break;
        } catch (e) {
          if (e.code === 429 && attempt === 0) {
            await sleep((e.retryAfter || 1) * 1000);
            continue;
          }
          if (e.code === 403 || (e.code === 400 && /chat not found/i.test(e.message))) {
            db.run('UPDATE parent_links SET active = 0 WHERE chat_id = ?', chatId);
          }
          error = e.message;
          break;
        }
      }
      await sleep(40);
    }
    return { status: sent ? 'sent' : 'failed', sent, error };
  }

  return {
    state,
    start,
    stop: () => { stopped = true; },
    deliver,
    recipients,
    handleUpdate,
    get link() { return state.username ? `https://t.me/${state.username}` : null; },
    inviteLink: (code) => (state.username ? `https://t.me/${state.username}?start=${code}` : null),
  };
}

/** BOT_TOKEN yo'q holat: xabar yubormaydi, xatoni tarixda ko'rsatadi. */
export function createNullBot({ db }) {
  const state = { status: 'disabled', username: null, error: null };
  function recipients(student) {
    const phones = [student.parent_phone, student.parent2_phone].filter(Boolean);
    if (!phones.length) return [];
    return db.all(
      `SELECT DISTINCT chat_id FROM parent_links WHERE active = 1 AND phone IN (${phones.map(() => '?').join(',')})`,
      ...phones,
    ).map((r) => r.chat_id);
  }
  return {
    state,
    start() {},
    stop() {},
    recipients,
    async deliver(student) {
      const n = recipients(student).length;
      if (!n) return { status: 'no_link', sent: 0 };
      return { status: 'failed', sent: 0, error: 'Bot is not connected (BOT_TOKEN is missing)' };
    },
    handleUpdate: async () => {},
    get link() { return state.username ? `https://t.me/${state.username}` : null; },
    inviteLink: (code) => (state.username ? `https://t.me/${state.username}?start=${code}` : null),
  };
}
