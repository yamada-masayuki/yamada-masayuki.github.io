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
// Piecewise time axis: only completely empty, whole-hour bands may be half height.
// Use the same forward/inverse mapping for cards, rail ticks and scroll anchors.
function makeTimeAxis(start, end, scale, scheduled, compress) {
  const bands = [];
  let y = 0;
  for (let h = start; h < end; h += 60) {
    const compressed = compress && !scheduled.some((r) => min(r.start) < h + 60 && min(r.end) > h);
    const rate = scale * (compressed ? 0.5 : 1),
      height = 60 * rate;
    bands.push({ start: h, end: h + 60, y, height, rate, compressed });
    y += height;
  }
  const variable = bands.some((b) => b.compressed);
  const position = (minute) => {
    if (!variable) return (minute - start) * scale;
    const b = bands.find((b) => minute < b.end) || bands.at(-1);
    return b.y + (minute - b.start) * b.rate;
  };
  const minuteAt = (offset) => {
    if (!variable) return start + offset / scale;
    const b = bands.find((b) => offset < b.y + b.height) || bands.at(-1);
    return b.start + (offset - b.y) / b.rate;
  };
  return { bands, variable, height: variable ? y : (end - start) * scale, position, minuteAt };
}
export { min, clock, kind, order, scheduleBounds, arrange, makeTimeAxis };
