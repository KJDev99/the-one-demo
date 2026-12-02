// Telegram bot matnlari (ota-onalar uchun — O'ZBEK tilida).
// MUHIM: supabase/functions/_shared/bot-texts.ts bilan BIR XIL bo'lishi kerak (Express va Supabase versiyalari).
import { escHtml } from './util.js';

export const BTN_CONTACT = '📱 Telefon raqamni yuborish';
export const BTN_KIDS = '👨‍👩‍👧 Farzandlarim';
export const BTN_ABOUT = 'ℹ️ Bot haqida';

/** Ulanmagan ota-ona: raqam yuborish tugmasi */
export const CONTACT_KB = {
  keyboard: [[{ text: BTN_CONTACT, request_contact: true }], [{ text: BTN_ABOUT }]],
  resize_keyboard: true,
  is_persistent: true,
};
/** Ulangan ota-ona: doimiy menyu */
export const MAIN_KB = {
  keyboard: [[{ text: BTN_KIDS }, { text: BTN_ABOUT }]],
  resize_keyboard: true,
  is_persistent: true,
};
export const REMOVE_KB = { remove_keyboard: true };

/** Bot menyusidagi buyruqlar (setMyCommands) */
export const COMMANDS = [
  { command: 'start', description: 'Botni ishga tushirish va ulanish' },
  { command: 'farzandlarim', description: 'Ulangan farzandlarim' },
  { command: 'haqida', description: 'Bot haqida va imkoniyatlari' },
  { command: 'stop', description: "Xabarnomalarni o'chirish" },
];

const kidList = (kids) =>
  kids.map((k) => `• <b>${escHtml(k.full_name)}</b>${k.group_name ? ` — ${escHtml(k.group_name)}` : ''}`).join('\n');
const sign = (center) => `<i>${escHtml(center)} o'quv markazi</i>`;

export const T = {
  welcome: (center) =>
    `👋 <b>Assalomu alaykum!</b>\n\n<b>${escHtml(center)} o'quv markazi</b>ning rasmiy botiga xush kelibsiz.\n\n` +
    `Bu yerda farzandingiz haqidagi muhim xabarlarni darhol olasiz:\n` +
    `🔴 darsga kelmasa yoki kechiksa\n📉 past baho olsa\n✉️ o'qituvchidan e'lon va xabarlar\n\n` +
    `Ulanish uchun pastdagi <b>«${BTN_CONTACT}»</b> tugmasini bosing 👇`,

  inviteWelcome: (name) =>
    `👋 <b>Assalomu alaykum!</b>\n\n<b>${escHtml(name)}</b>ning ota-onasi sifatida ulanish uchun pastdagi tugma orqali telefon raqamingizni yuboring 👇`,

  linked: (kids, center) =>
    `✅ <b>Muvaffaqiyatli ulandingiz!</b>\n\n👨‍👩‍👧 Farzandingiz:\n${kidList(kids)}\n\n` +
    `Endi darsga kelmasa, kechiksa yoki past baho olsa — shu yerga darhol xabar beramiz.\n\n${sign(center)}`,

  already: (kids) => `✅ Siz allaqachon ulangansiz.\n\n👨‍👩‍👧 Farzandingiz:\n${kidList(kids)}`,

  kids: (kids) =>
    `👨‍👩‍👧 <b>Farzandlaringiz</b>\n\n${kidList(kids)}\n\nXabarnomalar yoqilgan ✅\nO'chirish: /stop`,

  about: (center) =>
    `ℹ️ <b>${escHtml(center)} o'quv markazi boti</b>\n\n` +
    `Bu bot ota-onalarni farzandining o'qishidan doimo xabardor qilib turadi.\n\n` +
    `<b>Imkoniyatlar</b>\n` +
    `🔴 <b>Davomat</b> — farzandingiz darsga kelmasa yoki kechiksa, darhol xabar\n` +
    `📉 <b>Baholar</b> — past ball olsa, ball va o'qituvchi izohi bilan xabar\n` +
    `✉️ <b>E'lonlar</b> — o'qituvchidan shaxsiy xabarlar: dars vaqti, uy vazifasi, majlislar\n` +
    `🔒 <b>Xavfsiz</b> — faqat o'z farzandingiz haqidagi ma'lumotlar keladi\n\n` +
    `<b>Qanday ulanadi?</b>\n` +
    `«${BTN_CONTACT}» tugmasini bosing — raqamingiz farzandingiz ma'lumotlaridagi raqam bilan mos kelsa, darhol ulanasiz.\n\n` +
    `<b>Buyruqlar</b>\n/start — ulanish\n/farzandlarim — ulangan farzandlar\n/haqida — bot haqida\n/stop — xabarnomalarni o'chirish\n\n` +
    `<i>Savollar bo'lsa, o'qituvchingizga murojaat qiling.</i>`,

  notOwnPhone: "Iltimos, <b>o'zingizning</b> raqamingizni pastdagi tugma orqali yuboring 👇",
  badPhone: "Raqamni aniqlab bo'lmadi. Qaytadan urinib ko'ring.",
  notFound: (phone) =>
    `😕 <b>${escHtml(phone)}</b> raqami bazada topilmadi.\n\n` +
    `Farzandingiz ma'lumotlarida qaysi raqam yozilganini o'qituvchidan so'rang yoki undan <b>shaxsiy havola</b> oling.`,
  notLinkedKids: `Siz hali ulanmagansiz.\n\nUlanish uchun pastdagi tugma orqali telefon raqamingizni yuboring 👇`,
  stopped: "🔕 Xabarnomalar o'chirildi.\n\nQayta yoqish uchun /start bosing.",
  other: (kids) =>
    `🙂 Bu bot faqat xabarnomalar uchun — bu yerga yozilgan xabarlar o'qituvchiga yetib bormaydi.\n\n` +
    `👨‍👩‍👧 Kuzatilayotgan farzandlar:\n${kidList(kids)}\n\nℹ️ Batafsil: /haqida`,
  connectPrompt: 'Ulanish uchun pastdagi tugma orqali telefon raqamingizni yuboring 👇',

  /** O'qituvchining ota-onaga yozgan xabari (text — oddiy matn, bu yerda xavfsiz HTML'ga aylanadi) */
  teacherMessage: (p) =>
    `✉️ <b>O'qituvchidan xabar</b>\n👤 Farzandingiz: <b>${escHtml(p.student)}</b>${p.group ? ` · ${escHtml(p.group)}` : ''}\n\n` +
    `${escHtml(p.text)}\n\n<i>— ${escHtml(p.teacher)}, ${escHtml(p.center)} o'quv markazi</i>`,
};

/** Bot profili (setMyDescription / setMyShortDescription) */
export const PROFILE = {
  description: (center) =>
    `👋 ${center} o'quv markazining rasmiy boti.\n\n` +
    `Farzandingiz haqidagi muhim xabarlarni darhol oling:\n` +
    `🔴 darsga kelmasa yoki kechiksa\n📉 past baho olsa\n✉️ o'qituvchidan e'lonlar\n\n` +
    `Boshlash uchun «Start» tugmasini bosing va telefon raqamingizni yuboring.`,
  short: (center) => `${center} o'quv markazi: davomat, baholar va o'qituvchi xabarlari — ota-onalar uchun.`,
};
