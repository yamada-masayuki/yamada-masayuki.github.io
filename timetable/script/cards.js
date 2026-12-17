import { el, btn, platformLabel, groupName } from './dom.js';
import { t, cls } from './i18n.js';
import { org, orgLabel, orgOrder } from './organization.js';
import { title, prefix, uniq, selectedHour } from './state.js';
import { clock, min, kind } from './schedule.js';
import { showDetail } from './dialog.js';
function card(r, showOrg = true) {
  const b = btn('', () => showDetail(r), 'item hourcard ' + cls(r.location));
  b.dataset.id = r.id;
  const meta = el('span', 'meta card-meta');
  meta.append(el('span', 'card-time', r.start + '–' + r.end), platformLabel(r.location));
  if (showOrg) b.append(el('span', 'orgtag', orgLabel(org(r))));
  b.append(meta, el('b', 'name', title(r)));
  if (r.speaker) b.append(el('span', 'speaker', r.speaker));
  if (r.capacity_display) b.append(el('span', 'meta', t('capacity') + ': ' + r.capacity_display));
  return b;
}
// Choose columns from the hour container width, not the number of events.
// 270px target minimum, 6px gap, 2px padding on each side; at least two columns on desktop.
function hourColumnCount(containerWidth) {
  return Math.max(2, Math.floor((containerWidth - 4 + 6) / (270 + 6)));
}
function renderCards(rs, caption) {
  if (!rs.length) return null;
  const parent = el('section', 'hoursection'),
    head = el('h2', 'hourheading');
  head.append(el('span', '', caption), el('small', '', String(rs.length)));
  parent.append(head);
  const groups = new Map();
  for (const row of rs) {
    const name = org(row);
    if (!groups.has(name)) groups.set(name, []);
    groups.get(name).push(row);
  }
  for (const name of [...groups.keys()].sort(orgOrder)) {
    const entries = groups.get(name);
    entries.sort((a, b) => min(a.start) - min(b.start));
    const section = el('section', 'hour-org'),
      heading = el('h3', 'hour-org-title'),
      grid = el('div', 'hourgrid');
    const count = entries.length + (entries.length === 1 ? t('singleCount') : t('count'));
    heading.append(el('span', '', orgLabel(name)), el('small', '', count));
    for (const row of entries) grid.append(card(row, false));
    section.append(heading, grid);
    parent.append(section);
  }
  return parent;
}
// All-day programs are a normal, permanently visible section. Only unspecified
// times keep the existing expandable details element.
export function appendUntimed(rs, k, parent, collapsed) {
  if (!rs.length) return;
  const allDay = k === 'allDay',
    d = el(allDay ? 'section' : 'details', allDay ? 'untimed allday' : 'untimed');
  if (!allDay) d.open = !collapsed;
  d.append(
    el(
      allDay ? 'h3' : 'summary',
      allDay ? 'untimed-title' : '',
      t(k) + ' · ' + rs.length + t('count'),
    ),
  );
  const list = el('div', 'hourgrid');
  rs.forEach((r) => list.append(card(r)));
  d.append(list);
  parent.append(d);
}

export function renderHour(content, rows, selectedRows) {
  const body = el('div', 'hourcontent');
  if (selectedHour != null) {
    body.append(el('h2', 'focusTitle', clock(selectedHour) + ' – ' + clock(selectedHour + 60)));
    // Both counts use the same filtered programs that are rendered below.
    const underway = selectedRows.filter((r) => min(r.start) < selectedHour).length;
    const starting = selectedRows.length - underway;
    const summary = el('dl', 'hour-summary');
    summary.append(
      el('dt', '', t('timeActive')),
      el('dd', 'underway-count', String(underway)),
      el('dt', '', t('timeStarts')),
      el('dd', 'starting-count', String(starting)),
    );
    body.append(summary);
  } else body.append(el('p', 'empty', t('noHours')));
  for (const g of uniq(rows.map(prefix)).sort()) {
    const list = selectedRows.filter((r) => prefix(r) === g);
    body.append(el('h2', 'section-title group-title', groupName(g)));
    const ongoing = list.filter((r) => min(r.start) < selectedHour),
      starting = list.filter((r) => min(r.start) >= selectedHour);
    for (const [entries, label] of [
      [ongoing, t('timeActive')],
      [starting, t('timeStarts')],
    ]) {
      const c = renderCards(entries, label);
      if (c) body.append(c);
    }
    if (selectedHour != null && !list.length) body.append(el('p', 'empty', t('noHourPrograms')));
    const rest = rows.filter((r) => prefix(r) === g);
    appendUntimed(
      rest.filter((r) => kind(r) === 'allDay'),
      'allDay',
      body,
      true,
    );
    appendUntimed(
      rest.filter((r) => kind(r) === 'unknown'),
      'unknown',
      body,
      true,
    );
  }
  content.append(body);
  // Measure only after attaching the container. Existing resize handling rerenders
  // this view, so the shared column count follows the available width.
  if (matchMedia('(min-width:601px)').matches) {
    body.style.setProperty('--hour-columns', String(hourColumnCount(body.clientWidth)));
  }
}
