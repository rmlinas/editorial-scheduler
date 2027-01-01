import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { parseConfig } from '../src/config.mjs';
import { generateDays, isoWeekInfo } from '../src/calendar.mjs';

const calendarModule = fileURLToPath(new URL('../src/calendar.mjs', import.meta.url));

function baseConfig(overrides = {}) {
  return parseConfig({
    from: '2024-02-28',
    to: '2024-03-01',
    dailyCap: 3,
    channels: [
      { id: 'harbor-news', group: 'desk-north', times: ['09:00', '09:00', '15:00'] },
    ],
    items: [],
    ...overrides,
  });
}

test('inclusive range includes 2024-02-29 once', () => {
  const days = generateDays(baseConfig());
  const dates = days.map((day) => day.date);
  assert.deepEqual(dates, ['2024-02-28', '2024-02-29', '2024-03-01']);
  assert.equal(dates.filter((date) => date === '2024-02-29').length, 1);
});

test('2021-01-01 belongs to 2020-W53', () => {
  const week = isoWeekInfo('2021-01-01');
  assert.equal(week.isoWeekYear, 2020);
  assert.equal(week.isoWeek, 53);
  assert.equal(week.isoWeekKey, '2020-W53');
});

test('duplicate times for the same channel are dropped', () => {
  const days = generateDays(baseConfig());
  const times = days[0].slots.map((slot) => slot.time);
  assert.deepEqual(times, ['09:00', '15:00']);
});

test('closed days produce no slots', () => {
  const days = generateDays(baseConfig({ closedDays: ['2024-02-29'] }));
  const leap = days.find((day) => day.date === '2024-02-29');
  assert.equal(leap.closed, true);
  assert.deepEqual(leap.slots, []);
  assert.ok(days.find((day) => day.date === '2024-02-28').slots.length > 0);
});

test('TZ=UTC and TZ=Europe/Vilnius produce the same local calendar', () => {
  const script = `
    import { generateDays, isoWeekInfo } from ${JSON.stringify(calendarModule)};
    const days = generateDays({
      from: '2020-12-28',
      to: '2021-01-04',
      closedDays: ['2021-01-01'],
      channels: [{ id: 'harbor-news', group: 'desk-north', times: ['09:00', '09:00', '15:00'] }],
    });
    process.stdout.write(JSON.stringify({
      days: days.map((day) => ({
        date: day.date,
        isoWeekKey: day.isoWeekKey,
        closed: day.closed,
        times: day.slots.map((slot) => slot.time),
      })),
      newYear: isoWeekInfo('2021-01-01'),
    }));
  `;
  const run = (tz) => spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    encoding: 'utf8',
    env: { ...process.env, TZ: tz },
  });
  const utc = run('UTC');
  const vilnius = run('Europe/Vilnius');
  assert.equal(utc.status, 0, utc.stderr);
  assert.equal(vilnius.status, 0, vilnius.stderr);
  assert.equal(utc.stdout, vilnius.stdout);
  const parsed = JSON.parse(utc.stdout);
  assert.equal(parsed.days.find((day) => day.date === '2021-01-01').isoWeekKey, '2020-W53');
  assert.equal(parsed.days.filter((day) => day.date === '2024-02-29').length, 0);
});
