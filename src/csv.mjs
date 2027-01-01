const HEADER = ['id', 'status', 'channel', 'date', 'time', 'reason'];

export function csvEscape(value) {
  const text = value == null ? '' : String(value);
  if (/[",\r\n]/.test(text)) {
    return `"${text.replaceAll('"', '""')}"`;
  }
  return text;
}

export function planRows(plan) {
  const rows = [];
  for (const row of plan.scheduled) {
    rows.push({
      id: row.id,
      status: 'scheduled',
      channel: row.channel,
      date: row.date,
      time: row.time,
      reason: '',
    });
  }
  for (const row of plan.overflow) {
    rows.push({
      id: row.id,
      status: 'overflow',
      channel: row.channel,
      date: '',
      time: '',
      reason: row.reason,
    });
  }
  for (const row of plan.skipped) {
    rows.push({
      id: row.id,
      status: 'skipped',
      channel: row.channel,
      date: '',
      time: '',
      reason: row.reason,
    });
  }
  rows.sort((left, right) => left.id < right.id ? -1 : left.id > right.id ? 1 : 0);
  return rows;
}

export function planToCsv(plan) {
  const lines = [HEADER.join(',')];
  for (const row of planRows(plan)) {
    lines.push(HEADER.map((key) => csvEscape(row[key])).join(','));
  }
  return `${lines.join('\n')}\n`;
}
