import { el, btn, icon, platformLabel, groupName } from './dom.js';
import { t, cls } from './i18n.js';
import { org, orgLabel, orgOrder } from './organization.js';
import { title, prefix, uniq, mode, data, baseRows, selectedOrg } from './state.js';
import { clock, min, kind, scheduleBounds, arrange, makeTimeAxis } from './schedule.js';
import { showDetail } from './dialog.js';
import { appendUntimed } from './cards.js';
// Keep the full track for grid lines and headers. Only inset the timed events.
function eventInset(width, lanes, minLane) {
  if (width <= 550 || (lanes !== 1 && lanes !== 2)) return 0;
  // Reach 80% of the target margin at 950px and the full margin at 1020px.
  const progress = width <= 950 ? (width - 550) / 500 : Math.min(1, 0.8 + (width - 950) / 350);
  const target = width * (lanes === 1 ? 0.25 : 0.1) * progress;
  return Math.min(target, Math.max(0, (width - minLane * lanes) / 2));
}

export function geometry(
  timed,
  content,
  viewport,
  filtered = baseRows,
  organization = selectedOrg,
  maxWidth = Infinity,
  focusLanes = 0,
) {
  const css = getComputedStyle(document.documentElement),
    factor = 1,
    scale = parseFloat(css.getPropertyValue('--scale')) * factor,
    baseWidth = Math.round(parseFloat(css.getPropertyValue('--lane')) * factor),
    rail = parseFloat(css.getPropertyValue('--rail')),
    style = getComputedStyle(content),
    usable = Math.max(
      70,
      Math.min(maxWidth, viewport.clientWidth - parseFloat(style.paddingLeft) -
        parseFloat(style.paddingRight)) - rail - 2,
    );
  const [start, end] = scheduleBounds(filtered),
    groups = uniq(timed.map(prefix)).sort(),
    orgs = uniq(timed.map(org)).sort(orgOrder);
  const columns = orgs.map((name) => ({
    name,
    lanes: Math.max(
      1,
      ...groups.map((g) => arrange(timed.filter((r) => prefix(r) === g && org(r) === name)).lanes),
    ),
  }));
  const total = columns.reduce((s, c) => s + c.lanes, 0);
  // Focus view fits several concurrent lanes on screen; dense groups may still scroll.
  const minWidth = mode === 'org' ? Math.min(baseWidth, 96) : baseWidth;
  const perLane = usable / Math.max(1, total);
  const laneWidth = Math.max(minWidth, Number.isFinite(maxWidth) ? perLane : Math.floor(perLane));
  let x = 0;
  for (const c of columns) {
    c.x = x;
    c.width = laneWidth * c.lanes;
    x += c.width;
  }
  // Search may reduce the number of occupied lanes. Center the visible lanes together.
  const inset = mode === 'org' ? eventInset(x, focusLanes, baseWidth) : 0;
  // Search must not turn a genuinely occupied hour into a compressed gap.
  const axes = new Map(
    groups.map((g) => {
      const scheduled = data.filter(r => prefix(r) === g && kind(r) === 'timed' &&
        (mode !== 'org' || org(r) === organization));
      return [g, makeTimeAxis(start, end, scale, scheduled, mode === 'org')];
    }),
  );
  return {
    start,
    end,
    scale,
    laneWidth: inset ? (x - 2 * inset) / total : laneWidth,
    inset,
    width: x,
    columns,
    groups,
    rail,
    axes,
  };
}
function headerButton(label, open, klass, aria) {
  let touch = false;
  const button = btn(label, (event) => {
    const highlight = touch && event?.detail > 0;
    touch = false;
    open();
    if (!highlight) return;
    const selected = document.querySelector('#navigation .chips [data-current]');
    const target = selected?.querySelector('.hour-label') || selected;
    const ring = 'inset 0 0 0 3px #97e3ff';
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    target?.animate({ boxShadow: [ring, ring, reduced ? ring : 'inset 0 0 0 3px transparent'] }, 250);
  }, klass, aria);
  // Leave scrolling to the browser, which cancels the pointer when a pan starts.
  button.onpointerdown = (event) => {
    touch = event.pointerType === 'touch' && event.isPrimary;
    if (touch) button.classList.add('touching');
  };
  button.onpointerup = button.onlostpointercapture = () => button.classList.remove('touching');
  button.onpointercancel = () => {
    touch = false;
    button.classList.remove('touching');
  };
  return button;
}

function renderTimeline(rs, g, geo, switchMode) {
  const axis = geo.axes.get(g);
  const sheet = el('div', 'sheet');
  sheet.dataset.group = g;
  sheet.style.setProperty('--hour', 60 * geo.scale + 'px');
  const headers = el('div', 'headers'),
    rail = el('div', 'rail'),
    tracks = el('div', 'tracks'),
    corner = el('div', 'corner', t('time'));
  rail.style.height = axis.height + 'px';
  sheet.append(corner, headers, rail, tracks);
  for (const band of axis.bands) {
    const h = band.start,
      tick = el('div', 'tick' + (band.compressed ? ' compressed-hour' : ''));
    tick.style.top = axis.position(h) + 'px';
    tick.style.height = band.height + 'px';
    const b = headerButton(
      clock(h),
      () => switchMode('hour', { hour: h }),
      'tickbtn',
      t('viewHour') + ' ' + clock(h) + (band.compressed ? ' · ' + t('compressedHour') : ''),
    );
    if (band.compressed) b.title = t('compressedHour');
    b.append(icon());
    b.dataset.hour = h;
    tick.append(b);
    rail.append(tick);
  }
  for (const c of geo.columns) {
    const head = el('div', 'head'),
      track = el('div', 'track');
    head.style.width = track.style.width = c.width + 'px';
    head.dataset.org = track.dataset.org = c.name;
    track.style.height = axis.height + 'px';
    if (axis.variable) {
      track.classList.add('variable-axis');
      for (const band of axis.bands) {
        const cell = el('div', 'timeband' + (band.compressed ? ' compressed-band' : ''));
        cell.style.top = axis.position(band.start) + 'px';
        cell.style.height = band.height + 'px';
        cell.style.setProperty('--half-hour', (axis.position(band.start + 30) - band.y - 1) + 'px');
        cell.setAttribute('aria-hidden', 'true');
        track.append(cell);
      }
    }
    const { placed } = arrange(rs.filter((r) => org(r) === c.name));
    if (mode === 'org') {
      head.append(el('h3', 'org-heading', orgLabel(c.name)));
    } else {
      const b = headerButton(
        '',
        () => switchMode('org', { org: c.name }),
        'headbtn',
        t('viewOrg') + ' ' + orgLabel(c.name),
      );
      b.append(el('span', 'name', orgLabel(c.name)), icon());
      b.title = t('viewOrg') + ' · ' + orgLabel(c.name);
      head.append(b);
    }
    headers.append(head);
    for (const { r, lane } of placed) {
      const item = btn('', () => showDetail(r), 'event ' + cls(r.location));
      const duration = min(r.end) - min(r.start);
      item.dataset.id = r.id;
      item.style.top = axis.position(min(r.start)) + 1 + 'px';
      const height = axis.position(min(r.end)) - axis.position(min(r.start)) - 2;
      item.style.height = Math.max(1, height) + 'px';
      item.style.left = geo.inset + lane * geo.laneWidth + 2 + 'px';
      item.style.width = geo.laneWidth - 4 + 'px';
      if (duration <= 20) item.classList.add('short');
      else if (height < 68) item.classList.add('tight');
      item.append(el('time', '', r.start + '–' + r.end), el('b', 'event-title', title(r)));
      if (duration >= 35) item.append(platformLabel(r.location, 'evtloc'));
      item.title = r.start + '–' + r.end + ' ' + title(r);
      item.setAttribute('aria-label', item.title);
      track.append(item);
    }
    tracks.append(track);
  }
  return sheet;
}

export function renderSchedule(content, viewport, rows, timed, switchMode, maxWidth, focusLanes) {
  const layout = timed.length
    ? geometry(timed, content, viewport, baseRows, selectedOrg, maxWidth, focusLanes)
    : null;
  for (const g of uniq(rows.map(prefix)).sort()) {
    const subset = rows.filter((r) => prefix(r) === g),
      ts = subset.filter((r) => kind(r) === 'timed');
    const sec = el('section', 'section');
    sec.append(el('h2', 'section-title group-title', groupName(g)));
    if (mode === 'org')
      sec.append(
        el('h2', 'section-title', orgLabel(selectedOrg) + ' · ' + subset.length + t('count')),
      );
    if (ts.length) sec.append(renderTimeline(ts, g, layout, switchMode));
    appendUntimed(
      subset.filter((r) => kind(r) === 'allDay'),
      'allDay',
      sec,
      !!ts.length,
    );
    appendUntimed(
      subset.filter((r) => kind(r) === 'unknown'),
      'unknown',
      sec,
      !!ts.length,
    );
    content.append(sec);
  }
  // Read all flex heights before applying clamps, including cards with a platform label.
  const titles = [...content.querySelectorAll('.event-title')];
  const lines = titles.map(node =>
    Math.max(3, Math.floor((node.clientHeight + 0.5) / parseFloat(getComputedStyle(node).lineHeight))),
  );
  titles.forEach((node, i) => { node.style.webkitLineClamp = lines[i]; });
  return layout;
}
