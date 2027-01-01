import test from 'node:test';
import assert from 'node:assert/strict';
import { parseConfig } from '../src/config.mjs';
import { generateDays } from '../src/calendar.mjs';
import {
  acceptSlot,
  canPlace,
  createCapacity,
  firstAllowedSlot,
  inspectSlot,
  remainingDailyCapacity,
} from '../src/capacity.mjs';

function setup(raw) {
  const config = parseConfig(raw);
  const days = generateDays(config);
  const state = createCapacity(config, days);
  const slotsForChannel = (day, channel) => day.slots.filter((slot) => slot.channel === channel);
  return { config, days, state, slotsForChannel };
}

function item(id, channel, extra = {}) {
  return { id, channel, status: 'ready', priority: 1, featured: false, ...extra };
}

test('dailyCap blocks extra items after accepted slots', () => {
  const { config, days, state, slotsForChannel } = setup({
    from: '2026-03-02',
    to: '2026-03-02',
    dailyCap: 1,
    channels: [
      { id: 'harbor-news', group: 'desk-north', times: ['09:00'] },
      { id: 'cedar-letters', group: 'desk-south', times: ['12:00'] },
    ],
    items: [],
  });
  const day = days[0];
  const first = item('a', 'harbor-news');
  const second = item('b', 'cedar-letters');
  acceptSlot(state, first, day, slotsForChannel(day, 'harbor-news')[0]);
  assert.equal(inspectSlot(state, second, day, slotsForChannel(day, 'cedar-letters')[0]), 'daily_cap');
  assert.equal(remainingDailyCapacity(state)['2026-03-02'], 0);
  assert.equal(config.dailyCap, 1);
});

test('one item per channel per day', () => {
  const { days, state, slotsForChannel } = setup({
    from: '2026-03-02',
    to: '2026-03-03',
    dailyCap: 3,
    channels: [{ id: 'harbor-news', group: 'desk-north', times: ['09:00', '15:00'] }],
    items: [],
  });
  const first = item('a', 'harbor-news');
  const second = item('b', 'harbor-news');
  acceptSlot(state, first, days[0], slotsForChannel(days[0], 'harbor-news')[0]);
  assert.equal(inspectSlot(state, second, days[0], slotsForChannel(days[0], 'harbor-news')[1]), 'channel_day');
  assert.equal(canPlace(state, second, days[1], slotsForChannel(days[1], 'harbor-news')[0]), true);
});

test('one featured item across all channels per day', () => {
  const { days, state, slotsForChannel } = setup({
    from: '2026-03-02',
    to: '2026-03-02',
    dailyCap: 3,
    channels: [
      { id: 'harbor-news', group: 'desk-north', times: ['09:00'] },
      { id: 'cedar-letters', group: 'desk-south', times: ['12:00'] },
    ],
    items: [],
  });
  const featured = item('a', 'harbor-news', { featured: true });
  const other = item('b', 'cedar-letters', { featured: true });
  acceptSlot(state, featured, days[0], slotsForChannel(days[0], 'harbor-news')[0]);
  assert.equal(inspectSlot(state, other, days[0], slotsForChannel(days[0], 'cedar-letters')[0]), 'featured');
});

test('same-group 09:00 and 09:45 share an hour; 10:00 is chosen instead', () => {
  const { days, state, slotsForChannel } = setup({
    from: '2026-03-02',
    to: '2026-03-02',
    dailyCap: 3,
    channels: [
      { id: 'harbor-news', group: 'desk-north', times: ['09:00'] },
      { id: 'meadow-notes', group: 'desk-north', times: ['09:45', '10:00'] },
      { id: 'cedar-letters', group: 'desk-south', times: ['09:00'] },
    ],
    items: [],
  });
  const day = days[0];
  acceptSlot(state, item('harbor', 'harbor-news'), day, slotsForChannel(day, 'harbor-news')[0]);
  const meadowSlots = slotsForChannel(day, 'meadow-notes');
  assert.equal(inspectSlot(state, item('meadow', 'meadow-notes'), day, meadowSlots[0]), 'group_hour');
  const chosen = firstAllowedSlot(state, item('meadow', 'meadow-notes'), days, slotsForChannel);
  assert.equal(chosen.slot.time, '10:00');
  acceptSlot(state, item('meadow', 'meadow-notes'), chosen.day, chosen.slot);
  assert.equal(canPlace(state, item('cedar', 'cedar-letters'), day, slotsForChannel(day, 'cedar-letters')[0]), true);
});

test('weeklyCap resets on a new ISO week', () => {
  const { days, state, slotsForChannel } = setup({
    from: '2020-12-31',
    to: '2021-01-04',
    dailyCap: 2,
    channels: [{ id: 'harbor-news', group: 'desk-north', times: ['09:00'], weeklyCap: 1 }],
    items: [],
  });
  const week53 = days.find((day) => day.date === '2020-12-31');
  const week01 = days.find((day) => day.date === '2021-01-04');
  assert.equal(week53.isoWeekKey, '2020-W53');
  assert.equal(week01.isoWeekKey, '2021-W01');
  acceptSlot(state, item('a', 'harbor-news'), week53, slotsForChannel(week53, 'harbor-news')[0]);
  const nextDaySameWeek = days.find((day) => day.date === '2021-01-01');
  assert.equal(
    inspectSlot(state, item('b', 'harbor-news'), nextDaySameWeek, slotsForChannel(nextDaySameWeek, 'harbor-news')[0]),
    'weekly_cap',
  );
  assert.equal(canPlace(state, item('c', 'harbor-news'), week01, slotsForChannel(week01, 'harbor-news')[0]), true);
});

test('counters change only after a slot is accepted', () => {
  const { days, state, slotsForChannel } = setup({
    from: '2026-03-02',
    to: '2026-03-02',
    dailyCap: 2,
    channels: [{ id: 'harbor-news', group: 'desk-north', times: ['09:00'] }],
    items: [],
  });
  const before = remainingDailyCapacity(state)['2026-03-02'];
  const slot = slotsForChannel(days[0], 'harbor-news')[0];
  assert.equal(canPlace(state, item('a', 'harbor-news'), days[0], slot), true);
  assert.equal(remainingDailyCapacity(state)['2026-03-02'], before);
  acceptSlot(state, item('a', 'harbor-news'), days[0], slot);
  assert.equal(remainingDailyCapacity(state)['2026-03-02'], before - 1);
});
