import test from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createHash } from 'node:crypto';
import { csvEscape, planToCsv } from '../src/csv.mjs';

const bin = fileURLToPath(new URL('../bin/plan.mjs', import.meta.url));
const calendar = fileURLToPath(new URL('../examples/calendar.json', import.meta.url));

function run(args, extraEnv = {}) {
  return spawnSync(process.execPath, [bin, ...args], {
    encoding: 'utf8',
    env: { ...process.env, ...extraEnv },
  });
}

function hashFile(path) {
  return createHash('sha256').update(readFileSync(path)).digest('hex');
}

test('JSON output is the full plan and exits 0 for the calendar example', () => {
  const before = hashFile(calendar);
  const result = run([calendar, '--format', 'json']);
  assert.equal(result.status, 0, result.stderr);
  assert.equal(result.stderr, '');
  const plan = JSON.parse(result.stdout);
  assert.ok(Array.isArray(plan.scheduled));
  assert.ok(Array.isArray(plan.overflow));
  assert.ok(Array.isArray(plan.skipped));
  assert.equal(typeof plan.remainingDailyCapacity, 'object');
  assert.equal(plan.overflow.length, 0);
  assert.equal(hashFile(calendar), before);
});

test('CSV includes every ID, status, channel, date, time, and reason', () => {
  const result = run([calendar, '--format', 'csv']);
  assert.equal(result.status, 0, result.stderr);
  const lines = result.stdout.trimEnd().split('\n');
  assert.equal(lines[0], 'id,status,channel,date,time,reason');
  const ids = lines.slice(1).map((line) => line.split(',')[0]).sort();
  const input = JSON.parse(readFileSync(calendar, 'utf8'));
  assert.deepEqual(ids, input.items.map((item) => item.id).sort());
});

test('CSV quoting covers commas, quotes, and Unicode', () => {
  assert.equal(csvEscape('plain'), 'plain');
  assert.equal(csvEscape('a,b'), '"a,b"');
  assert.equal(csvEscape('say "hello"'), '"say ""hello"""');
  assert.equal(csvEscape('žinutė'), 'žinutė');

  const dir = mkdtempSync(join(tmpdir(), 'editorial-scheduler-'));
  const input = join(dir, 'unicode.json');
  writeFileSync(input, JSON.stringify({
    from: '2026-04-06',
    to: '2026-04-06',
    dailyCap: 1,
    channels: [{ id: 'harbor-news', group: 'desk-north', times: ['09:00'] }],
    items: [
      { id: 'žinutė, "rytas"', channel: 'harbor-news', status: 'ready', priority: 1 },
    ],
  }));
  const result = run([input, '--format', 'csv']);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stdout, /"žinutė, ""rytas""",scheduled,harbor-news,2026-04-06,09:00,/);
});

test('overflow exits 1 and invalid input exits 2', () => {
  const dir = mkdtempSync(join(tmpdir(), 'editorial-scheduler-'));
  const overflowPath = join(dir, 'overflow.json');
  writeFileSync(overflowPath, JSON.stringify({
    from: '2026-04-06',
    to: '2026-04-06',
    dailyCap: 1,
    channels: [{ id: 'harbor-news', group: 'desk-north', times: ['09:00'] }],
    items: [
      { id: 'near-deadline', channel: 'harbor-news', status: 'ready', priority: 1, latest: '2026-04-06' },
      { id: 'later-deadline', channel: 'harbor-news', status: 'ready', priority: 1, latest: '2026-04-08' },
    ],
  }));
  const overflow = run([overflowPath, '--format', 'csv']);
  assert.equal(overflow.status, 1, overflow.stderr);
  assert.match(overflow.stdout, /later-deadline,overflow/);

  const invalid = join(dir, 'bad.json');
  writeFileSync(invalid, '{"from":"2026-04-06"}');
  const bad = run([invalid, '--format', 'json']);
  assert.equal(bad.status, 2);
  assert.equal(bad.stdout, '');
  assert.ok(bad.stderr.length > 0);
});

test('repeated CSV output is byte-identical', () => {
  const first = run([calendar, '--format', 'csv']);
  const second = run([calendar, '--format', 'csv']);
  assert.equal(first.status, 0);
  assert.equal(first.stdout, second.stdout);
  assert.equal(Buffer.from(first.stdout).equals(Buffer.from(second.stdout)), true);
});

test('planToCsv stays stable for the same plan object', () => {
  const plan = {
    scheduled: [{ id: 'a', channel: 'harbor-news', date: '2026-04-06', time: '09:00' }],
    overflow: [],
    skipped: [],
  };
  assert.equal(planToCsv(plan), planToCsv(plan));
});
