import test from 'node:test';
import assert from 'node:assert/strict';
import { summarise, weekStart, monthStart, statsFrom } from './supervisorStats.js';

const row = (day, passengers_sold, sales, meet_assist_served, commission, commission_count) => ({ day, passengers_sold, sales, meet_assist_served, commission, commission_count });

test('the week starts on Monday and the month on the 1st', () => {
  assert.equal(weekStart('2026-12-16'), '2026-12-14'); // a Wednesday
  assert.equal(weekStart('2026-12-14'), '2026-12-14'); // the Monday itself
  assert.equal(weekStart('2026-12-20'), '2026-12-14'); // Sunday belongs to the week before it
  assert.equal(weekStart('2026-12-21'), '2026-12-21');
  assert.equal(monthStart('2026-12-16'), '2026-12-01');
});

test('the range covers the whole month and the last 14 days, whichever starts first', () => {
  assert.equal(statsFrom('2026-12-16'), '2026-12-01');
  assert.equal(statsFrom('2026-12-03'), '2026-11-20');
});

test('today, this week and this month are added up separately', () => {
  const rows = [
    row('2026-12-01', 2, 1, 1, 50, 1),   // this month, before this week
    row('2026-12-13', 5, 3, 2, 100, 2),  // the Sunday before this week
    row('2026-12-14', 1, 1, 1, 50, 1),   // Monday
    row('2026-12-15', 3, 2, 1, 50, 1),
    row('2026-12-16', 4, 2, 2, 100, 2),  // today
  ];
  const s = summarise(rows, '2026-12-16');
  assert.deepEqual(s.today, { passengers: 4, sales: 2, served: 2, commission: 100, commissionCount: 2 });
  assert.deepEqual(s.week, { passengers: 8, sales: 5, served: 4, commission: 200, commissionCount: 4 });
  assert.deepEqual(s.month, { passengers: 15, sales: 9, served: 7, commission: 350, commissionCount: 7 });
});

test('the chart gets 14 days, oldest first, with zeros for quiet days', () => {
  const s = summarise([row('2026-12-16', 4, 2, 2, 100, 2), row('2026-12-10', 1, 1, 0, 0, 0)], '2026-12-16');
  assert.equal(s.days.length, 14);
  assert.equal(s.days[0].day, '2026-12-03');
  assert.equal(s.days[13].day, '2026-12-16');
  assert.deepEqual(s.days[13], { day: '2026-12-16', passengers: 4, served: 2, commission: 100 });
  assert.deepEqual(s.days[12], { day: '2026-12-15', passengers: 0, served: 0, commission: 0 });
});

test('numbers that arrive as text, missing rows and days after today are handled', () => {
  const s = summarise([{ day: '2026-12-16T00:00:00', passengers_sold: '3', commission: '50.50' }, row('2026-12-17', 9, 9, 9, 999, 9)], '2026-12-16');
  assert.equal(s.today.passengers, 3);
  assert.equal(s.today.commission, 50.5);
  assert.equal(s.month.passengers, 3, 'tomorrow is not counted');
  assert.deepEqual(summarise(null, '2026-12-16').today, { passengers: 0, sales: 0, served: 0, commission: 0, commissionCount: 0 });
});
