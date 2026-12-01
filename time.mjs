export const iso = (time = Date.now()) => new Date(time).toISOString();
export function local(time, timezone) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: timezone, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(time));
  const p = Object.fromEntries(parts.map(({type,value}) => [type,value]));
  return p.year+'-'+p.month+'-'+p.day+'T'+p.hour+':'+p.minute+':'+p.second;
}
export const day = (date, offset) => iso(Date.parse(date+'T00:00:00Z') + offset*86400000).slice(0,10);
export function instant(date, clock, timezone) {
  const value = date+'T'+clock+':00';
  const target = Date.parse(value+'Z');
  let resolved = target;
  for (let i=0;i<4;i++) {
    const difference = target-Date.parse(local(resolved,timezone)+'Z');
    if (!difference) return iso(resolved);
    resolved += difference;
  }
  throw Object.assign(new Error('That local time does not exist in the configured timezone.'),{status:400});
}
export function shift(date, start, end, zone) {
  return [instant(date,start,zone),instant(start>end?day(date,1):date,end,zone)];
}
export const minutes = (from,to) => Math.max(0,Math.floor((Date.parse(to)-Date.parse(from))/60000));
