#!/usr/bin/env node
// Season schedule tool for schedule.js (read by index.html).
//   node scripts/schedule.mjs apply <github-event.json>   apply an "Add / change an event" issue form
//   node scripts/schedule.mjs check                       validate schedule.js
//   node scripts/schedule.mjs list                        print the schedule
// apply writes a one-line-first markdown reply to .sched-result.md (success or the reason it failed).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FILE = path.join(ROOT, 'schedule.js');
const RESULT = path.join(ROOT, '.sched-result.md');

const TYPES = { dual: 'Dual', tournament: 'Tournament', qualifier: 'Qualifier', state: 'State', nationals: 'Nationals', meet: 'Track meet', event: 'Freestyle/Greco event', race: 'XC race' };
const FORM_TYPES = [   // form dropdown text → type (first match wins)
  [/^dual/i, 'dual'], [/^tournament/i, 'tournament'], [/qualifier|district/i, 'qualifier'], [/^state/i, 'state'],
  [/^nationals/i, 'nationals'], [/track/i, 'meet'], [/freestyle|greco/i, 'event'], [/xc|cross/i, 'race'],
];
const ONE_PER_SEASON = ['state', 'nationals'];
const MONTHS = ['jan','feb','mar','apr','may','jun','jul','aug','sep','oct','nov','dec'];
const DOW = ['Sun','Mon','Tue','Wed','Thu','Fri','Sat'];

const HEADER = `/* Season schedule: the plan reads this to set each week's events.
   Edited by the "Add / change an event" form (Issues -> New issue), or by hand.
   One event per line, strict JSON: date (first day) and end (last day, multi-day only) as YYYY-MM-DD.
   type: dual | tournament | qualifier | state | nationals | meet | event | race
   label: optional short generic name (no school names). Duals are 7 PM varsity. */
`;

class UserError extends Error {}

function isoOk(s) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const [y, m, d] = s.split('-').map(Number), t = new Date(Date.UTC(y, m - 1, d));
  return t.getUTCFullYear() === y && t.getUTCMonth() === m - 1 && t.getUTCDate() === d;
}
const toDate = s => { const [y, m, d] = s.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)); };
const iso = (y, m, d) => `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`;
const days = (a, b) => Math.round((toDate(b) - toDate(a)) / 864e5);
const pretty = s => { const t = toDate(s); return `${DOW[t.getUTCDay()]} ${MONTHS[t.getUTCMonth()][0].toUpperCase()}${MONTHS[t.getUTCMonth()].slice(1)} ${t.getUTCDate()}, ${t.getUTCFullYear()}`; };

// "2026-12-03", "Dec 3, 2026", "December 3 2026", "12/3/2026", "12/3/26", "Dec 3", "12/3" (no year → the date nearest today)
export function parseDate(raw, today = new Date()) {
  let s = String(raw || '').trim().replace(/\s+/g, ' ').replace(/(\d)(st|nd|rd|th)\b/gi, '$1')
    .replace(/^(mon|tue|wed|thu|fri|sat|sun)[a-z]*\.?,? /i, '')
    .replace(/,? (at )?(\d{1,2}(:\d\d)? ?[ap]\.?m\.?|\d{1,2}:\d\d)$/i, '');   // trailing time "7pm", "7:00 PM", "19:00"
  if (!s) return null;
  let y, m, d;
  let k = s.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/);
  if (k) [y, m, d] = [+k[1], +k[2], +k[3]];
  else if ((k = s.match(/^(\d{1,2}) ([a-z]{3,})\.?,? ?(\d{4})?$/i))) {      // "3 Dec 2026"
    const mi = MONTHS.indexOf(k[2].slice(0, 3).toLowerCase());
    if (mi < 0) return null;
    [m, d, y] = [mi + 1, +k[1], k[3] ? +k[3] : null];
  }
  else if ((k = s.match(/^(\d{1,2})[/.-](\d{1,2})(?:[/.-](\d{2}|\d{4}))?$/))) [m, d, y] = [+k[1], +k[2], k[3] ? +k[3] : null];
  else if ((k = s.match(/^([a-z]{3,})\.? (\d{1,2}),? ?(\d{4})?$/i))) {
    const mi = MONTHS.indexOf(k[1].slice(0, 3).toLowerCase());
    if (mi < 0) return null;
    [m, d, y] = [mi + 1, +k[2], k[3] ? +k[3] : null];
  } else return null;
  if (y != null && y < 100) y += 2000;
  if (y == null) {
    // no year: the first matching date on or after ~30 days ago (schedules are entered ahead of time)
    const floor = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate()) - 30 * 864e5;
    for (const yy of [today.getFullYear() - 1, today.getFullYear(), today.getFullYear() + 1, today.getFullYear() + 2]) {
      const c = iso(yy, m, d);
      if (isoOk(c) && toDate(c) >= floor) return c;
    }
    return null;
  }
  const out = iso(y, m, d);
  return isoOk(out) ? out : null;
}

export function cleanLabel(raw) {
  const s = String(raw || '').trim();
  if (!s || /^_?no response_?$/i.test(s)) return '';
  return s.replace(/[^\w &'().,/-]/g, '').replace(/\s+/g, ' ').trim().slice(0, 40).trim();
}

export function readSchedule(text = fs.readFileSync(FILE, 'utf8')) {
  const a = text.indexOf('['), b = text.lastIndexOf(']');
  if (a < 0 || b < a) throw new Error('schedule.js: no [ ... ] array found');
  const list = JSON.parse(text.slice(a, b + 1));
  if (!Array.isArray(list)) throw new Error('schedule.js: not an array');
  return list;
}

export function validate(list) {
  const errs = [];
  list.forEach((e, i) => {
    const at = `entry ${i + 1}`;
    if (!e || typeof e !== 'object') return errs.push(`${at}: not an object`);
    if (!isoOk(e.date)) errs.push(`${at}: bad date ${JSON.stringify(e.date)}`);
    if (!TYPES[e.type]) errs.push(`${at}: bad type ${JSON.stringify(e.type)}`);
    if (e.end != null && (!isoOk(e.end) || e.end < e.date || days(e.date, e.end) > 6)) errs.push(`${at}: bad end ${JSON.stringify(e.end)}`);
    if (e.label != null && (typeof e.label !== 'string' || e.label !== cleanLabel(e.label))) errs.push(`${at}: bad label`);
    const extra = Object.keys(e).filter(k => !['date', 'end', 'type', 'label'].includes(k));
    if (extra.length) errs.push(`${at}: unknown field(s) ${extra.join(', ')}`);
  });
  return errs;
}

export function render(list) {
  const sorted = list.slice().sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : a.type < b.type ? -1 : 1));
  const line = e => {
    const o = { date: e.date };
    if (e.end && e.end !== e.date) o.end = e.end;
    o.type = e.type;
    if (e.label) o.label = e.label;
    return '  ' + JSON.stringify(o);
  };
  return HEADER + 'window.GML_SCHEDULE = [\n' + sorted.map(line).join(',\n') + '\n];\n';
}

// GitHub issue-form body: "### Label\n\nvalue\n\n### Label ..."
export function parseForm(body) {
  const out = {};
  String(body || '').replace(/\r/g, '').split(/^### /m).slice(1).forEach(sec => {
    const nl = sec.indexOf('\n');
    const key = (nl < 0 ? sec : sec.slice(0, nl)).trim().toLowerCase();
    const val = (nl < 0 ? '' : sec.slice(nl + 1)).trim();
    out[key] = /^_no response_$/i.test(val) ? '' : val;
  });
  const pick = re => { const k = Object.keys(out).find(x => re.test(x)); return k ? out[k] : ''; };
  return { action: pick(/what to do/), type: pick(/event type/), date: pick(/^date/), end: pick(/last day/), label: pick(/short name/) };
}

const overlaps = (a, b) => a.date <= (b.end || b.date) && b.date <= (a.end || a.date);

export function applyForm(list, f, today = new Date()) {
  const action = /remove|delete/i.test(f.action) ? 'remove' : 'add';
  const tm = FORM_TYPES.find(([re]) => re.test(f.type || ''));
  if (!tm) throw new UserError(`I couldn't read the event type ${JSON.stringify(f.type || '')}. Pick one from the list.`);
  const type = tm[1];
  const date = parseDate(f.date, today);
  if (!date) throw new UserError(`I couldn't read the date ${JSON.stringify(f.date || '')}. Use something like **Dec 3, 2026** or **2026-12-03**.`);
  let end = f.end ? parseDate(f.end, toDate(date)) : null;
  if (f.end && !end) throw new UserError(`I couldn't read the last day ${JSON.stringify(f.end)}. Use something like **Dec 12, 2026**, or leave it empty.`);
  if (end && end < date) throw new UserError(`The last day (${pretty(end)}) is before the first day (${pretty(date)}).`);
  if (end && days(date, end) > 6) throw new UserError('An event can be at most 7 days long.');
  if (end === date) end = null;
  let label = cleanLabel(f.label);
  if (label.toLowerCase() === TYPES[type].toLowerCase()) label = '';
  const when = end ? `${pretty(date)} – ${pretty(end)}` : pretty(date);

  if (action === 'remove') {
    const hit = list.filter(e => e.type === type && overlaps(e, { date, end }));
    if (!hit.length) {
      const near = list.filter(e => overlaps(e, { date, end })).map(e => `${TYPES[e.type]} ${pretty(e.date)}`);
      throw new UserError(`There is no ${TYPES[type]} on ${when}.` + (near.length ? ` On that date: ${near.join(', ')}.` : ''));
    }
    const kept = list.filter(e => !hit.includes(e));
    return { list: kept, msg: `✅ Removed **${TYPES[type]}** on ${hit.map(e => e.end ? `${pretty(e.date)} – ${pretty(e.end)}` : pretty(e.date)).join(', ')}.` };
  }

  const ent = { date, type };
  if (end) ent.end = end;
  if (label) ent.label = label;
  let replaced = [];
  let next = list;
  if (ONE_PER_SEASON.includes(type)) {
    // one state / one nationals per season: a new one replaces the one within ~6 months
    replaced = list.filter(e => e.type === type && Math.abs(days(e.date, date)) < 180);
    next = list.filter(e => !replaced.includes(e));
  }
  const dup = next.find(e => e.type === type && overlaps(e, ent));
  if (dup) throw new UserError(`A ${TYPES[type]} is already on the schedule for ${dup.end ? `${pretty(dup.date)} – ${pretty(dup.end)}` : pretty(dup.date)}. To change it, remove it first, then add the new one.`);
  const clash = next.filter(e => overlaps(e, ent)).map(e => `${TYPES[e.type]} ${pretty(e.date)}`);
  const notes = [];
  if (replaced.length) notes.push(`Replaced the old ${TYPES[type]} dates (${replaced.map(e => e.end ? `${pretty(e.date)} – ${pretty(e.end)}` : pretty(e.date)).join(', ')}).`);
  if (clash.length) notes.push(`Heads-up: also on that date: ${clash.join(', ')}.`);
  const dows = []; for (let i = 0; i <= days(date, end || date); i++) dows.push((toDate(date).getUTCDay() + i) % 7);
  const wrestle = ['dual', 'tournament', 'qualifier'].includes(type);
  if (wrestle && dows.includes(0)) notes.push('Sunday competition: no Sunday lift that day. The plan moves it to Monday when the next competition is at least 4 days away; otherwise the weekday lift is the lift that week.');
  // the planner only reads wrestling events in folkstyle season (Nov – mid-Mar), and track/freestyle/XC events outside it
  const mo = toDate(date).getUTCMonth() + 1, dd = toDate(date).getUTCDate();
  const folk = mo === 11 || mo === 12 || mo <= 2 || (mo === 3 && dd <= 20);
  if (wrestle && !folk) notes.push('⚠️ Outside folkstyle season the plan only reads **Freestyle/Greco event** (Sat/Sun), **Track meet** and **XC race**. Use one of those, or set that week by hand with **Set events** on the phone.');
  if (!wrestle && folk && !ONE_PER_SEASON.includes(type)) notes.push('⚠️ In folkstyle season the plan only reads duals, tournaments and qualifiers, so this event will not change the week. Set that week by hand with **Set events** on the phone.');
  if (type === 'dual' && dows.some(x => x === 5 || x === 6)) notes.push('A Friday or Saturday dual is planned like a tournament day (no lifting the day before).');
  const unplanned = (type === 'race' && dows.some(x => x !== 6)) || (type === 'event' && dows.some(x => x >= 1 && x <= 5)) || (type === 'meet' && dows.includes(0));
  if (unplanned) notes.push(`⚠️ The plan does not adjust the week for this event on that weekday. Open that week on the page and use **Set events** on the phone.`);
  if (days(new Date().toISOString().slice(0, 10), date) < -3 && (!end || days(new Date().toISOString().slice(0, 10), end) < -3)) notes.push('⚠️ That date is in the past, so it will not change any upcoming week. Check the year.');
  return { list: next.concat([ent]), msg: `✅ Added **${TYPES[type]}${label ? ' · ' + label : ''}** on ${when}.` + (notes.length ? '\n\n' + notes.join('\n') : '') };
}

function main() {
  const [cmd, arg] = process.argv.slice(2);
  if (cmd === 'check') {
    const errs = validate(readSchedule());
    if (errs.length) { console.error(errs.join('\n')); process.exit(1); }
    console.log('schedule.js OK');
    return;
  }
  if (cmd === 'list') { readSchedule().forEach(e => console.log(`${e.date}${e.end ? '..' + e.end : ''}  ${TYPES[e.type] || e.type}${e.label ? ' · ' + e.label : ''}`)); return; }
  if (cmd === 'apply') {
    try {
      const ev = JSON.parse(fs.readFileSync(arg, 'utf8'));
      const f = parseForm(ev.issue && ev.issue.body);
      const before = readSchedule();
      const { list, msg } = applyForm(before, f, new Date());
      const errs = validate(list);
      if (errs.length) throw new Error('validation failed after the change: ' + errs.join('; '));
      fs.writeFileSync(FILE, render(list));
      fs.writeFileSync(RESULT, msg + '\n\nThe plan updates on the site in a minute or two.\n');
      console.log(msg);
    } catch (e) {
      const user = e instanceof UserError;
      fs.writeFileSync(RESULT, `❌ ${user ? e.message : 'Something went wrong: ' + e.message}\n\nNothing was changed. Fix it and submit the form again.\n`);
      console.error(e.message);
      process.exit(1);
    }
    return;
  }
  console.error('usage: schedule.mjs apply <event.json> | check | list');
  process.exit(2);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
