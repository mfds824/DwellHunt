/* A buyer's own time beside Sri Lanka time. The same rules as Apps Script Leads.gs (dhLeadLocal_ and the functions after it). */
export const HOME_ZONE = 'Asia/Colombo';
const clocks = {}, DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'], MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
/** The time zone of this device. The buyer can change it on the form. */
export const buyerTimeZone = () => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || HOME_ZONE; } catch { return HOME_ZONE; } };
/** A moment on the clock of a time zone: { day: '2026-12-26', date: 'Sat 26 Dec', time: '9:00 am', minutes }, or null for an unknown zone. */
export function localTime(ms, zone) {
  try {
    const clock = clocks[zone] = clocks[zone] || new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' });
    const p = {}; clock.formatToParts(ms).forEach(x => { p[x.type] = x.value; });
    const h = Number(p.hour) % 24, day = `${p.year}-${p.month}-${p.day}`;
    return { day, time: `${h % 12 || 12}:${p.minute} ${h < 12 ? 'am' : 'pm'}`, minutes: h * 60 + Number(p.minute), date: `${DAYS[new Date(day + 'T00:00:00Z').getUTCDay()]} ${Number(p.day)} ${MONTHS[Number(p.month) - 1]}` };
  } catch { return null; }
}
export const placeName = zone => ({ 'Asia/Colombo': 'Sri Lanka', 'Asia/Kolkata': 'India', 'Asia/Calcutta': 'India' })[zone] || String(zone).split('/').pop().replace(/_/g, ' ');
/** True when the clock there shows the same as in Sri Lanka, or the zone is not known. */
export function sameTime(ms, zone) { const a = zone ? localTime(ms, zone) : null, b = localTime(ms, HOME_ZONE); return !a || (a.day === b.day && a.time === b.time); }
/** "9:00 am in London", with the day in front when it is another day there; '' when it is the same as in Sri Lanka. */
export function theirTime(ms, zone) {
  if (!Number.isFinite(ms) || sameTime(ms, zone)) return '';
  const a = localTime(ms, zone);
  return `${a.day === localTime(ms, HOME_ZONE).day ? '' : a.date + ', '}${a.time} in ${placeName(zone)}`;
}
/** Places for the form's list: [[group, [[zone, label]]]]. The usual ones first, then every other zone this browser knows. */
const USUAL = ['Asia/Colombo', 'Europe/London', 'Asia/Dubai', 'Asia/Qatar', 'Asia/Riyadh', 'Asia/Kuwait', 'Asia/Muscat', 'Australia/Melbourne', 'Australia/Sydney', 'Australia/Perth', 'Pacific/Auckland',
  'America/Toronto', 'America/Vancouver', 'America/New_York', 'America/Chicago', 'America/Los_Angeles', 'Europe/Paris', 'Europe/Rome', 'Europe/Berlin', 'Europe/Zurich', 'Asia/Singapore', 'Asia/Kuala_Lumpur', 'Asia/Tokyo', 'Asia/Seoul', 'Indian/Maldives', 'Asia/Kolkata'];
export function zoneChoices(current) {
  let all = []; try { all = Intl.supportedValuesOf('timeZone'); } catch { /* an older browser offers the usual places */ }
  const usual = USUAL.includes(current) ? USUAL : [current, ...USUAL], byName = (a, b) => a[1].localeCompare(b[1]);
  const rest = all.filter(z => z.includes('/') && !z.startsWith('Etc/') && !usual.includes(z)).map(z => [z, `${placeName(z)} (${z.split('/')[0]})`]).sort(byName);
  return [['Often chosen', usual.map(z => [z, placeName(z)])], ...(rest.length ? [['All places', rest]] : [])];
}

/** Before 7 am or after 9 pm on the buyer's clock. Never for a buyer on Sri Lanka time. */
export function isNight(iso, zone) { const ms = Date.parse(iso), a = zone && localTime(ms, zone); return !!a && !sameTime(ms, zone) && (a.minutes < 420 || a.minutes > 1260); }
/** One day's times split into the buyer's daytime and night: { day: [iso], night: [iso] }. */
export const dayAndNight = (slots, zone) => ({ day: slots.filter(x => !isNight(x, zone)), night: slots.filter(x => isNight(x, zone)) });
/** The day to open first: the first one with a daytime slot, or the first day when every time is at night. */
export const firstGoodDay = (days, zone) => Math.max(0, days.findIndex(d => d.slots.some(x => !isNight(x, zone))));
/** The next time to mention: the first in the buyer's daytime, or simply the first. */
export const nextGoodTime = (slots, zone) => { const all = [...slots].sort(); return all.find(x => !isNight(x, zone)) || all[0]; };

/* "Send 3 times": the same rules and words as Apps Script AgentTimes.gs (dhThreePick_, dhThreeTimes_ and dhThreeText_). */
export function pickThree(slots, zone, now = Date.now()) {
  const days = [], ok = slots.filter(x => Date.parse(x) > now).sort().map(iso => ({ iso, at: localTime(Date.parse(iso), zone || HOME_ZONE) })).filter(x => x.at && x.at.minutes >= 420 && x.at.minutes <= 1260);
  ok.forEach(x => { const last = days[days.length - 1]; if (last && last[0].at.day === x.at.day) last.push(x); else days.push([x]); });
  // Three different days, and an early, a middle and a late time.
  const out = days.slice(0, 3).map((d, n) => d[n === 0 ? 0 : n === 1 ? Math.floor((d.length - 1) / 2) : d.length - 1].iso);
  ok.forEach(x => { if (out.length < 3 && !out.includes(x.iso)) out.push(x.iso); });
  return out.sort();
}
/** type: video, visit or question. { kind, times, free }; free = how many times there were before the buyer's night was left out. */
export function threeTimes(type, zone, free, now = Date.now()) {
  const abroad = !!zone && !sameTime(now, zone);
  const kind = type !== 'question' ? type : (abroad ? free.slots.length > 0 : !free.visitSlots.length) ? 'video' : 'visit';
  const slots = kind === 'video' ? free.slots : free.visitSlots;
  return { kind, times: pickThree(slots, zone, now), free: slots.length };
}
export function threeText(agent, name, home, zone, pick) {
  const first = String(name || '').trim().split(/\s+/)[0], one = pick.times.length === 1, at = one ? 'at this time:' : 'at one of these times:';
  const line = (iso, i) => { const ms = Date.parse(iso), a = localTime(ms, zone || HOME_ZONE), b = localTime(ms, HOME_ZONE);
    return `${i + 1}. ${a.date}, ${a.time}${sameTime(ms, zone) ? '' : ` (${a.day === b.day ? '' : b.date + ', '}${b.time} in Sri Lanka)`}`; };
  return [`Hello${first ? ' ' + first : ''}, this is ${agent.name}${agent.agency && agent.agency !== agent.name ? ' from ' + agent.agency : ''}.`,
    home ? pick.kind === 'video' ? `I can show you "${home}" on a video call ${at}` : `You can visit "${home}" ${at}` : pick.kind === 'video' ? `We can talk on a video call ${at}` : `We can meet ${at}`,
    ...pick.times.map(line), `Times are ${placeName(zone || HOME_ZONE)} time.`, one ? 'Does it suit you? I will confirm it with you.' : 'Which one suits you? I will confirm it with you.'].join('\n');
}
