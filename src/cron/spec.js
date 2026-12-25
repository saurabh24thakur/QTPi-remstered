const MINUTE = 60_000;
const formatterCache = new Map();

function formatter(tz) {
  if (!formatterCache.has(tz)) formatterCache.set(tz, new Intl.DateTimeFormat('en-US', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'short',
    hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }));
  return formatterCache.get(tz);
}
function localParts(date, tz) {
  const parts = Object.fromEntries(formatter(tz).formatToParts(date).map(({ type, value }) => [type, value]));
  return { minute: Number(parts.minute), hour: Number(parts.hour), day: Number(parts.day), month: Number(parts.month), year: Number(parts.year), weekday: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].indexOf(parts.weekday) };
}
function parseField(source, min, max, { sunday = false } = {}) {
  const values = new Set();
  for (const part of source.split(',')) {
    const [rangeText, stepText] = part.split('/');
    const step = stepText === undefined ? 1 : Number(stepText);
    if (!Number.isInteger(step) || step < 1) throw new Error(`Invalid cron step: ${part}`);
    let start; let end;
    if (rangeText === '*') { start = min; end = max; }
    else if (rangeText.includes('-')) [start, end] = rangeText.split('-').map(Number);
    else start = end = Number(rangeText);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < min || end > max || start > end) throw new Error(`Invalid cron field: ${part}`);
    for (let value = start; value <= end; value += step) values.add(sunday && value === 7 ? 0 : value);
  }
  return { values, wildcard: source === '*' };
}
function parseCron(expression) {
  const fields = expression.trim().split(/\s+/);
  if (fields.length !== 5) throw new Error('Cron expressions must contain five fields.');
  return [parseField(fields[0], 0, 59), parseField(fields[1], 0, 23), parseField(fields[2], 1, 31), parseField(fields[3], 1, 12), parseField(fields[4], 0, 7, { sunday: true })];
}
function matchesCron(parts, fields) {
  const [minute, hour, dom, month, dow] = fields;
  const dayMatches = dom.wildcard || dow.wildcard
    ? dom.values.has(parts.day) && dow.values.has(parts.weekday)
    : dom.values.has(parts.day) || dow.values.has(parts.weekday);
  return minute.values.has(parts.minute) && hour.values.has(parts.hour) && month.values.has(parts.month) && dayMatches;
}

export function parseSchedule(spec, tz = 'UTC') {
  if (typeof spec !== 'string' || !spec.trim()) throw new Error('Schedule is required.');
  // Validate time zone once, even for interval schedules.
  formatter(tz).format(new Date());
  const value = spec.trim().toLowerCase();
  const interval = value.match(/^every\s+(\d+)\s*([mh])$/);
  const daily = value.match(/^daily\s+at\s+(\d{1,2}):(\d{2})$/);
  const cron = /^\d|^\*/.test(value) ? parseCron(value) : null;
  if (interval) {
    const amount = Number(interval[1]);
    const step = amount * (interval[2] === 'h' ? 60 : 1) * MINUTE;
    if (!amount || step > 366 * 24 * 60 * MINUTE) throw new Error('Interval must be a positive minute or hour count.');
    return { nextRun(after) {
      const time = new Date(after).getTime();
      if (!Number.isFinite(time)) throw new Error('Invalid after time.');
      let candidate = Math.floor(time / MINUTE) * MINUTE + MINUTE;
      const horizon = candidate + (366 * 5) * 24 * 60 * MINUTE;
      for (; candidate <= horizon; candidate += MINUTE) {
        const parts = localParts(new Date(candidate), tz);
        const wallMinute = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute) / MINUTE;
        if (wallMinute % (step / MINUTE) === 0) return new Date(candidate);
      }
      throw new Error(`No occurrence found within the supported horizon for: ${spec}`);
    } };
  }
  let targetHour; let targetMinute;
  if (daily) {
    targetHour = Number(daily[1]); targetMinute = Number(daily[2]);
    if (targetHour > 23 || targetMinute > 59) throw new Error(`Invalid daily time: ${spec}`);
  } else if (!cron) throw new Error(`Unsupported schedule: ${spec}`);
  return { nextRun(after) {
    const time = new Date(after).getTime();
    if (!Number.isFinite(time)) throw new Error('Invalid after time.');
    let candidate = Math.floor(time / MINUTE) * MINUTE + MINUTE;
    // Search wall-clock minutes so DST transitions and timezone changes do not drift.
    const horizon = candidate + (daily ? 370 : 366 * 5) * 24 * 60 * MINUTE;
    for (; candidate <= horizon; candidate += MINUTE) {
      const parts = localParts(new Date(candidate), tz);
      if (daily ? parts.hour === targetHour && parts.minute === targetMinute : matchesCron(parts, cron)) return new Date(candidate);
    }
    throw new Error(`No occurrence found within the supported horizon for: ${spec}`);
  } };
}
