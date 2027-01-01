import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { planFromObject } from '../src/plan.mjs';

const example = JSON.parse(readFileSync(new URL('../examples/calendar.json', import.meta.url), 'utf8'));

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function ids(rows) {
  return rows.map((row) => row.id);
}

test('two eligible items and one slot schedule the nearer deadline', () => {
  const result = planFromObject({
    from: '2026-04-06',
    to: '2026-04-06',
    dailyCap: 1,
    channels: [{ id: 'harbor-news', group: 'desk-north', times: ['09:00'] }],
    items: [
      { id: 'later-deadline', channel: 'harbor-news', status: 'ready', priority: 9, latest: '2026-04-08' },
      { id: 'near-deadline', channel: 'harbor-news', status: 'ready', priority: 1, latest: '2026-04-06' },
    ],
  });
  assert.deepEqual(ids(result.scheduled), ['near-deadline']);
  assert.deepEqual(result.overflow, [
    { id: 'later-deadline', channel: 'harbor-news', reason: 'no_slot' },
  ]);
});

test('an item whose window has passed gets window_expired', () => {
  const result = planFromObject({
    from: '2026-04-06',
    to: '2026-04-10',
    dailyCap: 1,
    channels: [{ id: 'harbor-news', group: 'desk-north', times: ['09:00'] }],
    items: [
      {
        id: 'expired-note',
        channel: 'harbor-news',
        status: 'ready',
        priority: 1,
        earliest: '2026-03-01',
        latest: '2026-04-01',
      },
    ],
  });
  assert.deepEqual(result.scheduled, []);
  assert.deepEqual(result.overflow, [
    { id: 'expired-note', channel: 'harbor-news', reason: 'window_expired' },
  ]);
});

test('every ID appears once across scheduled, overflow, and skipped', () => {
  const result = planFromObject(example);
  const all = [...ids(result.scheduled), ...ids(result.overflow), ...ids(result.skipped)].sort();
  assert.deepEqual(all, example.items.map((item) => item.id).sort());
  assert.equal(new Set(all).size, all.length);
});

test('reversing input order yields the same result', () => {
  const reversed = clone(example);
  reversed.items.reverse();
  reversed.channels.reverse();
  assert.deepEqual(planFromObject(example), planFromObject(reversed));
});

test('planning stays inside earliest and latest', () => {
  const result = planFromObject(example);
  const seasonal = result.scheduled.find((row) => row.id === 'meadow-seed-guide');
  assert.ok(seasonal);
  assert.ok(seasonal.date >= '2026-03-03' && seasonal.date <= '2026-03-04');
});

test('paused and rejected items are skipped, not scheduled', () => {
  const result = planFromObject(example);
  assert.deepEqual(result.skipped.map((row) => row.status).sort(), ['paused', 'rejected']);
  assert.equal(result.overflow.length, 0);
  assert.equal(result.scheduled.length, 3);
});

test('higher priority wins when latest dates match', () => {
  const result = planFromObject({
    from: '2026-04-06',
    to: '2026-04-06',
    dailyCap: 1,
    channels: [{ id: 'harbor-news', group: 'desk-north', times: ['09:00'] }],
    items: [
      { id: 'low', channel: 'harbor-news', status: 'ready', priority: 1, latest: '2026-04-06' },
      { id: 'high', channel: 'harbor-news', status: 'ready', priority: 5, latest: '2026-04-06' },
    ],
  });
  assert.deepEqual(ids(result.scheduled), ['high']);
});

test('distinct Unicode IDs produce the same plan regardless of input order', () => {
  const config = {
    from: '2026-03-02', to: '2026-03-02', dailyCap: 1,
    channels: [{id: 'chan', group: 'desk', times: ['09:00']}],
    items: ['é', 'e\u0301'].map(id => ({id, channel: 'chan', status: 'ready', priority: 1})),
  };
  assert.deepEqual(planFromObject(config), planFromObject({...config, items: [...config.items].reverse()}));
});

test('the last four-digit calendar date is planned once', () => {
  const result = planFromObject({
    from: '9999-12-31', to: '9999-12-31', dailyCap: 1,
    channels: [{id: 'chan', group: 'desk', times: ['09:00']}],
    items: [{id:'item', channel:'chan', status:'ready', priority:1}],
  });
  assert.equal(result.scheduled[0].date, '9999-12-31');
  assert.deepEqual(Object.keys(result.remainingDailyCapacity), ['9999-12-31']);
});
