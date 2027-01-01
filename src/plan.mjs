import { parseConfig, parseConfigJson } from './config.mjs';
import { generateDays } from './calendar.mjs';
import {
  acceptSlot,
  createCapacity,
  firstAllowedSlot,
  remainingDailyCapacity,
} from './capacity.mjs';

/**
 * Greedy planner
 *
 * Eligible items are those with status `ready`. `paused` and `rejected` items
 * are returned in `skipped` and never occupy a slot.
 *
 * Eligible items are sorted by the earliest `latest` date, then by higher
 * `priority`, then by `id`. A missing `latest` is treated as the plan `to`
 * date, and a missing `earliest` is treated as the plan `from` date.
 *
 * For each item in that order the planner walks open days from `from` to `to`
 * and then that channel's unique local times in ascending order. The first
 * slot that stays inside the item window and passes every capacity check is
 * accepted. Capacity counters change only after that acceptance.
 *
 * If the item window ends before `from`, the overflow reason is
 * `window_expired`. If the window starts after `to`, the reason is
 * `window_not_started`. Otherwise an item that cannot take any remaining slot
 * is overflow with reason `no_slot`.
 *
 * The algorithm does not backtrack. Because the sort keys are independent of
 * input order, reversing the item list yields the same plan.
 */

function effectiveLatest(item, config) {
  return item.latest ?? config.to;
}

function compareText(left, right) {
  return left < right ? -1 : left > right ? 1 : 0;
}

function compareItems(config) {
  return (left, right) => {
    const latest = compareText(effectiveLatest(left, config), effectiveLatest(right, config));
    if (latest !== 0) return latest;
    if (right.priority !== left.priority) return right.priority - left.priority;
    return compareText(left.id, right.id);
  };
}

function windowReason(item, config) {
  const earliest = item.earliest ?? config.from;
  const latest = item.latest ?? config.to;
  if (latest < config.from) return 'window_expired';
  if (earliest > config.to) return 'window_not_started';
  return null;
}

export function planConfig(config) {
  const days = generateDays(config);
  const state = createCapacity(config, days);
  const slotsForChannel = (day, channel) => day.slots.filter((slot) => slot.channel === channel);
  const scheduled = [];
  const overflow = [];
  const eligible = [...config.eligible].sort(compareItems(config));

  for (const item of eligible) {
    const expired = windowReason(item, config);
    if (expired) {
      overflow.push({ id: item.id, channel: item.channel, reason: expired });
      continue;
    }
    const chosen = firstAllowedSlot(state, item, days, slotsForChannel);
    if (!chosen) {
      overflow.push({ id: item.id, channel: item.channel, reason: 'no_slot' });
      continue;
    }
    acceptSlot(state, item, chosen.day, chosen.slot);
    scheduled.push({
      id: item.id,
      channel: item.channel,
      date: chosen.day.date,
      time: chosen.slot.time,
      isoWeekKey: chosen.day.isoWeekKey,
      featured: Boolean(item.featured),
    });
  }

  scheduled.sort((left, right) =>
    compareText(left.date, right.date)
    || compareText(left.time, right.time)
    || compareText(left.id, right.id));
  overflow.sort((left, right) => compareText(left.id, right.id));
  const skipped = [...config.skipped].sort((left, right) => compareText(left.id, right.id));

  return {
    scheduled,
    overflow,
    skipped,
    remainingDailyCapacity: remainingDailyCapacity(state),
  };
}

export function planFromObject(raw) {
  return planConfig(parseConfig(raw));
}

export function planFromJson(text) {
  return planConfig(parseConfigJson(text));
}
