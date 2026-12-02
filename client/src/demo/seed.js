// Demo uchun soxta (to'qima) ma'lumotlar. Barcha ismlar va raqamlar o'ylab topilgan.
// Sanalar bugungi kunga nisbatan yaratiladi — demo har doim "jonli" ko'rinadi.
import { addDays, fmtDate, isoWeekday, renderTemplate, todayISO } from '../../../server/util.js';
import { DEFAULT_SETTINGS } from '../../../server/schema.js';
import { hashPassword } from './shims/auth.js';

// Bir xil natija beruvchi tasodifiy sonlar (mulberry32)
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const FIRST_M = ['Azizbek', 'Javohir', 'Sardor', 'Jasur', 'Otabek', 'Bekzod', 'Shohruh', 'Islom', 'Doniyor', 'Timur', 'Amir', 'Behruz', 'Sanjar', 'Muhammad', 'Abdulloh', 'Ulug\'bek', 'Firdavs', 'Asilbek'];
const FIRST_F = ['Madina', 'Malika', 'Sevara', 'Nilufar', 'Zarina', 'Dilnoza', 'Kamola', 'Mohinur', 'Sabina', 'Laylo', 'Shahzoda', 'Gulnoza', 'Munisa', 'Ruxshona', 'Asal', 'Durdona', 'Mubina', 'Hilola'];
const LAST = ['Karimov', 'Yusupov', 'Rahimov', 'Aliyev', 'Ergashev', 'Toshmatov', 'Umarov', 'Saidov', 'Qodirov', 'Nazarov', 'Ismoilov', 'Xolmatov', 'Mirzayev', 'Sobirov', 'Abdullayev', 'Raximov', 'Tursunov', 'Jo\'rayev', 'Hamidov', 'Fayzullayev'];

const GROUPS = [
  { name: 'General English A1', level: 'Beginner', days: '1,3,5', time: '09:00', duration: 90, hue: 75, teacher: 1, price: 450000, size: 9 },
  { name: 'IELTS 6.5+', level: 'Upper-Intermediate', days: '2,4,6', time: '14:00', duration: 120, hue: 262, teacher: 1, price: 750000, size: 8 },
  { name: 'Kids English', level: 'Kids', days: '1,3,5', time: '15:30', duration: 60, hue: 188, teacher: 2, price: 350000, size: 10 },
  { name: 'Pre-Intermediate B1', level: 'Pre-Intermediate', days: '2,4,6', time: '17:00', duration: 90, hue: 338, teacher: 3, price: 500000, size: 9 },
  { name: 'Speaking Club', level: 'Intermediate', days: '6,7', time: '11:00', duration: 90, hue: 28, teacher: 3, price: 300000, size: 7 },
];

export function seedDemo(db) {
  const r = rng(20261203);
  const pick = (arr) => arr[Math.floor(r() * arr.length)];
  const today = todayISO();
  const month = today.slice(0, 7);
  const prevMonth = (() => { const [y, m] = month.split('-').map(Number); return m === 1 ? `${y - 1}-12` : `${y}-${String(m - 1).padStart(2, '0')}`; })();
  const S = db.getSettings();

  db.exec('BEGIN');
  try {
    // ── O'qituvchilar (1 — direktor)
    db.run("INSERT INTO users(login, pass_hash, name, role, phone) VALUES('demo', ?, 'Dilnoza Rahimova', 'admin', '998901234567')", hashPassword('demo'));
    db.run("INSERT INTO users(login, pass_hash, name, role, phone) VALUES('aziz', ?, 'Aziz Karimov', 'teacher', '998935551122')", hashPassword('demo'));
    db.run("INSERT INTO users(login, pass_hash, name, role, phone) VALUES('malika', ?, 'Malika Yusupova', 'teacher', '998977773344')", hashPassword('demo'));
    db.setSetting('center_name', 'The-One');

    // ── Guruhlar va narxlar
    const groups = GROUPS.map((g, i) => {
      const id = Number(db.run(
        'INSERT INTO groups(name, level, days, time, duration, hue, teacher_id, created_at) VALUES(?,?,?,?,?,?,?,?)',
        g.name, g.level, g.days, g.time, g.duration, g.hue, g.teacher, `${addDays(today, -120 + i * 7)} 09:00:00`,
      ).lastInsertRowid);
      db.run('INSERT INTO group_prices(group_id, price) VALUES(?, ?)', id, g.price);
      return { ...g, id };
    });

    // ── O'quvchilar
    const used = new Set();
    const students = [];
    let chat = 7100000;
    for (const g of groups) {
      for (let k = 0; k < g.size; k++) {
        let name;
        do {
          const female = r() < 0.5;
          const last = pick(LAST);
          name = `${female ? pick(FIRST_F) : pick(FIRST_M)} ${female ? last + 'a' : last}`;
        } while (used.has(name));
        used.add(name);
        const parentPhone = `99890${String(1000000 + Math.floor(r() * 8999999)).slice(0, 7)}`;
        const rel = pick(['ona', 'ota', 'ona', 'ona']);
        const parentName = `${rel === 'ota' ? pick(FIRST_M) : pick(FIRST_F)} ${name.split(' ')[1]}`;
        const id = Number(db.run(
          `INSERT INTO students(full_name, phone, parent_name, parent_relation, parent_phone, group_id, invite_code, joined_at)
           VALUES(?,?,?,?,?,?,?,?)`,
          name, r() < 0.6 ? `99893${String(1000000 + Math.floor(r() * 8999999)).slice(0, 7)}` : null, parentName, rel, parentPhone,
          g.id, `demo${g.id}x${k}`, addDays(today, -Math.floor(20 + r() * 150)),
        ).lastInsertRowid);
        // ~75% ota-onalar botga ulangan
        if (r() < 0.75) db.run('INSERT INTO parent_links(phone, chat_id, tg_name) VALUES(?,?,?)', parentPhone, chat++, parentName);
        students.push({ id, name, group: g, parentPhone });
      }
    }

    // ── Davomat va baholar (oxirgi 6 hafta, dars kunlari bo'yicha)
    const notes = ['Uy vazifasi bajarilmagan', 'Darsda faol emas', 'Testda xatolar ko\'p', null, null];
    const lowNotes = [];
    for (const g of groups) {
      const days = g.days.split(',').map(Number);
      const mine = students.filter((s) => s.group.id === g.id);
      for (let d = 42; d >= 0; d--) {
        const date = addDays(today, -d);
        if (!days.includes(isoWeekday(date))) continue;
        if (d === 0 && g.time > '12:00') continue; // bugungi kechki darslar hali belgilanmagan
        for (const s of mine) {
          const x = r();
          const status = x < 0.84 ? 'present' : x < 0.9 ? 'late' : x < 0.96 ? 'absent' : 'excused';
          db.run('INSERT INTO attendance(group_id, student_id, date, status, marked_by) VALUES(?,?,?,?,?)', g.id, s.id, date, status, g.teacher);
          if ((status === 'present' || status === 'late') && r() < 0.45) {
            const score = Math.max(35, Math.min(100, Math.round(78 + (r() + r() + r() - 1.5) * 30)));
            const note = score <= 60 ? pick(notes) : null;
            db.run('INSERT INTO grades(group_id, student_id, date, score, max_score, note, marked_by) VALUES(?,?,?,?,100,?,?)', g.id, s.id, date, score, note, g.teacher);
            if (score <= 60 && d <= 14) lowNotes.push({ s, g, date, score, note });
          }
          if (status === 'absent' && d <= 14) lowNotes.push({ s, g, date, absent: true });
        }
      }
    }

    // ── Ota-onalarga yuborilgan xabarlar tarixi
    const linked = new Set(db.all('SELECT phone FROM parent_links').map((x) => x.phone));
    let n = 0;
    for (const e of lowNotes.sort((a, b) => a.date.localeCompare(b.date))) {
      const vars = { name: e.s.name, group: e.g.name, date: fmtDate(e.date), center: S.center_name || 'The-One' };
      const text = e.absent
        ? renderTemplate(S.tpl_absent || DEFAULT_SETTINGS.tpl_absent, vars)
        : renderTemplate(S.tpl_low || DEFAULT_SETTINGS.tpl_low, { ...vars, score: String(e.score), max: '100', note: e.note ? `\nIzoh: ${e.note}` : '' });
      const ok = linked.has(e.s.parentPhone);
      const at = `${e.date} ${String(10 + (n % 8)).padStart(2, '0')}:${String((n * 7) % 60).padStart(2, '0')}:00`;
      db.run(
        `INSERT INTO notifications(dedupe_key, student_id, group_id, type, date, text, status, sent_count, created_at, updated_at)
         VALUES(?,?,?,?,?,?,?,?,?,?)`,
        `demo:${n++}`, e.s.id, e.g.id, e.absent ? 'absent' : 'low_grade', e.date, text, ok ? 'sent' : 'no_link', ok ? 1 : 0, at, at,
      );
    }

    // ── To'lovlar: chegirma va bepul o'quvchilar, o'tgan va joriy oy
    const disc = [students[2], students[13], students[30]];
    const free = [students[7], students[25]];
    for (const s of disc) db.run("INSERT INTO student_fees(student_id, kind, amount, note) VALUES(?, 'discount', ?, ?)", s.id, Math.round(s.group.price * 0.7 / 10000) * 10000, pick(['Aka-uka chegirmasi', 'Olimpiada g\'olibi', 'Ijtimoiy chegirma']));
    for (const s of free) db.run("INSERT INTO student_fees(student_id, kind, note) VALUES(?, 'free', ?)", s.id, pick(['Grant asosida', 'Xodim farzandi']));
    const dueOf = (s) => (free.includes(s) ? 0 : disc.includes(s) ? Math.round(s.group.price * 0.7 / 10000) * 10000 : s.group.price);
    for (const s of students) {
      const due = dueOf(s);
      if (!due) continue;
      if (r() < 0.94) db.run('INSERT INTO payments(student_id, group_id, month, amount, by_user, paid_at) VALUES(?,?,?,?,1,?)', s.id, s.group.id, prevMonth, due, `${prevMonth}-0${1 + Math.floor(r() * 8)} 12:00:00`);
      const x = r();
      if (x < 0.6) db.run('INSERT INTO payments(student_id, group_id, month, amount, by_user, paid_at) VALUES(?,?,?,?,1,?)', s.id, s.group.id, month, due, `${today} 10:00:00`);
      else if (x < 0.7) db.run('INSERT INTO payments(student_id, group_id, month, amount, by_user, paid_at) VALUES(?,?,?,?,1,?)', s.id, s.group.id, month, Math.round(due / 2 / 10000) * 10000, `${today} 10:00:00`);
    }

    // ── Lotereya: biletlar va o'tgan oy o'yini
    const numbers = new Set();
    for (const s of students) {
      const k = r() < 0.55 ? 1 + Math.floor(r() * 3) : 0;
      for (let i = 0; i < k; i++) {
        let num;
        do num = 1 + Math.floor(r() * 100); while (numbers.has(num));
        numbers.add(num);
        db.run('INSERT INTO lottery_tickets(number, student_id, reason, awarded_by, created_at) VALUES(?,?,?,?,?)', num, s.id,
          pick(['Haftaning eng faoli', 'Testdan a\'lo baho', 'Uy vazifalari a\'lo', 'Darsda eng faol']), s.group.teacher, `${addDays(today, -Math.floor(r() * 28))} 12:00:00`);
      }
    }
    const drawAt = `${prevMonth}-28 16:00:00`;
    const drawId = Number(db.run("INSERT INTO lottery_draws(spins, pool, status, by_user, created_at, finished_at) VALUES(5, 38, 'done', 1, ?, ?)", drawAt, drawAt).lastInsertRowid);
    const prizes = ['Kitob «Oxford Grammar»', 'Simsiz quloqchin', 'Kino chiptasi', 'Shirinliklar to\'plami', '1 oylik chegirma'];
    const winners = [...students].sort(() => r() - 0.5).slice(0, 5);
    winners.forEach((s, i) => db.run(
      'INSERT INTO lottery_winners(draw_id, spin_no, number, student_id, full_name, group_name, hue, prize, given, given_at) VALUES(?,?,?,?,?,?,?,?,1,?)',
      drawId, i + 1, 1 + Math.floor(r() * 100), s.id, s.name, s.group.name, s.group.hue, prizes[i], drawAt,
    ));

    // ── Ko'chirishlar tarixi
    for (const [s, to, days] of [[students[4], groups[1], 18], [students[20], groups[4], 9], [students[33], groups[3], 3]]) {
      db.run('INSERT INTO transfers(student_id, from_group_id, to_group_id, reason, by_user, created_at) VALUES(?,?,?,?,1,?)',
        s.id, s.group.id === to.id ? groups[0].id : groups[(groups.indexOf(to) + 2) % groups.length].id, s.group.id, pick(['Darajasi oshdi', 'Vaqt mos kelmadi', 'Ota-ona iltimosi']), `${addDays(today, -days)} 11:00:00`);
    }
    db.exec('COMMIT');
  } catch (e) {
    db.exec('ROLLBACK');
    throw e;
  }
}
