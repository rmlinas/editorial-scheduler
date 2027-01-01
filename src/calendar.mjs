const DAY_MS = 86400000;

export function parseUtcDate(value) {
  const year = Number(value.slice(0, 4));
  const month = Number(value.slice(5, 7));
  const day = Number(value.slice(8, 10));
  return Date.UTC(year, month - 1, day);
}

export function formatUtcDate(utcMs) {
  return new Date(utcMs).toISOString().slice(0, 10);
}

export function addUtcDays(value, days) {
  return formatUtcDate(parseUtcDate(value) + days * DAY_MS);
}

export function isoWeekInfo(value) {
  const utc = new Date(parseUtcDate(value));
  const weekdayFromMonday = (utc.getUTCDay() + 6) % 7;
  utc.setUTCDate(utc.getUTCDate() - weekdayFromMonday + 3);
  const isoYear = utc.getUTCFullYear();
  const jan4 = Date.UTC(isoYear, 0, 4);
  const jan4WeekdayFromMonday = (new Date(jan4).getUTCDay() + 6) % 7;
  const week = 1 + Math.round(((utc.getTime() - jan4) / DAY_MS - 3 + jan4WeekdayFromMonday) / 7);
  return {
    isoWeekYear: isoYear,
    isoWeek: week,
    isoWeekKey: `${isoYear}-W${String(week).padStart(2, '0')}`,
  };
}

export function uniqueSortedTimes(times) {
  return [...new Set(times)].sort();
}

export function generateDays(config) {
  const closed = new Set(config.closedDays || []);
  const channelTimes = config.channels.map((channel) => ({
    id: channel.id,
    group: channel.group,
    times: uniqueSortedTimes(channel.times),
  }));
  const days = [];
  for (let date = config.from; date <= config.to; date = addUtcDays(date, 1)) {
    const week = isoWeekInfo(date);
    const isClosed = closed.has(date);
    days.push({
      date,
      isoWeekYear: week.isoWeekYear,
      isoWeek: week.isoWeek,
      isoWeekKey: week.isoWeekKey,
      closed: isClosed,
      slots: isClosed
        ? []
        : channelTimes.flatMap((channel) =>
            channel.times.map((time) => ({
              date,
              channel: channel.id,
              group: channel.group,
              time,
              hour: time.slice(0, 2),
            })),
          ),
    });
    if (date === config.to) break;
  }
  return days;
}
