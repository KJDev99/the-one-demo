// Baza tuzilishi va standart sozlamalar (sof modul — Node serveri ham, brauzerdagi demo ham ishlatadi)

export const SCHEMA = `
CREATE TABLE IF NOT EXISTS users (
  id            INTEGER PRIMARY KEY,
  login         TEXT NOT NULL UNIQUE COLLATE NOCASE,
  pass_hash     TEXT NOT NULL,
  name          TEXT NOT NULL,
  role          TEXT NOT NULL DEFAULT 'teacher' CHECK (role IN ('admin','teacher')),
  phone         TEXT,
  active        INTEGER NOT NULL DEFAULT 1,
  token_version INTEGER NOT NULL DEFAULT 0,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS groups (
  id         INTEGER PRIMARY KEY,
  name       TEXT NOT NULL,
  subject    TEXT,
  level      TEXT,
  teacher_id INTEGER REFERENCES users(id),
  days       TEXT NOT NULL DEFAULT '',
  time       TEXT,
  duration   INTEGER NOT NULL DEFAULT 90,
  room       TEXT,
  hue        INTEGER NOT NULL DEFAULT 75,
  archived   INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS students (
  id              INTEGER PRIMARY KEY,
  full_name       TEXT NOT NULL,
  phone           TEXT,
  parent_name     TEXT,
  parent_relation TEXT,
  parent_phone    TEXT,
  parent2_phone   TEXT,
  note            TEXT,
  group_id        INTEGER REFERENCES groups(id),
  invite_code     TEXT UNIQUE,
  archived        INTEGER NOT NULL DEFAULT 0,
  joined_at       TEXT NOT NULL DEFAULT (date('now')),
  created_at      TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_students_group  ON students(group_id);
CREATE INDEX IF NOT EXISTS idx_students_pphone ON students(parent_phone);
CREATE INDEX IF NOT EXISTS idx_students_pphone2 ON students(parent2_phone);

CREATE TABLE IF NOT EXISTS attendance (
  group_id   INTEGER NOT NULL,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  date       TEXT NOT NULL,
  status     TEXT NOT NULL CHECK (status IN ('present','late','absent','excused')),
  marked_by  INTEGER,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (group_id, student_id, date)
);
CREATE INDEX IF NOT EXISTS idx_att_student ON attendance(student_id, date);

CREATE TABLE IF NOT EXISTS grades (
  group_id   INTEGER NOT NULL,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  date       TEXT NOT NULL,
  score      REAL NOT NULL,
  max_score  REAL NOT NULL,
  note       TEXT,
  marked_by  INTEGER,
  updated_at TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (group_id, student_id, date)
);
CREATE INDEX IF NOT EXISTS idx_grades_student ON grades(student_id, date);

CREATE TABLE IF NOT EXISTS transfers (
  id            INTEGER PRIMARY KEY,
  student_id    INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  from_group_id INTEGER,
  to_group_id   INTEGER NOT NULL,
  reason        TEXT,
  by_user       INTEGER,
  created_at    TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE TABLE IF NOT EXISTS parent_links (
  phone       TEXT NOT NULL,
  chat_id     INTEGER NOT NULL,
  tg_name     TEXT,
  tg_username TEXT,
  active      INTEGER NOT NULL DEFAULT 1,
  linked_at   TEXT NOT NULL DEFAULT (datetime('now')),
  PRIMARY KEY (phone, chat_id)
);

CREATE TABLE IF NOT EXISTS notifications (
  id          INTEGER PRIMARY KEY,
  dedupe_key  TEXT UNIQUE,
  student_id  INTEGER REFERENCES students(id) ON DELETE CASCADE,
  group_id    INTEGER,
  type        TEXT NOT NULL,
  date        TEXT,
  text        TEXT NOT NULL,
  status      TEXT NOT NULL,
  error       TEXT,
  sent_count  INTEGER NOT NULL DEFAULT 0,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  updated_at  TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_notif_created ON notifications(created_at);

-- Lotereya: o'quvchilar yaxshi ishlagani uchun oladigan biletlar (1..lottery_max, har raqam bitta)
CREATE TABLE IF NOT EXISTS lottery_tickets (
  id         INTEGER PRIMARY KEY,
  number     INTEGER NOT NULL UNIQUE,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  reason     TEXT,
  awarded_by INTEGER,
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE INDEX IF NOT EXISTS idx_lt_student ON lottery_tickets(student_id);

-- Baraban o'yinlari (odatda oy oxirida)
CREATE TABLE IF NOT EXISTS lottery_draws (
  id          INTEGER PRIMARY KEY,
  spins       INTEGER NOT NULL,
  pool        INTEGER NOT NULL DEFAULT 0,
  status      TEXT NOT NULL DEFAULT 'open' CHECK (status IN ('open','done')),
  by_user     INTEGER,
  created_at  TEXT NOT NULL DEFAULT (datetime('now')),
  finished_at TEXT
);

-- G'oliblar: ism va guruh nusxasi saqlanadi (biletlar o'chirilsa ham tarix qoladi)
CREATE TABLE IF NOT EXISTS lottery_winners (
  id         INTEGER PRIMARY KEY,
  draw_id    INTEGER NOT NULL REFERENCES lottery_draws(id) ON DELETE CASCADE,
  spin_no    INTEGER NOT NULL,
  number     INTEGER NOT NULL,
  student_id INTEGER REFERENCES students(id) ON DELETE SET NULL,
  full_name  TEXT NOT NULL,
  group_name TEXT,
  hue        INTEGER,
  prize      TEXT,
  given      INTEGER NOT NULL DEFAULT 0,
  given_at   TEXT,
  created_at TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (draw_id, spin_no),
  UNIQUE (draw_id, student_id)
);

-- To'lovlar (faqat direktor ko'radi): guruh narxi, maxsus narx (chegirma/bepul), oylik to'lovlar
CREATE TABLE IF NOT EXISTS group_prices (
  group_id   INTEGER PRIMARY KEY REFERENCES groups(id) ON DELETE CASCADE,
  price      INTEGER NOT NULL DEFAULT 0 CHECK (price >= 0),
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS student_fees (
  student_id INTEGER PRIMARY KEY REFERENCES students(id) ON DELETE CASCADE,
  kind       TEXT NOT NULL CHECK (kind IN ('discount','free')),
  amount     INTEGER CHECK (amount IS NULL OR amount >= 0),
  note       TEXT,
  updated_at TEXT NOT NULL DEFAULT (datetime('now'))
);
CREATE TABLE IF NOT EXISTS payments (
  id         INTEGER PRIMARY KEY,
  student_id INTEGER NOT NULL REFERENCES students(id) ON DELETE CASCADE,
  group_id   INTEGER,
  month      TEXT NOT NULL,
  amount     INTEGER NOT NULL CHECK (amount > 0),
  note       TEXT,
  by_user    INTEGER,
  paid_at    TEXT NOT NULL DEFAULT (datetime('now')),
  UNIQUE (student_id, month)
);
CREATE INDEX IF NOT EXISTS idx_pay_month ON payments(month);

CREATE TABLE IF NOT EXISTS settings (
  key   TEXT PRIMARY KEY,
  value TEXT NOT NULL
);
`;

export const DEFAULT_SETTINGS = {
  center_name: 'The-One',
  grade_max: 100,
  low_threshold: 60,
  notify_absent: true,
  notify_late: false,
  notify_low: true,
  lottery_max: 100,
  lottery_spins: 5,
  tpl_absent:
    "🔴 *Davomat*\n\nHurmatli ota-ona! Farzandingiz *{name}* {date} kuni *{group}* guruhidagi darsga kelmadi.\n\n_{center} o'quv markazi_",
  tpl_late:
    "🟡 *Davomat*\n\nHurmatli ota-ona! Farzandingiz *{name}* {date} kuni *{group}* guruhidagi darsga kechikib keldi.\n\n_{center} o'quv markazi_",
  tpl_low:
    "📉 *Baho*\n\nHurmatli ota-ona! Farzandingiz *{name}* {date} kuni *{group}* darsida *{score}* ball oldi ({max} balldan).{note}\n\n_{center} o'quv markazi_",
};
