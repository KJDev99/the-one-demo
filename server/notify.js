// Ota-onalarga xabarnomalar: davomat (kelmadi/kechikdi) va past baho.
// Har bir hodisa uchun bitta xabar (dedupe_key) — o'qituvchi qayta saqlasa, takror yuborilmaydi.

import { renderTemplate, fmtDate, todayISO, addDays } from './util.js';

export function createNotifier({ db, bot, getSettings }) {
  function vars(student, group, date, extra = {}) {
    const s = getSettings();
    return {
      name: student.full_name,
      group: group.name,
      date: fmtDate(date),
      center: s.center_name || 'The-One',
      ...extra,
    };
  }

  /** Xabar faqat bugungi va kechagi darslar uchun avtomatik yuboriladi (eski jurnalni to'ldirish — spam emas). */
  function isFresh(date) {
    return date >= addDays(todayISO(), -1);
  }

  async function dispatch({ key, type, student, group, date, text }) {
    const existing = db.get('SELECT id, status FROM notifications WHERE dedupe_key = ?', key);
    if (existing && existing.status === 'sent') return { status: 'skipped' };

    const r = await bot.deliver(student, text);
    if (existing) {
      db.run(
        `UPDATE notifications SET text = ?, status = ?, error = ?, sent_count = sent_count + ?, updated_at = datetime('now') WHERE id = ?`,
        text, r.status, r.error || null, r.sent || 0, existing.id,
      );
    } else {
      db.run(
        `INSERT INTO notifications(dedupe_key, student_id, group_id, type, date, text, status, error, sent_count)
         VALUES(?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        key, student.id, group.id, type, date, text, r.status, r.error || null, r.sent || 0,
      );
    }
    return r;
  }

  function tally(results) {
    const t = { sent: 0, no_link: 0, failed: 0, skipped: 0 };
    for (const r of results) t[r.status] = (t[r.status] || 0) + 1;
    return t;
  }

  async function onAttendance(group, date, records) {
    const s = getSettings();
    if (!isFresh(date)) return { ...tally([]), stale: true };
    const results = [];
    for (const rec of records) {
      const type = rec.status === 'absent' ? 'absent' : rec.status === 'late' ? 'late' : null;
      if (!type) continue;
      if (type === 'absent' && !s.notify_absent) continue;
      if (type === 'late' && !s.notify_late) continue;
      const student = db.get('SELECT * FROM students WHERE id = ?', rec.student_id);
      if (!student) continue;
      const text = renderTemplate(type === 'absent' ? s.tpl_absent : s.tpl_late, vars(student, group, date));
      results.push(await dispatch({ key: `att:${group.id}:${student.id}:${date}:${type}`, type, student, group, date, text }));
    }
    return tally(results);
  }

  async function onGrades(group, date, records) {
    const s = getSettings();
    if (!s.notify_low) return tally([]);
    if (!isFresh(date)) return { ...tally([]), stale: true };
    const results = [];
    for (const rec of records) {
      if (rec.score == null || rec.score > Number(s.low_threshold)) continue;
      const student = db.get('SELECT * FROM students WHERE id = ?', rec.student_id);
      if (!student) continue;
      const text = renderTemplate(
        s.tpl_low,
        vars(student, group, date, {
          score: formatScore(rec.score),
          max: formatScore(rec.max_score),
          note: rec.note ? `\nIzoh: ${rec.note}` : '',
        }),
      );
      results.push(await dispatch({ key: `low:${group.id}:${student.id}:${date}`, type: 'low_grade', student, group, date, text }));
    }
    return tally(results);
  }

  async function resend(id) {
    const n = db.get('SELECT * FROM notifications WHERE id = ?', id);
    if (!n) return null;
    const student = db.get('SELECT * FROM students WHERE id = ?', n.student_id);
    if (!student) return null;
    const r = await bot.deliver(student, n.text);
    db.run(
      `UPDATE notifications SET status = ?, error = ?, sent_count = sent_count + ?, updated_at = datetime('now') WHERE id = ?`,
      r.status, r.error || null, r.sent || 0, id,
    );
    return r;
  }

  return { onAttendance, onGrades, resend };
}

export function formatScore(v) {
  const n = Number(v);
  return Number.isInteger(n) ? String(n) : n.toFixed(1).replace(/\.0$/, '');
}
