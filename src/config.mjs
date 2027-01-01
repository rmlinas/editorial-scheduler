const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const TIME_RE = /^\d{2}:\d{2}$/;
const STATUSES = new Set(['ready', 'paused', 'rejected']);

export class ConfigError extends Error {
  constructor(message) {
    super(message);
    this.name = 'ConfigError';
  }
}

export function isValidDate(value) {
  if (typeof value !== 'string' || !DATE_RE.test(value)) return false;
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  const utc = Date.UTC(year, month - 1, day);
  const parsed = new Date(utc);
  return parsed.getUTCFullYear() === year
    && parsed.getUTCMonth() === month - 1
    && parsed.getUTCDate() === day;
}

export function isValidTime(value) {
  if (typeof value !== 'string' || !TIME_RE.test(value)) return false;
  const hour = Number(value.slice(0, 2));
  const minute = Number(value.slice(3, 5));
  return hour >= 0 && hour <= 23 && minute >= 0 && minute <= 59;
}

function requireObject(value, label) {
  if (value === null || typeof value !== 'object' || Array.isArray(value)) {
    throw new ConfigError(`${label} must be a JSON object`);
  }
}

function requireString(value, label) {
  if (typeof value !== 'string' || value.length === 0) {
    throw new ConfigError(`${label} must be a non-empty string`);
  }
}

function requireDate(value, label) {
  if (!isValidDate(value)) {
    throw new ConfigError(`${label} must be a valid YYYY-MM-DD date`);
  }
}

function requireTime(value, label) {
  if (!isValidTime(value)) {
    throw new ConfigError(`${label} must be a valid HH:mm time`);
  }
}

function requireInteger(value, label, { min = Number.NEGATIVE_INFINITY } = {}) {
  if (!Number.isInteger(value) || value < min) {
    throw new ConfigError(`${label} must be an integer${min > Number.NEGATIVE_INFINITY ? ` >= ${min}` : ''}`);
  }
}

function uniqueStrings(values, label) {
  const seen = new Set();
  for (const value of values) {
    if (seen.has(value)) {
      throw new ConfigError(`duplicate ${label}: ${value}`);
    }
    seen.add(value);
  }
}

function parseChannel(channel, index) {
  requireObject(channel, `channels[${index}]`);
  requireString(channel.id, `channels[${index}].id`);
  requireString(channel.group, `channels[${index}].group`);
  if (!Array.isArray(channel.times) || channel.times.length === 0) {
    throw new ConfigError(`channels[${index}].times must be a non-empty array`);
  }
  channel.times.forEach((time, timeIndex) => {
    requireTime(time, `channels[${index}].times[${timeIndex}]`);
  });
  const parsed = {
    id: channel.id,
    group: channel.group,
    times: [...channel.times],
  };
  if (channel.weeklyCap !== undefined) {
    requireInteger(channel.weeklyCap, `channels[${index}].weeklyCap`, { min: 0 });
    parsed.weeklyCap = channel.weeklyCap;
  }
  return parsed;
}

function parseItem(item, index, channelIds) {
  requireObject(item, `items[${index}]`);
  requireString(item.id, `items[${index}].id`);
  requireString(item.channel, `items[${index}].channel`);
  if (!channelIds.has(item.channel)) {
    throw new ConfigError(`unknown channel: ${item.channel}`);
  }
  if (!STATUSES.has(item.status)) {
    throw new ConfigError(`items[${index}].status must be ready, paused, or rejected`);
  }
  requireInteger(item.priority, `items[${index}].priority`);
  const parsed = {
    id: item.id,
    channel: item.channel,
    status: item.status,
    priority: item.priority,
    featured: false,
  };
  if (item.earliest !== undefined) {
    requireDate(item.earliest, `items[${index}].earliest`);
    parsed.earliest = item.earliest;
  }
  if (item.latest !== undefined) {
    requireDate(item.latest, `items[${index}].latest`);
    parsed.latest = item.latest;
  }
  if (parsed.earliest && parsed.latest && parsed.earliest > parsed.latest) {
    throw new ConfigError(`items[${index}] earliest is after latest`);
  }
  if (item.featured !== undefined) {
    if (typeof item.featured !== 'boolean') {
      throw new ConfigError(`items[${index}].featured must be a boolean`);
    }
    parsed.featured = item.featured;
  }
  return parsed;
}

export function parseConfig(raw) {
  requireObject(raw, 'config');
  requireDate(raw.from, 'from');
  requireDate(raw.to, 'to');
  if (raw.from > raw.to) {
    throw new ConfigError('from is after to');
  }
  requireInteger(raw.dailyCap, 'dailyCap', { min: 0 });
  if (!Array.isArray(raw.channels) || raw.channels.length === 0) {
    throw new ConfigError('channels must be a non-empty array');
  }
  if (!Array.isArray(raw.items)) {
    throw new ConfigError('items must be an array');
  }

  const channels = raw.channels.map((channel, index) => parseChannel(channel, index));
  uniqueStrings(channels.map((channel) => channel.id), 'channel id');
  const channelIds = new Set(channels.map((channel) => channel.id));

  const items = raw.items.map((item, index) => parseItem(item, index, channelIds));
  uniqueStrings(items.map((item) => item.id), 'item id');

  const closedDays = [];
  if (raw.closedDays !== undefined) {
    if (!Array.isArray(raw.closedDays)) {
      throw new ConfigError('closedDays must be an array');
    }
    raw.closedDays.forEach((day, index) => requireDate(day, `closedDays[${index}]`));
    uniqueStrings(raw.closedDays, 'closed day');
    closedDays.push(...raw.closedDays);
  }

  const skipped = [];
  const eligible = [];
  for (const item of items) {
    if (item.status === 'ready') {
      eligible.push(item);
    } else {
      skipped.push({
        id: item.id,
        channel: item.channel,
        status: item.status,
        reason: item.status,
      });
    }
  }

  return {
    from: raw.from,
    to: raw.to,
    dailyCap: raw.dailyCap,
    closedDays,
    channels,
    items,
    eligible,
    skipped,
  };
}

export function parseConfigJson(text) {
  let raw;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new ConfigError('input is not valid JSON');
  }
  return parseConfig(raw);
}
