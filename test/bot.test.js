// Telegram bot va xabarnomalar mantig'i testlari (haqiqiy Telegram'ga so'rov yuborilmaydi).
// Ishga tushirish: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { openDb } from '../server/db.js';
import { createBot } from '../server/telegram.js';
import { createNotifier } from '../server/notify.js';
import { todayISO, addDays, renderTemplate } from '../server/util.js';

function setup() {
  const db = openDb(':memory:');
  const calls = [];
  let failNext = null;
  const fetchImpl = async (url, opts) => {
    const method = url.split('/').pop();
    const body = JSON.parse(opts.body || '{}');
    calls.push({ method, body });
    if (failNext) {
      const f = failNext;
      failNext = null;
      return { json: async () => ({ ok: false, error_code: f.code, description: f.description }) };
    }
    if (method === 'getMe') return { json: async () => ({ ok: true, result: { username: 'test_bot' } }) };
    return { json: async () => ({ ok: true, result: {} }) };
  };
  const getSettings = () => db.getSettings();
  const bot = createBot({ token: 'TEST', db, getSettings, fetchImpl, log: { log() {}, warn() {} } });
  const notifier = createNotifier({ db, bot, getSettings });
  db.run("INSERT INTO users(login, pass_hash, name, role) VALUES('t', 'x', 'Ustoz', 'teacher')");
  db.run("INSERT INTO groups(name, days, time, teacher_id) VALUES('General English', '1,3,5', '14:00', 1)");
  const add = (name, parent, code) =>
    Number(db.run('INSERT INTO students(full_name, parent_phone, group_id, invite_code) VALUES(?,?,1,?)', name, parent, code).lastInsertRowid);
  const ali = add('Ali Valiyev', '998901112233', 'codeAli');
  const vali = add('Vali Aliyev', '998901112233', 'codeVali'); // bir ota-ona, ikki farzand
  const sara = add('Sara Karimova', null, 'codeSara');
  return { db, calls, bot, notifier, ids: { ali, vali, sara }, failNextWith: (f) => { failNext = f; } };
}

const msg = (chatId, extra) => ({ update_id: 1, message: { chat: { id: chatId, type: 'private' }, from: { id: chatId, first_name: 'Ota' }, ...extra } });
const sent = (calls) => calls.filter((c) => c.method === 'sendMessage');

test("/start — kontakt so'raydi", async () => {
  const { bot, calls } = setup();
  await bot.handleUpdate(msg(100, { text: '/start' }));
  const s = sent(calls);
  assert.equal(s.length, 1);
  assert.equal(s[0].body.reply_markup.keyboard[0][0].request_contact, true);
});

test("o'z raqamini yuborsa — barcha farzandlariga ulanadi", async () => {
  const { bot, calls, db } = setup();
  await bot.handleUpdate(msg(100, { contact: { phone_number: '+998 90 111 22 33', user_id: 100 } }));
  const link = db.get('SELECT * FROM parent_links WHERE chat_id = 100');
  assert.equal(link.phone, '998901112233');
  const text = sent(calls)[0].body.text;
  assert.match(text, /Ali Valiyev/);
  assert.match(text, /Vali Aliyev/);
});

test("boshqa odamning kontakti qabul qilinmaydi", async () => {
  const { bot, db } = setup();
  await bot.handleUpdate(msg(100, { contact: { phone_number: '998901112233', user_id: 555 } }));
  assert.equal(db.get('SELECT COUNT(*) AS n FROM parent_links').n, 0);
});

test("bazada yo'q raqam — ulanmaydi", async () => {
  const { bot, db, calls } = setup();
  await bot.handleUpdate(msg(100, { contact: { phone_number: '998977777777', user_id: 100 } }));
  assert.equal(db.get('SELECT COUNT(*) AS n FROM parent_links').n, 0);
  assert.match(sent(calls)[0].body.text, /bazada topilmadi/);
});

test('shaxsiy havola (raqami bor) — darhol ulanadi', async () => {
  const { bot, db } = setup();
  await bot.handleUpdate(msg(200, { text: '/start codeAli' }));
  assert.equal(db.get('SELECT phone FROM parent_links WHERE chat_id = 200').phone, '998901112233');
});

test("shaxsiy havola (raqami yo'q) — kontakt so'raydi va o'quvchiga raqamni yozadi", async () => {
  const { bot, db, ids } = setup();
  await bot.handleUpdate(msg(300, { text: '/start codeSara' }));
  assert.equal(db.get('SELECT COUNT(*) AS n FROM parent_links').n, 0);
  await bot.handleUpdate(msg(300, { contact: { phone_number: '998935554433', user_id: 300 } }));
  assert.equal(db.get('SELECT parent_phone FROM students WHERE id = ?', ids.sara).parent_phone, '998935554433');
  assert.equal(db.get('SELECT phone FROM parent_links WHERE chat_id = 300').phone, '998935554433');
});

test("kelmadi → ota-onaga xabar, qayta saqlansa takrorlanmaydi", async () => {
  const { bot, notifier, db, calls, ids } = setup();
  await bot.handleUpdate(msg(100, { contact: { phone_number: '998901112233', user_id: 100 } }));
  calls.length = 0;
  const group = db.get('SELECT * FROM groups WHERE id = 1');
  const today = todayISO();
  const r1 = await notifier.onAttendance(group, today, [{ student_id: ids.ali, status: 'absent' }, { student_id: ids.vali, status: 'present' }]);
  assert.equal(r1.sent, 1);
  assert.equal(sent(calls).length, 1);
  assert.match(sent(calls)[0].body.text, /<b>Ali Valiyev<\/b>/);
  assert.match(sent(calls)[0].body.text, /<b>General English<\/b> guruhidagi darsga kelmadi/);
  const r2 = await notifier.onAttendance(group, today, [{ student_id: ids.ali, status: 'absent' }]);
  assert.equal(r2.skipped, 1);
  assert.equal(sent(calls).length, 1);
});

test("kechikdi — standart sozlamada xabar yuborilmaydi", async () => {
  const { bot, notifier, db, calls, ids } = setup();
  await bot.handleUpdate(msg(100, { contact: { phone_number: '998901112233', user_id: 100 } }));
  calls.length = 0;
  const r = await notifier.onAttendance(db.get('SELECT * FROM groups'), todayISO(), [{ student_id: ids.ali, status: 'late' }]);
  assert.equal(sent(calls).length, 0);
  assert.equal(r.sent, 0);
});

test('ota-ona ulanmagan — "no_link" sifatida tarixga yoziladi', async () => {
  const { notifier, db, ids } = setup();
  const r = await notifier.onAttendance(db.get('SELECT * FROM groups'), todayISO(), [{ student_id: ids.sara, status: 'absent' }]);
  assert.equal(r.no_link, 1);
  assert.equal(db.get('SELECT status FROM notifications').status, 'no_link');
});

test("past baho (100 ballik, ≤60) → xabar; yuqori baho → yo'q; eski sana → yo'q", async () => {
  const { bot, notifier, db, calls, ids } = setup();
  await bot.handleUpdate(msg(100, { contact: { phone_number: '998901112233', user_id: 100 } }));
  calls.length = 0;
  const g = db.get('SELECT * FROM groups');
  await notifier.onGrades(g, todayISO(), [{ student_id: ids.ali, score: 55, max_score: 100, note: 'Uy vazifasi yo\'q' }, { student_id: ids.vali, score: 85, max_score: 100 }]);
  assert.equal(sent(calls).length, 1);
  assert.match(sent(calls)[0].body.text, /<b>55<\/b> ball oldi \(100 balldan\)/);
  assert.match(sent(calls)[0].body.text, /Izoh: Uy vazifasi yo'q/);
  const old = await notifier.onGrades(g, addDays(todayISO(), -5), [{ student_id: ids.vali, score: 10, max_score: 100 }]);
  assert.equal(old.stale, true);
  assert.equal(sent(calls).length, 1);
});

test('bot bloklangan (403) — ulanish o\'chiriladi', async () => {
  const { bot, notifier, db, ids, failNextWith } = setup();
  await bot.handleUpdate(msg(100, { contact: { phone_number: '998901112233', user_id: 100 } }));
  failNextWith({ code: 403, description: 'Forbidden: bot was blocked by the user' });
  const r = await notifier.onAttendance(db.get('SELECT * FROM groups'), todayISO(), [{ student_id: ids.ali, status: 'absent' }]);
  assert.equal(r.failed, 1);
  assert.equal(db.get('SELECT active FROM parent_links WHERE chat_id = 100').active, 0);
});

test('/stop — xabarnomalar o\'chadi', async () => {
  const { bot, db } = setup();
  await bot.handleUpdate(msg(100, { contact: { phone_number: '998901112233', user_id: 100 } }));
  await bot.handleUpdate(msg(100, { text: '/stop' }));
  assert.equal(db.get('SELECT active FROM parent_links WHERE chat_id = 100').active, 0);
});

test('shablon: ism ichidagi HTML ekranlanadi', () => {
  const out = renderTemplate('*{name}* — _{center}_', { name: '<script>x</script>', center: 'The-One' });
  assert.equal(out, '<b>&lt;script&gt;x&lt;/script&gt;</b> — <i>The-One</i>');
});

test('shablon: eski (o\'zbekcha) o\'rinbosarlar ham ishlaydi', () => {
  const out = renderTemplate('{ism} {guruh} {ball}/{max}{izoh} — {markaz}', { name: 'Ali', group: 'G1', score: '2', max: '5', note: '', center: 'The-One' });
  assert.equal(out, 'Ali G1 2/5 — The-One');
});

test("/haqida, «Farzandlarim» tugmasi va doimiy menyu", async () => {
  const { bot, calls } = setup();
  await bot.handleUpdate(msg(100, { text: '/haqida' }));
  assert.match(sent(calls)[0].body.text, /Imkoniyatlar/);
  assert.equal(sent(calls)[0].body.reply_markup.keyboard[0][0].request_contact, true); // hali ulanmagan
  await bot.handleUpdate(msg(100, { text: '👨‍👩‍👧 Farzandlarim' }));
  assert.match(sent(calls)[1].body.text, /ulanmagansiz/);
  await bot.handleUpdate(msg(100, { contact: { phone_number: '998901112233', user_id: 100 } }));
  assert.equal(sent(calls)[2].body.reply_markup.keyboard[0][0].text, '👨‍👩‍👧 Farzandlarim'); // ulangach — menyu
  await bot.handleUpdate(msg(100, { text: '/farzandlarim@test_bot' }));
  assert.match(sent(calls)[3].body.text, /Ali Valiyev[\s\S]*Vali Aliyev/);
  await bot.handleUpdate(msg(100, { text: 'ℹ️ Bot haqida' }));
  assert.match(sent(calls)[4].body.text, /Imkoniyatlar/);
});

test("o'qituvchi xabari — matn HTML'dan tozalanadi", async () => {
  const { T } = await import('../server/bot-texts.js');
  const html = T.teacherMessage({ text: 'Ertaga <b>dars</b> yo\'q & tamom', student: 'Ali', group: 'GE', teacher: 'Marjona', center: 'The-One' });
  assert.match(html, /Ertaga &lt;b&gt;dars&lt;\/b&gt; yo'q &amp; tamom/);
  assert.match(html, /Farzandingiz: <b>Ali<\/b> · GE/);
});
