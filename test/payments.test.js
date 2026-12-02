// To'lovlar hisob-kitobi testlari. Ishga tushirish: npm test
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildMonth, dueFor, parseSum, statusOf } from '../server/payments.js';

test('summa: to\'liq narx, chegirma, bepul', () => {
  assert.equal(dueFor(500000, 'full'), 500000);
  assert.equal(dueFor(500000, 'discount', 300000), 300000);
  assert.equal(dueFor(500000, 'free', 300000), 0);
  assert.equal(dueFor(0, 'full'), 0);
});

test('holat: to\'langan, qisman, to\'lanmagan, bepul, narx yo\'q', () => {
  assert.equal(statusOf('full', 500000, 500000), 'paid');
  assert.equal(statusOf('full', 500000, 600000), 'paid');
  assert.equal(statusOf('full', 500000, 200000), 'partial');
  assert.equal(statusOf('full', 500000, 0), 'unpaid');
  assert.equal(statusOf('free', 0, 0), 'free');
  assert.equal(statusOf('discount', 0, 0), 'free'); // 0 so'mlik chegirma = bepul
  assert.equal(statusOf('full', 0, 0), 'no_price');
});

test('kiritilgan summa: bo\'shliqlar, noto\'g\'ri qiymat', () => {
  assert.equal(parseSum('1 250 000'), 1250000);
  assert.equal(parseSum(''), 0);
  assert.equal(parseSum(null), 0);
  assert.ok(Number.isNaN(parseSum('-5')));
  assert.ok(Number.isNaN(parseSum('abc')));
});

test('oy hisoboti: olingan, kutilgan, qolgan va sanoqlar', () => {
  const groups = [{ id: 1, name: 'A', hue: 75, price: 500000 }, { id: 2, name: 'B', hue: 200, price: 0 }];
  const students = [
    { id: 1, full_name: 'Ali', group_id: 1, paid: 500000 },                                        // to'liq to'lagan
    { id: 2, full_name: 'Vali', group_id: 1, paid: 200000 },                                       // qisman
    { id: 3, full_name: 'Sara', group_id: 1 },                                                     // to'lamagan
    { id: 4, full_name: 'Aziz', group_id: 1, fee_kind: 'discount', fee_amount: 300000, paid: 300000 }, // chegirma, to'lagan
    { id: 5, full_name: 'Laylo', group_id: 1, fee_kind: 'free' },                                  // bepul
    { id: 6, full_name: 'Bek', group_id: 2 },                                                      // narx kiritilmagan
    { id: 7, full_name: 'Yo\'q guruh', group_id: 99 },                                             // arxiv guruh — hisobga kirmaydi
  ];
  const m = buildMonth('2026-12', groups, students);
  assert.equal(m.totals.expected, 500000 * 3 + 300000);
  assert.equal(m.totals.collected, 500000 + 200000 + 300000);
  assert.equal(m.totals.remaining, 300000 + 500000);
  assert.deepEqual(
    [m.totals.students, m.totals.paid, m.totals.partial, m.totals.unpaid, m.totals.free, m.totals.discount, m.totals.no_price],
    [6, 2, 1, 1, 1, 1, 1],
  );
  assert.equal(m.groups[0].students.find((s) => s.id === 4).due, 300000);
  assert.equal(m.groups[0].students.find((s) => s.id === 5).status, 'free');
});
