export function createCapacity(config, days) {
  const remaining = new Map();
  for (const day of days) {
    remaining.set(day.date, day.closed ? 0 : config.dailyCap);
  }
  const weeklyCap = new Map();
  for (const channel of config.channels) {
    if (channel.weeklyCap !== undefined) {
      weeklyCap.set(channel.id, channel.weeklyCap);
    }
  }
  return {
    dailyCap: config.dailyCap,
    remaining,
    usedChannelDay: new Set(),
    featuredDays: new Set(),
    groupHours: new Map(),
    weeklyCounts: new Map(),
    weeklyCap,
  };
}

function channelDayKey(channel, date) {
  return `${channel}|${date}`;
}

function weeklyKey(channel, isoWeekKey) {
  return `${channel}|${isoWeekKey}`;
}

function groupHourKey(date, group, hour) {
  return `${date}|${group}|${hour}`;
}

export function inspectSlot(state, item, day, slot) {
  if (day.closed) return 'closed';
  if ((state.remaining.get(day.date) ?? 0) <= 0) return 'daily_cap';
  if (state.usedChannelDay.has(channelDayKey(item.channel, day.date))) return 'channel_day';
  if (item.featured && state.featuredDays.has(day.date)) return 'featured';
  if (state.groupHours.has(groupHourKey(day.date, slot.group, slot.hour))) return 'group_hour';
  const cap = state.weeklyCap.get(item.channel);
  if (cap !== undefined) {
    const used = state.weeklyCounts.get(weeklyKey(item.channel, day.isoWeekKey)) ?? 0;
    if (used >= cap) return 'weekly_cap';
  }
  return null;
}

export function canPlace(state, item, day, slot) {
  return inspectSlot(state, item, day, slot) === null;
}

export function acceptSlot(state, item, day, slot) {
  const blocked = inspectSlot(state, item, day, slot);
  if (blocked) {
    throw new Error(`cannot accept blocked slot: ${blocked}`);
  }
  state.remaining.set(day.date, state.remaining.get(day.date) - 1);
  state.usedChannelDay.add(channelDayKey(item.channel, day.date));
  if (item.featured) state.featuredDays.add(day.date);
  state.groupHours.set(groupHourKey(day.date, slot.group, slot.hour), item.channel);
  const weekKey = weeklyKey(item.channel, day.isoWeekKey);
  state.weeklyCounts.set(weekKey, (state.weeklyCounts.get(weekKey) ?? 0) + 1);
}

export function remainingDailyCapacity(state) {
  return Object.fromEntries([...state.remaining.entries()]);
}

export function firstAllowedSlot(state, item, days, slotsForChannel) {
  for (const day of days) {
    if (item.earliest && day.date < item.earliest) continue;
    if (item.latest && day.date > item.latest) continue;
    for (const slot of slotsForChannel(day, item.channel)) {
      if (canPlace(state, item, day, slot)) return { day, slot };
    }
  }
  return null;
}
