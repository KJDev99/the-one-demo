import express from 'express';
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { hashPassword, verifyPassword, publicUser } from './auth.js';
import { normPhone, todayISO, isISODate, addDays, clampStr, randomCode, isoWeekday } from './util.js';
import { DEFAULT_SETTINGS } from './schema.js';
import { T as BOT_TEXT } from './bot-texts.js';
import { MONTH_RE, buildMonth, parseSum } from './payments.js';

const HUES = [75, 262, 188, 338, 28, 152, 212, 48, 300, 120];
const STATUSES = new Set(['present', 'late', 'absent', 'excused']);
const RELATIONS = new Set(['ota', 'ona', 'vasiy']);

function httpError(status, message) {
  const e = new Error(message);
  e.status = status;
  return e;
}

const DUMMY_HASH = hashPassword('dummy-password-for-timing');

export function createApi({ db, auth, bot, notifier }) {
  const r = express.Router();
  const settings = () => db.getSettings();

  // CSRF himoyasi: o'zgartiruvchi so'rovlar faqat ilovaning o'zidan
  r.use((req, res, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method) && req.get('x-requested-with') !== 'theone') {
      return res.status(403).json({ error: 'Access denied' });
    }
    next();
  });

  const publicSettings = () => {
    const { tg_offset, ...s } = settings();
    return s;
  };
  const botInfo = () => ({ status: bot.state.status, username: bot.state.username, error: bot.state.error, link: bot.link });
  // solo — markazda bitta faol foydalanuvchi (direktor = o'qituvchi): interfeys o'qituvchi tanlashni yashiradi
  const solo = () => db.get('SELECT COUNT(*) AS n FROM users WHERE active = 1').n <= 1;
  const session = (u) => ({ user: publicUser(u), settings: publicSettings(), bot: botInfo(), solo: solo(), today: todayISO() });

  // ───────────────────────── Auth ─────────────────────────
  r.post('/auth/login', (req, res) => {
    const login = String(req.body?.login || '').trim().toLowerCase();
    const password = String(req.body?.password || '');
    if (!login || !password) return res.status(400).json({ error: 'Enter your username and password' });
    const key = `${req.ip}|${login}`;
    const wait = auth.checkLock(key);
    if (wait) return res.status(429).json({ error: `Too many attempts. Try again in ${wait} seconds`, wait });

    const u = db.get('SELECT * FROM users WHERE login = ? AND active = 1', login);
    const ok = verifyPassword(password, u ? u.pass_hash : DUMMY_HASH) && !!u;
    if (!ok) {
      const left = auth.fail(key);
      const lockedFor = auth.checkLock(key);
      if (lockedFor) return res.status(429).json({ error: `Too many attempts. Try again in ${lockedFor} seconds`, wait: lockedFor });
      return res.status(401).json({ error: `Incorrect username or password`, left });
    }
    auth.attempts.delete(key);
    auth.setCookie(req, res, u);
    res.json(session(u));
  });

  r.get('/public', (req, res) => res.json({ center_name: settings().center_name }));

  r.post('/auth/logout', (req, res) => {
    auth.clearCookie(req, res);
    res.json({ ok: true });
  });

  r.use(auth.requireUser);
  const isAdmin = (req) => req.user.role === 'admin';

  r.get('/me', (req, res) => res.json(session(req.user)));

  r.post('/me/password', (req, res) => {
    const { current, next } = req.body || {};
    const u = db.get('SELECT * FROM users WHERE id = ?', req.user.id);
    if (!verifyPassword(String(current || ''), u.pass_hash)) throw httpError(400, 'Current password is incorrect');
    if (String(next || '').length < 4) throw httpError(400, 'New password must be at least 4 characters');
    db.run('UPDATE users SET pass_hash = ?, token_version = token_version + 1 WHERE id = ?', hashPassword(next), u.id);
    auth.setCookie(req, res, db.get('SELECT * FROM users WHERE id = ?', u.id));
    res.json({ ok: true });
  });

  // ───────────────────────── Yordamchilar ─────────────────────────
  function groupFor(req, id) {
    const g = db.get('SELECT * FROM groups WHERE id = ? AND archived = 0', Number(id));
    if (!g) throw httpError(404, 'Group not found');
    if (!isAdmin(req) && g.teacher_id !== req.user.id) throw httpError(403, 'This group is not assigned to you');
    return g;
  }

  function studentFor(req, id) {
    const s = db.get('SELECT * FROM students WHERE id = ?', Number(id));
    if (!s) throw httpError(404, 'Student not found');
    if (!isAdmin(req)) {
      const g = db.get('SELECT teacher_id FROM groups WHERE id = ?', s.group_id);
      if (!g || g.teacher_id !== req.user.id) throw httpError(403, 'This student is not in your group');
    }
    return s;
  }

  const parseDays = (v) => String(v || '').split(',').map(Number).filter((d) => d >= 1 && d <= 7);

  function groupOut(g) {
    return { ...g, days: parseDays(g.days) };
  }

  /** Guruh narxi (faqat direktor; price berilmasa — o'zgarmaydi) */
  function setGroupPrice(req, groupId, raw) {
    if (!isAdmin(req) || raw === undefined || raw === null || raw === '') return;
    const price = parseSum(raw);
    if (Number.isNaN(price)) throw httpError(400, 'Enter a valid price');
    db.run(
      `INSERT INTO group_prices(group_id, price) VALUES(?, ?)
       ON CONFLICT(group_id) DO UPDATE SET price = excluded.price, updated_at = datetime('now')`,
      groupId, price,
    );
  }

  function groupInput(body, req, existing) {
    const name = clampStr(body.name ?? existing?.name, 60);
    if (!name) throw httpError(400, 'Enter a group name');
    const days = Array.isArray(body.days) ? [...new Set(body.days.map(Number).filter((d) => d >= 1 && d <= 7))].sort() : parseDays(existing?.days);
    const time = body.time ?? existing?.time ?? null;
    if (time && !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) throw httpError(400, 'Invalid time format (e.g. 14:00)');
    const duration = Math.min(300, Math.max(15, Number(body.duration ?? existing?.duration ?? 90) || 90));
    let teacherId = existing?.teacher_id ?? req.user.id;
    if (isAdmin(req) && body.teacher_id !== undefined) {
      const t = db.get('SELECT id FROM users WHERE id = ? AND active = 1', Number(body.teacher_id));
      if (!t) throw httpError(400, 'Teacher not found');
      teacherId = t.id;
    }
    const count = db.get('SELECT COUNT(*) AS n FROM groups').n;
    const hue = Number.isFinite(Number(body.hue)) ? Math.round(Number(body.hue)) % 360 : existing?.hue ?? HUES[count % HUES.length];
    return {
      name,
      subject: clampStr(body.subject ?? existing?.subject, 40),
      level: clampStr(body.level ?? existing?.level, 40),
      days: days.join(','),
      time,
      duration,
      room: clampStr(body.room ?? existing?.room, 30),
      teacher_id: teacherId,
      hue,
    };
  }

  function studentInput(body, existing = {}) {
    const pick = (k) => (body[k] !== undefined ? body[k] : existing[k]);
    const full_name = clampStr(pick('full_name'), 80);
    if (!full_name || full_name.length < 2) throw httpError(400, "Enter the student's full name");
    const phone = pick('phone') ? normPhone(pick('phone')) : '';
    if (pick('phone') && !phone) throw httpError(400, 'Invalid student phone number');
    const parent_phone = pick('parent_phone') ? normPhone(pick('parent_phone')) : '';
    if (pick('parent_phone') && !parent_phone) throw httpError(400, 'Invalid parent phone number');
    const parent2_phone = pick('parent2_phone') ? normPhone(pick('parent2_phone')) : '';
    if (pick('parent2_phone') && !parent2_phone) throw httpError(400, 'Invalid additional phone number');
    const rel = pick('parent_relation');
    return {
      full_name,
      phone: phone || null,
      parent_name: clampStr(pick('parent_name'), 80),
      parent_relation: RELATIONS.has(rel) ? rel : null,
      parent_phone: parent_phone || null,
      parent2_phone: parent2_phone && parent2_phone !== parent_phone ? parent2_phone : null,
      note: clampStr(pick('note'), 300),
    };
  }

  function assertDate(date) {
    if (!isISODate(date)) throw httpError(400, 'Invalid date');
    if (date > addDays(todayISO(), 1)) throw httpError(400, "You can't mark a future date");
    return date;
  }

  const TG_LINKS_SQL = `(SELECT COUNT(*) FROM parent_links pl WHERE pl.active = 1 AND (pl.phone = s.parent_phone OR pl.phone = s.parent2_phone)) AS tg_links`;

  // ───────────────────────── Guruhlar ─────────────────────────
  r.get('/groups', (req, res) => {
    const today = todayISO();
    const from30 = addDays(today, -30);
    const gmax = Number(settings().grade_max) || 5;
    const rows = db.all(
      `SELECT g.*, u.name AS teacher_name FROM groups g LEFT JOIN users u ON u.id = g.teacher_id
        WHERE g.archived = 0 ${isAdmin(req) ? '' : 'AND g.teacher_id = ?'}
        ORDER BY g.time IS NULL, g.time, g.name`,
      ...(isAdmin(req) ? [] : [req.user.id]),
    );
    const out = rows.map((g) => {
      const students = db.all('SELECT id, full_name FROM students WHERE group_id = ? AND archived = 0 ORDER BY full_name', g.id);
      const todayAtt = new Map(db.all('SELECT student_id, status FROM attendance WHERE group_id = ? AND date = ?', g.id, today).map((a) => [a.student_id, a.status]));
      const att = db.get(
        `SELECT SUM(status IN ('present','late')) AS came, COUNT(*) AS total FROM attendance WHERE group_id = ? AND date >= ?`,
        g.id, from30,
      );
      const avg = db.get('SELECT AVG(score * ? / max_score) AS v FROM grades WHERE group_id = ? AND date >= ?', gmax, g.id, from30).v;
      return {
        ...groupOut(g),
        student_count: students.length,
        orbit: students.map((s) => ({ id: s.id, name: s.full_name, status: todayAtt.get(s.id) || null })),
        att_rate: att.total ? Math.round((att.came / att.total) * 100) : null,
        avg_grade: avg == null ? null : Math.round(avg * 10) / 10,
        today_marked: todayAtt.size > 0,
      };
    });
    res.json({ today, groups: out });
  });

  // Ko'chirish uchun: barcha guruhlar (qisqa)
  r.get('/groups-min', (req, res) => {
    const rows = db.all(
      `SELECT g.id, g.name, g.subject, g.level, g.hue, g.teacher_id, g.time, g.days, u.name AS teacher_name,
              (SELECT COUNT(*) FROM students s WHERE s.group_id = g.id AND s.archived = 0) AS student_count
         FROM groups g LEFT JOIN users u ON u.id = g.teacher_id
        WHERE g.archived = 0 ORDER BY g.name`,
    );
    res.json(rows.map((g) => ({ ...groupOut(g), mine: isAdmin(req) || g.teacher_id === req.user.id })));
  });

  r.post('/groups', (req, res) => {
    const v = groupInput(req.body || {}, req);
    const info = db.run(
      'INSERT INTO groups(name, subject, level, days, time, duration, room, teacher_id, hue) VALUES(?,?,?,?,?,?,?,?,?)',
      v.name, v.subject, v.level, v.days, v.time, v.duration, v.room, v.teacher_id, v.hue,
    );
    setGroupPrice(req, Number(info.lastInsertRowid), req.body?.price);
    res.json({ id: Number(info.lastInsertRowid) });
  });

  r.get('/groups/:id', (req, res) => {
    const g = groupFor(req, req.params.id);
    const gmax = Number(settings().grade_max) || 5;
    const teacher = db.get('SELECT name FROM users WHERE id = ?', g.teacher_id);
    const students = db.all(
      `SELECT s.*,
         (SELECT COUNT(*) FROM attendance a WHERE a.student_id = s.id AND a.group_id = s.group_id) AS att_total,
         (SELECT COUNT(*) FROM attendance a WHERE a.student_id = s.id AND a.group_id = s.group_id AND a.status IN ('present','late')) AS att_came,
         (SELECT AVG(score * ? / max_score) FROM grades gr WHERE gr.student_id = s.id AND gr.group_id = s.group_id) AS avg_grade,
         ${TG_LINKS_SQL}
       FROM students s WHERE s.group_id = ? AND s.archived = 0 ORDER BY s.full_name`,
      gmax, g.id,
    );
    const price = isAdmin(req) ? db.get('SELECT price FROM group_prices WHERE group_id = ?', g.id)?.price ?? 0 : undefined;
    res.json({ group: { ...groupOut(g), teacher_name: teacher?.name || null, price }, students });
  });

  r.put('/groups/:id', (req, res) => {
    const g = groupFor(req, req.params.id);
    const v = groupInput(req.body || {}, req, g);
    db.run(
      'UPDATE groups SET name=?, subject=?, level=?, days=?, time=?, duration=?, room=?, teacher_id=?, hue=? WHERE id=?',
      v.name, v.subject, v.level, v.days, v.time, v.duration, v.room, v.teacher_id, v.hue, g.id,
    );
    setGroupPrice(req, g.id, req.body?.price);
    res.json({ ok: true });
  });

  r.delete('/groups/:id', (req, res) => {
    const g = groupFor(req, req.params.id);
    const n = db.get('SELECT COUNT(*) AS n FROM students WHERE group_id = ? AND archived = 0', g.id).n;
    if (n > 0) throw httpError(400, `This group has ${n} student(s). Move them to another group first.`);
    db.run('UPDATE groups SET archived = 1 WHERE id = ?', g.id);
    res.json({ ok: true });
  });

  // ───────────────────────── O'quvchilar ─────────────────────────
  r.post('/groups/:id/students', (req, res) => {
    const g = groupFor(req, req.params.id);
    const v = studentInput(req.body || {});
    let code;
    do code = randomCode(10); while (db.get('SELECT 1 FROM students WHERE invite_code = ?', code));
    const info = db.run(
      `INSERT INTO students(full_name, phone, parent_name, parent_relation, parent_phone, parent2_phone, note, group_id, invite_code, joined_at)
       VALUES(?,?,?,?,?,?,?,?,?,?)`,
      v.full_name, v.phone, v.parent_name, v.parent_relation, v.parent_phone, v.parent2_phone, v.note, g.id, code, todayISO(),
    );
    const s = db.get(`SELECT s.*, ${TG_LINKS_SQL} FROM students s WHERE s.id = ?`, Number(info.lastInsertRowid));
    res.json({ student: s, invite_link: bot.inviteLink(code) });
  });

  r.get('/students/:id', (req, res) => {
    const s = studentFor(req, req.params.id);
    const gmax = Number(settings().grade_max) || 5;
    const group = db.get('SELECT id, name, hue, subject, level FROM groups WHERE id = ?', s.group_id);
    const since = addDays(todayISO(), -120);
    const attendance = db.all(
      `SELECT a.date, a.status, a.group_id, g.name AS group_name FROM attendance a LEFT JOIN groups g ON g.id = a.group_id
        WHERE a.student_id = ? AND a.date >= ? ORDER BY a.date`,
      s.id, since,
    );
    const grades = db.all(
      `SELECT gr.date, gr.score, gr.max_score, gr.note, gr.group_id, g.name AS group_name FROM grades gr LEFT JOIN groups g ON g.id = gr.group_id
        WHERE gr.student_id = ? AND gr.date >= ? ORDER BY gr.date`,
      s.id, since,
    );
    const counts = db.get(
      `SELECT SUM(status='present') AS present, SUM(status='late') AS late, SUM(status='absent') AS absent, SUM(status='excused') AS excused, COUNT(*) AS total
         FROM attendance WHERE student_id = ?`,
      s.id,
    );
    const avg = db.get('SELECT AVG(score * ? / max_score) AS v FROM grades WHERE student_id = ?', gmax, s.id).v;
    const notifications = db.all(
      'SELECT id, type, date, status, text, created_at FROM notifications WHERE student_id = ? ORDER BY id DESC LIMIT 15',
      s.id,
    );
    const transfers = db.all(
      `SELECT t.created_at, t.reason, gf.name AS from_name, gt.name AS to_name FROM transfers t
         LEFT JOIN groups gf ON gf.id = t.from_group_id LEFT JOIN groups gt ON gt.id = t.to_group_id
        WHERE t.student_id = ? ORDER BY t.id DESC`,
      s.id,
    );
    const phones = [s.parent_phone, s.parent2_phone].filter(Boolean);
    const links = phones.length
      ? db.all(
          `SELECT phone, tg_name, tg_username, linked_at FROM parent_links WHERE active = 1 AND phone IN (${phones.map(() => '?').join(',')})`,
          ...phones,
        )
      : [];
    res.json({
      student: s,
      group,
      counts,
      avg_grade: avg == null ? null : Math.round(avg * 10) / 10,
      attendance,
      grades,
      notifications,
      transfers,
      links,
      invite_link: bot.inviteLink(s.invite_code),
    });
  });

  r.put('/students/:id', (req, res) => {
    const s = studentFor(req, req.params.id);
    const v = studentInput(req.body || {}, s);
    db.run(
      `UPDATE students SET full_name=?, phone=?, parent_name=?, parent_relation=?, parent_phone=?, parent2_phone=?, note=? WHERE id=?`,
      v.full_name, v.phone, v.parent_name, v.parent_relation, v.parent_phone, v.parent2_phone, v.note, s.id,
    );
    res.json({ student: db.get(`SELECT s.*, ${TG_LINKS_SQL} FROM students s WHERE s.id = ?`, s.id) });
  });

  r.delete('/students/:id', (req, res) => {
    const s = studentFor(req, req.params.id);
    db.run('UPDATE students SET archived = 1 WHERE id = ?', s.id);
    res.json({ ok: true });
  });

  // ───────────────────────── Davomat ─────────────────────────
  function recentAttendance(groupId, date, limit = 6) {
    const rows = db.all(
      `SELECT student_id, date, status FROM attendance WHERE group_id = ? AND date < ? AND date >= ? ORDER BY date DESC`,
      groupId, date, addDays(date, -60),
    );
    const out = {};
    for (const r2 of rows) {
      const arr = (out[r2.student_id] ||= []);
      if (arr.length < limit) arr.push({ date: r2.date, status: r2.status });
    }
    return out;
  }

  r.get('/groups/:id/attendance', (req, res) => {
    const g = groupFor(req, req.params.id);
    const date = isISODate(req.query.date) ? req.query.date : todayISO();
    const records = {};
    for (const a of db.all('SELECT student_id, status FROM attendance WHERE group_id = ? AND date = ?', g.id, date)) records[a.student_id] = a.status;
    const lessonDates = db.all(
      `SELECT DISTINCT date FROM attendance WHERE group_id = ? AND date >= ? UNION SELECT DISTINCT date FROM grades WHERE group_id = ? AND date >= ?`,
      g.id, addDays(date, -45), g.id, addDays(date, -45),
    ).map((x) => x.date);
    res.json({ date, records, recent: recentAttendance(g.id, date), marked_dates: lessonDates, is_lesson_day: parseDays(g.days).includes(isoWeekday(date)) });
  });

  r.put('/groups/:id/attendance', async (req, res) => {
    const g = groupFor(req, req.params.id);
    const date = assertDate(req.body?.date);
    const list = Array.isArray(req.body?.records) ? req.body.records : [];
    const valid = new Set(db.all('SELECT id FROM students WHERE group_id = ? AND archived = 0', g.id).map((s) => s.id));
    const clean = [];
    for (const rec of list) {
      const sid = Number(rec.student_id);
      if (!valid.has(sid)) continue;
      if (rec.status != null && !STATUSES.has(rec.status)) throw httpError(400, 'Invalid attendance status');
      clean.push({ student_id: sid, status: rec.status ?? null });
    }
    db.tx(() => {
      for (const rec of clean) {
        if (rec.status == null) {
          db.run('DELETE FROM attendance WHERE group_id = ? AND student_id = ? AND date = ?', g.id, rec.student_id, date);
        } else {
          db.run(
            `INSERT INTO attendance(group_id, student_id, date, status, marked_by) VALUES(?,?,?,?,?)
             ON CONFLICT(group_id, student_id, date) DO UPDATE SET status = excluded.status, marked_by = excluded.marked_by, updated_at = datetime('now')`,
            g.id, rec.student_id, date, rec.status, req.user.id,
          );
        }
      }
    });
    const notify = req.body?.notify === false ? null : await notifier.onAttendance(g, date, clean.filter((c) => c.status));
    res.json({ ok: true, saved: clean.length, notify });
  });

  // ───────────────────────── Baholash ─────────────────────────
  r.get('/groups/:id/grades', (req, res) => {
    const g = groupFor(req, req.params.id);
    const date = isISODate(req.query.date) ? req.query.date : todayISO();
    const records = {};
    for (const x of db.all('SELECT student_id, score, max_score, note FROM grades WHERE group_id = ? AND date = ?', g.id, date)) {
      records[x.student_id] = { score: x.score, max_score: x.max_score, note: x.note };
    }
    const attendance = {};
    for (const a of db.all('SELECT student_id, status FROM attendance WHERE group_id = ? AND date = ?', g.id, date)) attendance[a.student_id] = a.status;
    const recent = {};
    for (const x of db.all(
      'SELECT student_id, date, score, max_score FROM grades WHERE group_id = ? AND date < ? AND date >= ? ORDER BY date DESC',
      g.id, date, addDays(date, -90),
    )) {
      const arr = (recent[x.student_id] ||= []);
      if (arr.length < 8) arr.push({ date: x.date, score: x.score, max: x.max_score });
    }
    res.json({ date, records, attendance, recent });
  });

  r.put('/groups/:id/grades', async (req, res) => {
    const g = groupFor(req, req.params.id);
    const date = assertDate(req.body?.date);
    const gmax = Number(settings().grade_max) || 5;
    const list = Array.isArray(req.body?.records) ? req.body.records : [];
    const valid = new Set(db.all('SELECT id FROM students WHERE group_id = ? AND archived = 0', g.id).map((s) => s.id));
    const clean = [];
    for (const rec of list) {
      const sid = Number(rec.student_id);
      if (!valid.has(sid)) continue;
      let score = rec.score;
      if (score === '' || score === undefined) score = null;
      if (score != null) {
        score = Number(score);
        if (!Number.isFinite(score) || score < 0 || score > gmax) throw httpError(400, `Score must be between 0 and ${gmax}`);
        score = Math.round(score * 10) / 10;
      }
      clean.push({ student_id: sid, score, max_score: gmax, note: clampStr(rec.note, 200) });
    }
    db.tx(() => {
      for (const rec of clean) {
        if (rec.score == null) {
          db.run('DELETE FROM grades WHERE group_id = ? AND student_id = ? AND date = ?', g.id, rec.student_id, date);
        } else {
          db.run(
            `INSERT INTO grades(group_id, student_id, date, score, max_score, note, marked_by) VALUES(?,?,?,?,?,?,?)
             ON CONFLICT(group_id, student_id, date) DO UPDATE SET score = excluded.score, max_score = excluded.max_score,
               note = excluded.note, marked_by = excluded.marked_by, updated_at = datetime('now')`,
            g.id, rec.student_id, date, rec.score, rec.max_score, rec.note, req.user.id,
          );
        }
      }
    });
    const notify = req.body?.notify === false ? null : await notifier.onGrades(g, date, clean.filter((c) => c.score != null));
    res.json({ ok: true, saved: clean.length, notify });
  });

  // ───────────────────────── Jurnal ─────────────────────────
  r.get('/groups/:id/journal', (req, res) => {
    const g = groupFor(req, req.params.id);
    const to = isISODate(req.query.to) ? req.query.to : todayISO();
    const from = isISODate(req.query.from) ? req.query.from : addDays(to, -60);
    const students = db.all('SELECT id, full_name FROM students WHERE group_id = ? AND archived = 0 ORDER BY full_name', g.id);
    const att = db.all('SELECT student_id, date, status FROM attendance WHERE group_id = ? AND date BETWEEN ? AND ?', g.id, from, to);
    const grades = db.all('SELECT student_id, date, score, max_score FROM grades WHERE group_id = ? AND date BETWEEN ? AND ?', g.id, from, to);
    const dates = [...new Set([...att.map((a) => a.date), ...grades.map((x) => x.date)])].sort();
    res.json({ from, to, dates, students, attendance: att, grades });
  });

  // ───────────────────────── Ko'chirish ─────────────────────────
  r.get('/transfers', (req, res) => {
    const limit = Math.min(100, Number(req.query.limit) || 30);
    const rows = db.all(
      `SELECT t.id, t.created_at, t.reason, t.student_id, s.full_name,
              gf.id AS from_id, gf.name AS from_name, gf.hue AS from_hue,
              gt.id AS to_id, gt.name AS to_name, gt.hue AS to_hue, u.name AS by_name
         FROM transfers t
         JOIN students s ON s.id = t.student_id
         LEFT JOIN groups gf ON gf.id = t.from_group_id
         LEFT JOIN groups gt ON gt.id = t.to_group_id
         LEFT JOIN users u ON u.id = t.by_user
        ${isAdmin(req) ? '' : 'WHERE gf.teacher_id = ? OR gt.teacher_id = ? OR t.by_user = ?'}
        ORDER BY t.id DESC LIMIT ?`,
      ...(isAdmin(req) ? [] : [req.user.id, req.user.id, req.user.id]),
      limit,
    );
    res.json(rows);
  });

  r.post('/transfers', (req, res) => {
    const ids = Array.isArray(req.body?.student_ids) ? req.body.student_ids.map(Number) : [];
    if (!ids.length) throw httpError(400, 'Select students to move');
    const to = db.get('SELECT * FROM groups WHERE id = ? AND archived = 0', Number(req.body?.to_group_id));
    if (!to) throw httpError(400, 'Target group not found');
    const reason = clampStr(req.body?.reason, 200);
    const students = ids.map((id) => studentFor(req, id)).filter((s) => !s.archived && s.group_id !== to.id);
    db.tx(() => {
      for (const s of students) {
        db.run('UPDATE students SET group_id = ? WHERE id = ?', to.id, s.id);
        db.run('INSERT INTO transfers(student_id, from_group_id, to_group_id, reason, by_user) VALUES(?,?,?,?,?)', s.id, s.group_id, to.id, reason, req.user.id);
      }
    });
    res.json({ moved: students.length });
  });

  // ───────────────────────── Xabarlar / Bot ─────────────────────────
  r.get('/notifications', (req, res) => {
    const where = [];
    const params = [];
    if (!isAdmin(req)) { where.push('g.teacher_id = ?'); params.push(req.user.id); }
    if (req.query.status) { where.push('n.status = ?'); params.push(String(req.query.status)); }
    if (req.query.type) { where.push('n.type = ?'); params.push(String(req.query.type)); }
    if (req.query.before) { where.push('n.id < ?'); params.push(Number(req.query.before)); }
    const limit = Math.min(100, Number(req.query.limit) || 40);
    const rows = db.all(
      `SELECT n.id, n.type, n.date, n.status, n.error, n.text, n.sent_count, n.created_at, n.updated_at,
              n.student_id, s.full_name, g.name AS group_name, g.hue
         FROM notifications n
         LEFT JOIN students s ON s.id = n.student_id
         LEFT JOIN groups g ON g.id = n.group_id
        ${where.length ? 'WHERE ' + where.join(' AND ') : ''}
        ORDER BY n.id DESC LIMIT ?`,
      ...params, limit,
    );
    res.json(rows);
  });

  // ───── O'qituvchi → ota-ona xabari ─────
  // Xabar yuborish mumkin bo'lgan o'quvchilar (direktor — hammasi, o'qituvchi — o'z guruhlari)
  r.get('/recipients', (req, res) => {
    res.json(db.all(
      `SELECT s.id, s.full_name, g.id AS group_id, g.name AS group_name, g.hue,
              (SELECT COUNT(DISTINCT pl.chat_id) FROM parent_links pl
                WHERE pl.active = 1 AND (pl.phone = s.parent_phone OR pl.phone = s.parent2_phone)) AS linked
         FROM students s JOIN groups g ON g.id = s.group_id AND g.archived = 0
        WHERE s.archived = 0 ${isAdmin(req) ? '' : 'AND g.teacher_id = ?'}
        ORDER BY g.name, s.full_name`,
      ...(isAdmin(req) ? [] : [req.user.id]),
    ));
  });

  // { text, group_id?, student_ids? } → har bir o'quvchining ota-onasiga Telegram xabari (o'zbekcha ramkada)
  r.post('/messages', async (req, res) => {
    const b = req.body || {};
    const text = String(b.text ?? '').replace(/\r\n/g, '\n').trim();
    if (!text) throw httpError(400, 'Write a message first');
    if (text.length > 2000) throw httpError(400, 'Message is too long (max 2000 characters)');

    let ids = [];
    if (Array.isArray(b.student_ids) && b.student_ids.length) {
      ids = [...new Set(b.student_ids.map(Number).filter((n) => Number.isInteger(n) && n > 0))].slice(0, 2000);
    } else if (b.group_id != null) {
      const g = groupFor(req, b.group_id);
      ids = db.all('SELECT id FROM students WHERE group_id = ? AND archived = 0', g.id).map((x) => x.id);
    } else {
      throw httpError(400, 'Choose who should receive the message');
    }
    if (!ids.length) throw httpError(400, 'No students to send to');

    const students = db.all(
      `SELECT s.*, g.name AS group_name FROM students s JOIN groups g ON g.id = s.group_id AND g.archived = 0
        WHERE s.id IN (${ids.map(() => '?').join(',')}) AND s.archived = 0 ${isAdmin(req) ? '' : 'AND g.teacher_id = ?'}
        ORDER BY s.full_name`,
      ...ids, ...(isAdmin(req) ? [] : [req.user.id]),
    );
    if (!students.length) throw httpError(404, 'No students found');

    const center = settings().center_name || 'The-One';
    const batch = randomCode(8);
    const today = todayISO();
    const out = { total: students.length, sent: 0, no_link: 0, failed: 0 };
    for (const st of students) {
      const html = BOT_TEXT.teacherMessage({ text, student: st.full_name, group: st.group_name, teacher: req.user.name, center });
      const r2 = await bot.deliver(st, html);
      db.run(
        `INSERT INTO notifications(dedupe_key, student_id, group_id, type, date, text, status, error, sent_count)
         VALUES(?, ?, ?, 'custom', ?, ?, ?, ?, ?)`,
        `msg:${batch}:${st.id}`, st.id, st.group_id, today, html, r2.status, r2.error || null, r2.sent || 0,
      );
      if (r2.status === 'sent') out.sent += r2.sent || 1;
      else if (r2.status === 'no_link') out.no_link++;
      else out.failed++;
    }
    res.json(out);
  });

  r.post('/notifications/:id/resend', async (req, res) => {
    const n = db.get(
      'SELECT n.id, g.teacher_id FROM notifications n LEFT JOIN groups g ON g.id = n.group_id WHERE n.id = ?',
      Number(req.params.id),
    );
    if (!n) throw httpError(404, 'Notification not found');
    if (!isAdmin(req) && n.teacher_id !== req.user.id) throw httpError(403, 'Access denied');
    const r2 = await notifier.resend(n.id);
    res.json(r2 || { status: 'failed' });
  });

  r.get('/bot', (req, res) => {
    const rows = db.all(
      `SELECT s.id, s.full_name, s.parent_phone, s.parent2_phone, s.parent_relation, s.invite_code, g.id AS group_id, g.name AS group_name, g.hue,
              ${TG_LINKS_SQL}
         FROM students s JOIN groups g ON g.id = s.group_id AND g.archived = 0
        WHERE s.archived = 0 ${isAdmin(req) ? '' : 'AND g.teacher_id = ?'}
        ORDER BY g.name, s.full_name`,
      ...(isAdmin(req) ? [] : [req.user.id]),
    );
    const linked = rows.filter((x) => x.tg_links > 0).length;
    const chats = db.get('SELECT COUNT(DISTINCT chat_id) AS n FROM parent_links WHERE active = 1').n;
    res.json({
      ...botInfo(),
      total: rows.length,
      linked,
      chats,
      unlinked: rows.filter((x) => !x.tg_links).map((x) => ({ ...x, invite_link: bot.inviteLink(x.invite_code) })),
    });
  });

  r.get('/qr', async (req, res) => {
    const text = String(req.query.text || '').slice(0, 300);
    if (!text) throw httpError(400, 'No text provided');
    const svg = await QRCode.toString(text, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#0B0D12', light: '#00000000' } });
    res.type('image/svg+xml').set('Cache-Control', 'private, max-age=3600').send(svg);
  });

  // ───────────────────────── Sozlamalar ─────────────────────────
  r.get('/settings', (req, res) => res.json(publicSettings()));

  r.put('/settings', auth.requireAdmin, (req, res) => {
    const b = req.body || {};
    const cur = settings();
    const next = {};
    if (b.center_name !== undefined) {
      const v = clampStr(b.center_name, 60);
      if (!v) throw httpError(400, 'Enter the center name');
      next.center_name = v;
    }
    if (b.grade_max !== undefined) {
      const v = Number(b.grade_max);
      if (![5, 10, 100].includes(v)) throw httpError(400, 'Grading scale must be 5, 10 or 100');
      next.grade_max = v;
    }
    const gmax = next.grade_max ?? cur.grade_max;
    if (b.low_threshold !== undefined || next.grade_max !== undefined) {
      let v = Number(b.low_threshold ?? cur.low_threshold);
      if (!Number.isFinite(v) || v < 0) throw httpError(400, 'Invalid low score threshold');
      if (v >= gmax) v = Math.max(0, Math.round(gmax * 0.6));
      next.low_threshold = v;
    }
    if (b.lottery_max !== undefined) {
      const v = Math.round(Number(b.lottery_max));
      if (!Number.isFinite(v) || v < 10 || v > 999) throw httpError(400, 'Ticket range must be between 10 and 999');
      const top = db.get('SELECT MAX(number) AS m FROM lottery_tickets').m || 0;
      if (v < top) throw httpError(400, `Ticket #${top} already exists — the limit cannot be lower than that`);
      next.lottery_max = v;
    }
    if (b.lottery_spins !== undefined) {
      const v = Math.round(Number(b.lottery_spins));
      if (!Number.isFinite(v) || v < 1 || v > 50) throw httpError(400, 'Number of spins must be between 1 and 50');
      next.lottery_spins = v;
    }
    for (const k of ['notify_absent', 'notify_late', 'notify_low']) if (b[k] !== undefined) next[k] = !!b[k];
    for (const k of ['tpl_absent', 'tpl_late', 'tpl_low']) {
      if (b[k] !== undefined) {
        const v = String(b[k] || '').slice(0, 1000).trim();
        next[k] = v || DEFAULT_SETTINGS[k];
      }
    }
    db.tx(() => { for (const [k, v] of Object.entries(next)) db.setSetting(k, v); });
    res.json(publicSettings());
  });

  // ───────────────────────── O'qituvchilar (direktor) ─────────────────────────
  r.get('/teachers', auth.requireAdmin, (req, res) => {
    res.json(
      db.all(
        `SELECT u.id, u.login, u.name, u.role, u.phone, u.active, u.created_at,
                (SELECT COUNT(*) FROM groups g WHERE g.teacher_id = u.id AND g.archived = 0) AS group_count,
                (SELECT COUNT(*) FROM students s JOIN groups g ON g.id = s.group_id WHERE g.teacher_id = u.id AND g.archived = 0 AND s.archived = 0) AS student_count
           FROM users u ORDER BY u.active DESC, u.role, u.name`,
      ),
    );
  });

  function teacherInput(b, existing) {
    const name = clampStr(b.name ?? existing?.name, 60);
    if (!name) throw httpError(400, 'Enter a name');
    const role = b.role === 'admin' ? 'admin' : b.role === 'teacher' ? 'teacher' : existing?.role || 'teacher';
    const phone = b.phone !== undefined ? (b.phone ? normPhone(b.phone) : null) : existing?.phone ?? null;
    if (b.phone && !phone) throw httpError(400, 'Invalid phone number');
    return { name, role, phone };
  }

  r.post('/teachers', auth.requireAdmin, (req, res) => {
    const b = req.body || {};
    const v = teacherInput(b);
    const login = String(b.login || '').trim().toLowerCase();
    if (!/^[a-z0-9_.-]{2,32}$/.test(login)) throw httpError(400, 'Username must be 2–32 Latin letters or digits');
    if (db.get('SELECT 1 FROM users WHERE login = ?', login)) throw httpError(400, 'This username is already taken');
    if (String(b.password || '').length < 4) throw httpError(400, 'Password must be at least 4 characters');
    const info = db.run('INSERT INTO users(login, pass_hash, name, role, phone) VALUES(?,?,?,?,?)', login, hashPassword(b.password), v.name, v.role, v.phone);
    res.json({ id: Number(info.lastInsertRowid) });
  });

  r.put('/teachers/:id', auth.requireAdmin, (req, res) => {
    const u = db.get('SELECT * FROM users WHERE id = ?', Number(req.params.id));
    if (!u) throw httpError(404, 'User not found');
    const b = req.body || {};
    const v = teacherInput(b, u);
    const active = b.active === undefined ? u.active : b.active ? 1 : 0;
    const admins = db.get("SELECT COUNT(*) AS n FROM users WHERE role = 'admin' AND active = 1").n;
    if (u.role === 'admin' && u.active && (v.role !== 'admin' || !active) && admins <= 1) {
      throw httpError(400, 'At least one active director must remain');
    }
    if (u.id === req.user.id && !active) throw httpError(400, "You can't deactivate yourself");
    let bump = 0;
    if (b.password) {
      if (String(b.password).length < 4) throw httpError(400, 'Password must be at least 4 characters');
      db.run('UPDATE users SET pass_hash = ? WHERE id = ?', hashPassword(b.password), u.id);
      bump = 1;
    }
    if (!active && u.active) bump = 1;
    db.run('UPDATE users SET name=?, role=?, phone=?, active=?, token_version = token_version + ? WHERE id=?', v.name, v.role, v.phone, active, bump, u.id);
    res.json({ ok: true });
  });

  // ───────────────────────── Lotereya (bilet + baraban) ─────────────────────────
  // Qoidalar:
  //  • raqamlar 1..lottery_max, har bir raqam faqat bitta o'quvchida (o'chirilmaguncha);
  //  • bir o'quvchida istalgancha bilet bo'lishi mumkin;
  //  • baraban faqat berilgan biletlar orasidan tanlaydi (kriptografik tasodif, serverda);
  //  • bitta o'yinda o'quvchi faqat BIR marta yutadi — yutgach, qolgan biletlari shu o'yinda hisobga olinmaydi.
  const lotteryMax = () => Math.min(999, Math.max(10, Number(settings().lottery_max) || 100));

  const TICKET_SQL = `SELECT t.id, t.number, t.student_id, t.reason, t.created_at, s.full_name, s.archived,
                             g.id AS group_id, g.name AS group_name, g.hue, u.name AS awarded_by_name
                        FROM lottery_tickets t
                        JOIN students s ON s.id = t.student_id
                        LEFT JOIN groups g ON g.id = s.group_id
                        LEFT JOIN users u ON u.id = t.awarded_by`;

  function drawOut(d) {
    const winners = db.all('SELECT * FROM lottery_winners WHERE draw_id = ? ORDER BY spin_no', d.id);
    return { ...d, winners: winners.map((w) => ({ ...w, given: !!w.given })) };
  }

  /** Shu o'yinda hali yutmagan, faol o'quvchilarning biletlari */
  function eligibleTickets(drawId) {
    return db.all(
      `SELECT t.number, t.student_id, s.full_name, g.name AS group_name, g.hue
         FROM lottery_tickets t
         JOIN students s ON s.id = t.student_id AND s.archived = 0
         LEFT JOIN groups g ON g.id = s.group_id
        WHERE t.student_id NOT IN (SELECT student_id FROM lottery_winners WHERE draw_id = ? AND student_id IS NOT NULL)
        ORDER BY t.number`,
      drawId,
    );
  }

  r.get('/lottery', (req, res) => {
    const tickets = db.all(`${TICKET_SQL} ORDER BY t.number`).map((t) => ({ ...t, archived: !!t.archived }));
    const draws = db.all('SELECT * FROM lottery_draws ORDER BY id DESC LIMIT 24').map(drawOut);
    res.json({ max: lotteryMax(), spins: Number(settings().lottery_spins) || 5, tickets, draws });
  });

  // Bilet berish uchun o'quvchilar ro'yxati (o'qituvchi — faqat o'z guruhlari)
  r.get('/lottery/students', (req, res) => {
    const rows = db.all(
      `SELECT s.id, s.full_name, g.id AS group_id, g.name AS group_name, g.hue,
              (SELECT COUNT(*) FROM lottery_tickets t WHERE t.student_id = s.id) AS tickets
         FROM students s JOIN groups g ON g.id = s.group_id AND g.archived = 0
        WHERE s.archived = 0 ${isAdmin(req) ? '' : 'AND g.teacher_id = ?'}
        ORDER BY s.full_name`,
      ...(isAdmin(req) ? [] : [req.user.id]),
    );
    res.json(rows);
  });

  r.post('/lottery/tickets', (req, res) => {
    const s = studentFor(req, req.body?.student_id);
    if (s.archived) throw httpError(400, 'This student is archived');
    const max = lotteryMax();
    const number = Number(req.body?.number);
    if (!Number.isInteger(number) || number < 1 || number > max) throw httpError(400, `Number must be between 1 and ${max}`);
    const taken = db.get(`${TICKET_SQL} WHERE t.number = ?`, number);
    if (taken) throw httpError(409, `Ticket #${number} is taken: ${taken.full_name}`);
    const info = db.run(
      'INSERT INTO lottery_tickets(number, student_id, reason, awarded_by) VALUES(?,?,?,?)',
      number, s.id, clampStr(req.body?.reason, 120), req.user.id,
    );
    res.json(db.get(`${TICKET_SQL} WHERE t.id = ?`, Number(info.lastInsertRowid)));
  });

  r.delete('/lottery/tickets/:id', (req, res) => {
    const t = db.get('SELECT id, student_id FROM lottery_tickets WHERE id = ?', Number(req.params.id));
    if (!t) throw httpError(404, 'Ticket not found');
    studentFor(req, t.student_id);
    db.run('DELETE FROM lottery_tickets WHERE id = ?', t.id);
    res.json({ ok: true });
  });

  // Yangi mavsum: barcha biletlarni o'chirish (o'yinlar tarixi qoladi)
  r.post('/lottery/reset', auth.requireAdmin, (req, res) => {
    if (db.get("SELECT 1 FROM lottery_draws WHERE status = 'open'")) throw httpError(400, 'Finish the open drum draw first');
    const n = db.get('SELECT COUNT(*) AS n FROM lottery_tickets').n;
    db.run('DELETE FROM lottery_tickets');
    res.json({ deleted: n });
  });

  // Baraban o'yinini boshlash (ochiq o'yin bo'lsa — o'shani davom ettiradi)
  r.post('/lottery/draws', auth.requireAdmin, (req, res) => {
    const open = db.get("SELECT * FROM lottery_draws WHERE status = 'open' ORDER BY id DESC LIMIT 1");
    if (open) return res.json({ draw: drawOut(open), eligible: eligibleTickets(open.id) });
    const spins = Math.min(50, Math.max(1, Math.round(Number(req.body?.spins ?? settings().lottery_spins) || 5)));
    const pool = eligibleTickets(0);
    if (!pool.length) throw httpError(400, 'No tickets have been given out yet');
    const info = db.run('INSERT INTO lottery_draws(spins, pool, by_user) VALUES(?,?,?)', spins, pool.length, req.user.id);
    const draw = db.get('SELECT * FROM lottery_draws WHERE id = ?', Number(info.lastInsertRowid));
    res.json({ draw: drawOut(draw), eligible: pool });
  });

  // Bitta aylantirish: g'olib serverda tanlanadi, natija bazaga yoziladi
  r.post('/lottery/draws/:id/spin', auth.requireAdmin, (req, res) => {
    const out = db.tx(() => {
      const d = db.get('SELECT * FROM lottery_draws WHERE id = ?', Number(req.params.id));
      if (!d) throw httpError(404, 'Draw not found');
      if (d.status !== 'open') throw httpError(400, 'This draw is already finished');
      const done = db.get('SELECT COUNT(*) AS n FROM lottery_winners WHERE draw_id = ?', d.id).n;
      const pool = eligibleTickets(d.id);
      if (!pool.length || done >= d.spins) {
        // aylantirish imkoni qolmagan — o'yinni yopamiz (xato tashlamaymiz: tranzaksiya bekor bo'lib qolmasin)
        db.run("UPDATE lottery_draws SET status = 'done', finished_at = datetime('now') WHERE id = ?", d.id);
        return { winner: null, pool: [], eligible: [], draw: drawOut(db.get('SELECT * FROM lottery_draws WHERE id = ?', d.id)), finished: true };
      }
      const w = pool[crypto.randomInt(pool.length)];
      const spinNo = done + 1;
      db.run(
        'INSERT INTO lottery_winners(draw_id, spin_no, number, student_id, full_name, group_name, hue) VALUES(?,?,?,?,?,?,?)',
        d.id, spinNo, w.number, w.student_id, w.full_name, w.group_name, w.hue,
      );
      const left = pool.filter((t) => t.student_id !== w.student_id);
      const finished = spinNo >= d.spins || !left.length;
      if (finished) db.run("UPDATE lottery_draws SET status = 'done', finished_at = datetime('now') WHERE id = ?", d.id);
      return {
        winner: { ...w, spin_no: spinNo },
        pool: pool.map((t) => t.number), // aylanishdan oldingi barcha ishtirokchi raqamlar (baraban uchun)
        eligible: left,
        draw: drawOut(db.get('SELECT * FROM lottery_draws WHERE id = ?', d.id)),
        finished,
      };
    });
    res.json(out);
  });

  r.post('/lottery/draws/:id/finish', auth.requireAdmin, (req, res) => {
    db.run("UPDATE lottery_draws SET status = 'done', finished_at = datetime('now') WHERE id = ? AND status = 'open'", Number(req.params.id));
    const d = db.get('SELECT * FROM lottery_draws WHERE id = ?', Number(req.params.id));
    if (!d) throw httpError(404, 'Draw not found');
    res.json(drawOut(d));
  });

  r.delete('/lottery/draws/:id', auth.requireAdmin, (req, res) => {
    db.run('DELETE FROM lottery_draws WHERE id = ?', Number(req.params.id));
    res.json({ ok: true });
  });

  // G'olib: sovg'a nomi va "berildi" belgisi
  r.put('/lottery/winners/:id', auth.requireAdmin, (req, res) => {
    const w = db.get('SELECT * FROM lottery_winners WHERE id = ?', Number(req.params.id));
    if (!w) throw httpError(404, 'Winner not found');
    const prize = req.body?.prize !== undefined ? clampStr(req.body.prize, 120) : w.prize;
    const given = req.body?.given !== undefined ? (req.body.given ? 1 : 0) : w.given;
    db.run(
      `UPDATE lottery_winners SET prize = ?, given = ?, given_at = CASE WHEN ? = 1 THEN COALESCE(given_at, datetime('now')) ELSE NULL END WHERE id = ?`,
      prize, given, given, w.id,
    );
    const out = db.get('SELECT * FROM lottery_winners WHERE id = ?', w.id);
    res.json({ ...out, given: !!out.given });
  });

  // ───────────────────────── Xatolar ─────────────────────────
  // ───── To'lovlar (faqat direktor) ─────
  r.get('/payments', auth.requireAdmin, (req, res) => {
    const month = String(req.query.month || todayISO().slice(0, 7));
    if (!MONTH_RE.test(month)) throw httpError(400, 'Invalid month');
    const groups = db.all(
      `SELECT g.id, g.name, g.hue, COALESCE(gp.price, 0) AS price
         FROM groups g LEFT JOIN group_prices gp ON gp.group_id = g.id
        WHERE g.archived = 0 ORDER BY g.name`,
    );
    const students = db.all(
      `SELECT s.id, s.full_name, s.archived, s.group_id, f.kind AS fee_kind, f.amount AS fee_amount, f.note AS fee_note,
              p.amount AS paid, p.paid_at
         FROM students s
         LEFT JOIN student_fees f ON f.student_id = s.id
         LEFT JOIN payments p ON p.student_id = s.id AND p.month = ?
        WHERE s.archived = 0 OR p.id IS NOT NULL
        ORDER BY s.full_name`,
      month,
    );
    res.json(buildMonth(month, groups, students));
  });

  r.put('/payments/:studentId', auth.requireAdmin, (req, res) => {
    const b = req.body || {};
    const month = String(b.month || '');
    if (!MONTH_RE.test(month)) throw httpError(400, 'Invalid month');
    const s = db.get('SELECT id, group_id FROM students WHERE id = ?', Number(req.params.studentId) || 0);
    if (!s) throw httpError(404, 'Student not found');
    const amount = parseSum(b.amount);
    if (Number.isNaN(amount)) throw httpError(400, 'Enter a valid amount');
    if (amount === 0) db.run('DELETE FROM payments WHERE student_id = ? AND month = ?', s.id, month);
    else {
      db.run(
        `INSERT INTO payments(student_id, group_id, month, amount, by_user) VALUES(?, ?, ?, ?, ?)
         ON CONFLICT(student_id, month) DO UPDATE SET amount = excluded.amount, group_id = excluded.group_id,
                                                      by_user = excluded.by_user, paid_at = datetime('now')`,
        s.id, s.group_id, month, amount, req.user.id,
      );
    }
    res.json({ ok: true });
  });

  r.put('/fees/:studentId', auth.requireAdmin, (req, res) => {
    const b = req.body || {};
    const s = db.get('SELECT id FROM students WHERE id = ?', Number(req.params.studentId) || 0);
    if (!s) throw httpError(404, 'Student not found');
    const kind = String(b.kind || 'full');
    if (!['full', 'discount', 'free'].includes(kind)) throw httpError(400, 'Invalid pricing type');
    if (kind === 'full') {
      db.run('DELETE FROM student_fees WHERE student_id = ?', s.id);
      return res.json({ ok: true });
    }
    let amount = null;
    if (kind === 'discount') {
      amount = parseSum(b.amount);
      if (Number.isNaN(amount) || b.amount === undefined || b.amount === null || b.amount === '') throw httpError(400, 'Enter the discounted monthly amount');
    }
    db.run(
      `INSERT INTO student_fees(student_id, kind, amount, note) VALUES(?, ?, ?, ?)
       ON CONFLICT(student_id) DO UPDATE SET kind = excluded.kind, amount = excluded.amount, note = excluded.note, updated_at = datetime('now')`,
      s.id, kind, amount, clampStr(b.note, 120),
    );
    res.json({ ok: true });
  });

  r.put('/group-price/:groupId', auth.requireAdmin, (req, res) => {
    const g = db.get('SELECT id FROM groups WHERE id = ?', Number(req.params.groupId) || 0);
    if (!g) throw httpError(404, 'Group not found');
    if (req.body?.price === undefined) throw httpError(400, 'Enter a price');
    setGroupPrice(req, g.id, req.body.price === '' ? 0 : req.body.price);
    res.json({ ok: true });
  });

  r.use((req, res) => res.status(404).json({ error: 'Not found' }));
  r.use((err, req, res, _next) => {
    const status = err.status || (err.type === 'entity.parse.failed' ? 400 : 500);
    if (status >= 500) console.error(err);
    res.status(status).json({ error: status >= 500 ? 'Something went wrong on the server' : err.message });
  });

  return r;
}
