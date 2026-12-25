const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;
const formatterCache = new Map();
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];

export class UnsupportedScheduleError extends Error {
  constructor(normalized) {
    super(`Unsupported schedule: ${normalized}. Use a time ("at 9am"), daily/weekly schedule, interval ("every 30 minutes"), relative time ("in 20 minutes"), or cron expression.`);
    this.name = 'UnsupportedScheduleError';
    this.normalized = normalized;
  }
}

function getFormatter(tz) {
  if (!formatterCache.has(tz)) formatterCache.set(tz, new Intl.DateTimeFormat('en-US', {
    timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', weekday: 'long',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }));
  return formatterCache.get(tz);
}
function localParts(date, tz) {
  const parts = Object.fromEntries(getFormatter(tz).formatToParts(date).map(({ type, value }) => [type, value]));
  return { year: Number(parts.year), month: Number(parts.month), day: Number(parts.day), hour: Number(parts.hour), minute: Number(parts.minute), second: Number(parts.second), weekday: WEEKDAYS.indexOf(parts.weekday.toLowerCase()) };
}
const dateKey = ({ year, month, day }) => `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
function localDateTime(year, month, day, hour, minute, tz) {
  // Search UTC around the requested wall time to account for changing UTC offsets.
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const start = wall - 15 * 60 * MINUTE;
  for (let time = start; time <= wall + 15 * 60 * MINUTE; time += MINUTE) {
    const p = localParts(new Date(time), tz);
    if (p.year === year && p.month === month && p.day === day && p.hour === hour && p.minute === minute) return new Date(time);
  }
  throw new Error(`The local time ${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')} does not exist in ${tz} on ${year}-${month}-${day}.`);
}
function parseTime(source) {
  const match = source.match(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\b/i);
  if (!match) return null;
  let hour = Number(match[1]); const minute = Number(match[2] ?? 0); const suffix = match[3]?.toLowerCase();
  if (minute > 59 || (suffix && (hour < 1 || hour > 12)) || (!suffix && hour > 23)) return null;
  if (suffix) hour = (hour % 12) + (suffix === 'pm' ? 12 : 0);
  return { hour, minute, value: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}` };
}
function parseInterval(source) {
  const match = source.match(/\bevery\s+(\d+)\s*(min|mins|minute|minutes|hr|hrs|hour|hours|h|m)\b/);
  if (match) {
    const amount = Number(match[1]);
    const unit = match[2];
    const intervalMinutes = amount * (/^(?:hr|hrs|hour|hours|h)$/.test(unit) ? 60 : 1);
    if (amount > 0) return intervalMinutes;
  }
  if (/\bevery\s+hour\b/.test(source)) return 60;
  if (/\bevery\s+minute\b/.test(source)) return 1;
  if (/\bevery\s+day\b/.test(source)) return 1440;
  return null;
}
function parseCron(source) {
  const fields = source.trim().split(/\s+/);
  if (fields.length !== 5 && fields.length !== 6) return null;
  if (!fields.every((field) => /^[\d*,/\-]+$/.test(field))) return null;
  return fields;
}
function cronField(field, min, max, sunday = false) {
  const set = new Set();
  for (const piece of field.split(',')) {
    const [range, rawStep] = piece.split('/'); const step = rawStep === undefined ? 1 : Number(rawStep);
    if (!Number.isInteger(step) || step < 1) return null;
    let start; let end;
    if (range === '*') { start = min; end = max; }
    else if (range.includes('-')) [start, end] = range.split('-').map(Number);
    else start = end = Number(range);
    if (!Number.isInteger(start) || !Number.isInteger(end) || start < min || end > max || start > end) return null;
    for (let value = start; value <= end; value += step) set.add(sunday && value === 7 ? 0 : value);
  }
  return { values: set, wildcard: field === '*' };
}
function compileCron(fields) {
  const six = fields.length === 6;
  const [secondsField, minuteField, hourField, domField, monthField, dowField] = six ? fields : ['0', ...fields];
  const seconds = cronField(secondsField, 0, 59);
  const minute = cronField(minuteField, 0, 59);
  const hour = cronField(hourField, 0, 23);
  const dom = cronField(domField, 1, 31);
  const month = cronField(monthField, 1, 12);
  const dow = cronField(dowField, 0, 7, true);
  if (![seconds, minute, hour, dom, month, dow].every(Boolean)) return null;
  return { seconds, minute, hour, dom, month, dow };
}
function cronMatches(parts, cron) {
  const { minute, hour, dom, month, dow } = cron;
  const dayMatches = dom.wildcard || dow.wildcard ? dom.values.has(parts.day) && dow.values.has(parts.weekday) : dom.values.has(parts.day) || dow.values.has(parts.weekday);
  return minute.values.has(parts.minute) && hour.values.has(parts.hour) && month.values.has(parts.month) && dayMatches;
}

function makeNextRun(spec) {
  return (after = new Date()) => {
    const afterMs = new Date(after).getTime();
    if (!Number.isFinite(afterMs)) throw new Error('Invalid next-run reference time.');
    if (spec.type === 'once') return new Date(spec.at);
    if (spec.type === 'interval') return new Date(afterMs + spec.intervalMinutes * MINUTE);
    const tz = spec.tz || 'UTC';
    const startMinute = Math.floor(afterMs / MINUTE) * MINUTE + MINUTE;
    if (spec.type === 'daily' || spec.type === 'weekly') {
      const horizon = startMinute + 370 * DAY;
      for (let time = startMinute; time <= horizon; time += MINUTE) {
        const parts = localParts(new Date(time), tz);
        const targetTime = spec.at || '00:00';
        const timeMatches = parts.hour === Number(targetTime.slice(0, 2)) && parts.minute === Number(targetTime.slice(3));
        const dayMatches = spec.type === 'daily' || spec.day === 'weekday' ? (spec.type === 'daily' || (parts.weekday >= 1 && parts.weekday <= 5))
          : spec.day === 'weekend' ? (parts.weekday === 0 || parts.weekday === 6)
            : parts.weekday === WEEKDAYS.indexOf(spec.day);
        if (timeMatches && dayMatches) return new Date(time);
      }
      throw new Error(`Could not find the next ${spec.type} run in ${tz}.`);
    }
    if (spec.type === 'cron') {
      const cron = compileCron(spec.cron);
      const seconds = [...cron.seconds.values].sort((a, b) => a - b);
      const start = Math.floor(afterMs / MINUTE) * MINUTE;
      const horizon = start + 5 * 366 * DAY;
      for (let minuteTime = start; minuteTime <= horizon; minuteTime += MINUTE) {
        const parts = localParts(new Date(minuteTime), tz);
        if (!cronMatches(parts, cron)) continue;
        for (const second of seconds) {
          const candidate = minuteTime + second * 1000;
          if (candidate <= afterMs) continue;
          // The local minute fields are unchanged for every second within this minute.
          return new Date(candidate);
        }
      }
      throw new Error(`No occurrence found within the supported horizon for: ${spec.cron.join(' ')}`);
    }
    throw new Error(`Unknown schedule type: ${spec.type}`);
  };
}

export function normalizeSchedule(phrase) {
  return String(phrase ?? '').toLowerCase().replace(/[^a-z0-9:*\/\s-]/g, ' ').replace(/\s+/g, ' ').trim();
}

export function parseSchedule(phrase, timezone = 'UTC', now = new Date()) {
  if (timezone && typeof timezone === 'object') {
    now = timezone.now ?? now;
    timezone = timezone.tz ?? 'UTC';
  }
  const tz = timezone || 'UTC';
  getFormatter(tz).format(new Date(now));
  const normalized = normalizeSchedule(phrase);
  const rawFields = parseCron(normalized);
  if (rawFields) {
    const cron = compileCron(rawFields);
    if (!cron) throw new UnsupportedScheduleError(normalized);
    const spec = { type: 'cron', cron: rawFields, tz };
    spec.nextRun = makeNextRun(spec);
    return spec;
  }

  // Preserve the relative-time prefix before removing filler words such as "in".
  const relative = normalized.match(/\bin\s+(\d+)\s*(min|mins|minute|minutes|hr|hrs|hour|hours|sec|seconds)?\b/);
  const every = parseInterval(normalized);
  const withoutFillers = normalized.replace(/\b(just|ping|me|please|the|a|at|on|for|my|remind|reminder|notify|alert|call)\b/g, ' ').replace(/\s+/g, ' ').trim();
  if (relative) {
    const amount = Number(relative[1]);
    const unit = relative[2] || 'minutes';
    const factor = /^(?:hr|hrs|hour|hours)$/.test(unit) ? 60 * MINUTE : /^(?:sec|seconds)$/.test(unit) ? 1000 : MINUTE;
    if (amount <= 0) throw new UnsupportedScheduleError(normalized);
    const spec = { type: 'once', at: new Date(new Date(now).getTime() + amount * factor).toISOString(), tz };
    spec.nextRun = makeNextRun(spec);
    return spec;
  }

  if (every === 1440 && /\bevery\s+day\b/.test(normalized) && !/\d/.test(normalized)) {
    const spec = { type: 'daily', at: null, tz };
    spec.nextRun = makeNextRun(spec);
    return spec;
  }
  if (every !== null && !/\bevery\s+day\s+at\b/.test(normalized)) {
    const spec = { type: 'interval', intervalMinutes: every, tz };
    spec.nextRun = makeNextRun(spec);
    return spec;
  }

  const time = parseTime(withoutFillers);
  const dayRelative = normalized.match(/\b(today|tomorrow)\b/)?.[1];
  const dowMatch = normalized.match(/\b(monday|tuesday|wednesday|thursday|friday|saturday|sunday|weekdays?|weekends?)s?\b/);
  const day = dowMatch?.[1]?.replace(/s$/, '');
  const dailyFrequency = /\b(daily|everyday|every\s+day)\b/.test(normalized);
  const weeklyFrequency = /\bweekly\b/.test(normalized);
  const current = localParts(new Date(now), tz);

  if (time && dayRelative) {
    const date = new Date(Date.UTC(current.year, current.month - 1, current.day + (dayRelative === 'tomorrow' ? 1 : 0)));
    const at = localDateTime(date.getUTCFullYear(), date.getUTCMonth() + 1, date.getUTCDate(), time.hour, time.minute, tz);
    const spec = { type: 'once', at: at.toISOString(), tz };
    spec.nextRun = makeNextRun(spec);
    return spec;
  }
  if (time && (dowMatch || weeklyFrequency)) {
    const weeklyDay = day === 'weekday' ? 'weekday' : day === 'weekend' ? 'weekend' : day || 'monday';
    const spec = { type: 'weekly', day: weeklyDay, at: time.value, tz };
    spec.nextRun = makeNextRun(spec);
    return spec;
  }
  if (time && (dailyFrequency || !dayRelative)) {
    const spec = { type: 'daily', at: time.value, tz };
    spec.nextRun = makeNextRun(spec);
    return spec;
  }
  if (dowMatch) {
    const spec = { type: 'weekly', day: day === 'weekday' ? 'weekday' : day === 'weekend' ? 'weekend' : day, at: null, tz };
    spec.nextRun = makeNextRun(spec);
    return spec;
  }
  if (dailyFrequency) {
    const spec = { type: 'daily', at: null, tz };
    spec.nextRun = makeNextRun(spec);
    return spec;
  }
  throw new UnsupportedScheduleError(normalized);
}

export function validateScheduleAtAdd(spec, now = new Date()) {
  if (spec.type === 'once' && new Date(spec.at).getTime() < new Date(now).getTime()) {
    const p = localParts(new Date(spec.at), spec.tz || 'UTC');
    const n = localParts(new Date(now), spec.tz || 'UTC');
    if (dateKey(p) === dateKey(n)) throw new Error('That time has already passed today');
  }
  return spec;
}
