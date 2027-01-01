import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { parseConfig, parseConfigJson, ConfigError } from '../src/config.mjs';

const example = JSON.parse(readFileSync(new URL('../examples/calendar.json', import.meta.url), 'utf8'));

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

test('accepts the synthetic calendar example', () => {
  const parsed = parseConfig(example);
  assert.equal(parsed.from, '2026-03-02');
  assert.equal(parsed.to, '2026-03-08');
  assert.equal(parsed.channels.length, 3);
  assert.deepEqual(parsed.eligible.map((item) => item.id).sort(), [
    'cedar-week-letter',
    'harbor-spring-open',
    'meadow-seed-guide',
  ]);
  assert.deepEqual(parsed.skipped.map((item) => item.id).sort(), [
    'harbor-paused-note',
    'meadow-rejected-draft',
  ]);
});

test('from and to are inclusive calendar dates', () => {
  const parsed = parseConfig({
    ...clone(example),
    from: '2026-03-02',
    to: '2026-03-02',
  });
  assert.equal(parsed.from, parsed.to);
});

test('only ready items are eligible; paused and rejected are skipped', () => {
  const parsed = parseConfig(example);
  assert.ok(parsed.eligible.every((item) => item.status === 'ready'));
  assert.equal(parsed.skipped.find((item) => item.id === 'harbor-paused-note').reason, 'paused');
  assert.equal(parsed.skipped.find((item) => item.id === 'meadow-rejected-draft').reason, 'rejected');
});

test('rejects invalid dates', () => {
  const cases = [
    { ...clone(example), from: '2024-02-30' },
    { ...clone(example), to: '2023-02-29' },
    { ...clone(example), from: '2026-13-01' },
    { ...clone(example), from: '2026-3-02' },
    { ...clone(example), items: [{ ...clone(example).items[0], earliest: '2026-04-31' }] },
  ];
  for (const input of cases) {
    assert.throws(() => parseConfig(input), ConfigError);
  }
});

test('rejects 25:00 and other invalid times', () => {
  const bad = clone(example);
  bad.channels[0].times = ['25:00'];
  assert.throws(() => parseConfig(bad), /HH:mm/);
  bad.channels[0].times = ['09:60'];
  assert.throws(() => parseConfig(bad), ConfigError);
  bad.channels[0].times = ['9:00'];
  assert.throws(() => parseConfig(bad), ConfigError);
});

test('rejects duplicate channel and item ids', () => {
  const channels = clone(example);
  channels.channels.push({ ...channels.channels[0] });
  assert.throws(() => parseConfig(channels), /duplicate channel id/);

  const items = clone(example);
  items.items.push({ ...items.items[0] });
  assert.throws(() => parseConfig(items), /duplicate item id/);
});

test('rejects reversed ranges', () => {
  const range = clone(example);
  range.from = '2026-03-08';
  range.to = '2026-03-02';
  assert.throws(() => parseConfig(range), /from is after to/);

  const window = clone(example);
  window.items[1].earliest = '2026-03-06';
  window.items[1].latest = '2026-03-03';
  assert.throws(() => parseConfig(window), /earliest is after latest/);
});

test('rejects unknown channels', () => {
  const input = clone(example);
  input.items[0].channel = 'missing-desk';
  assert.throws(() => parseConfig(input), /unknown channel: missing-desk/);
});

test('parseConfigJson rejects malformed JSON', () => {
  assert.throws(() => parseConfigJson('{'), ConfigError);
});
