const min = (s) => {
    const [h, m] = s.split(':').map(Number);
    return h * 60 + m;
  },
  clock = (n) =>
    String(Math.floor(n / 60)).padStart(2, '0') + ':' + String(n % 60).padStart(2, '0');
const kind = (r) =>
  r.start === '00:00' && r.end === '23:59'
    ? 'allDay'
    : min(r.end) <= min(r.start)
      ? 'unknown'
      : 'timed';
const order = (a, b) =>
  min(a.start) - min(b.start) ||
  min(a.end) - min(b.end) ||
  a.id.localeCompare(b.id, 'ja', { numeric: true });
function scheduleBounds(rows) {
  const ts = rows.filter((r) => kind(r) === 'timed');
  return ts.length
    ? [
        Math.floor(Math.min(...ts.map((r) => min(r.start))) / 60) * 60,
        Math.ceil(Math.max(...ts.map((r) => min(r.end))) / 60) * 60,
      ]
    : [null, null];
}
// Same lane assignment used for live schedule and map: no overlaps between cards in a lane.
function arrange(items) {
  const ends = [],
    placed = [];
  for (const r of items.slice().sort(order)) {
    let i = ends.findIndex((e) => e <= min(r.start));
    if (i < 0) i = ends.length;
    ends[i] = min(r.end);
    placed.push({ r, lane: i });
  }
  return { lanes: ends.length, placed };
}
// A shared minute grid keeps overlapping cards, half-hour rules and scroll anchors aligned.
function makeTimeAxis(start, end, scale, scheduled, compress) {
  const intervals = scheduled.map(r => [min(r.start), min(r.end)]);
  const bands = [];
  const rates = [];
  for (let h = start; h < end; h += 60) {
    const compressed = compress && !intervals.some(([a, b]) => a < h + 60 && b > h);
    bands.push({ start: h, end: h + 60, compressed });
    rates.push(...Array(60).fill(compressed ? scale / 2 : scale));
  }

  // Allocate 63px for time + three title lines and 2px between cards.
  // Shorter intervals go first so longer ones reuse any space already added.
  const minimum = 65;
  const short = intervals.filter(([a, b]) => (b - a) * scale < minimum && b > start && a < end);
  short.sort(([a, b], [c, d]) => (b - a) - (d - c) || a - c);
  for (const [a, b] of short) {
    const from = Math.max(a, start) - start, to = Math.min(b, end) - start;
    let height = (b - a - (to - from)) * scale;
    for (let i = from; i < to; i++) height += rates[i];
    if (height >= minimum) continue;
    const extra = (minimum - height) / (b - a);
    for (let i = from; i < to; i++) rates[i] += extra;
  }

  const offsets = [0];
  for (const rate of rates) offsets.push(offsets.at(-1) + rate);
  const position = minute => {
    const i = Math.max(0, Math.min(rates.length - 1, Math.floor(minute - start)));
    return offsets[i] + (minute - start - i) * rates[i];
  };
  const minuteAt = offset => {
    let i = offsets.findIndex(y => y > offset);
    i = i < 0 ? rates.length - 1 : Math.max(0, i - 1);
    return start + i + (offset - offsets[i]) / rates[i];
  };
  for (const band of bands) {
    band.y = position(band.start);
    band.height = position(band.end) - band.y;
  }
  const variable = short.length > 0 || bands.some(b => b.compressed);
  return { bands, variable, height: offsets.at(-1), position, minuteAt };
}
export { min, clock, kind, order, scheduleBounds, arrange, makeTimeAxis };
