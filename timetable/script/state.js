import { lang, splitLanguage, role, locLabel } from './i18n.js';
import {
  org,
  orgOrder,
  shortOrgFor,
  buildOrgShortIndex,
  setOrgShortIndex,
} from './organization.js';
import { kind, min, order, scheduleBounds } from './schedule.js';
export let data = [],
  mode = 'all',
  noticeType = '',
  noticeText = '';
export let selectedOrg = '',
  selectedHour = null,
  baseRows = [],
  names = [],
  hours = [];
export const prefix = (r) => r.id.split('-')[0];
export const uniq = (xs) => [...new Set(xs)];
// Identical English source titles can refer to different Japanese topics. Keep the original topic as a qualifier.
let duplicates = new Set();
function indexTitles() {
  const map = new Map();
  for (const r of data) {
    const [ja, en] = splitLanguage(r.title),
      k = org(r) + '\0' + en;
    if (!map.has(k)) map.set(k, new Set());
    map.get(k).add(ja);
  }
  duplicates = new Set([...map].filter(([, v]) => v.size > 1).map(([k]) => k));
}
export function title(r) {
  const [ja, en] = splitLanguage(r.title);
  return lang === 'ja'
    ? ja
    : duplicates.has(org(r) + '\0' + en) && ja !== en
      ? en + ' — ' + ja
      : en;
}

function getRows(query, p) {
  const q = query.normalize('NFKC').toLowerCase().trim();
  return data
    .filter(
      (r) =>
        (!p || prefix(r) === p) &&
        q
          .split(/\s+/)
          .every((w) =>
            [
              r.title,
              r.id,
              r.location,
              locLabel(r.location),
              r.organization,
              org(r),
              shortOrgFor(org(r), 'ja'),
              shortOrgFor(org(r), 'en'),
              r.speaker,
              role(r),
            ]
              .join(' ')
              .normalize('NFKC')
              .toLowerCase()
              .includes(w),
          ),
    )
    .sort(order);
}

export function filterPrograms(query, group) {
  baseRows = getRows(query, group);
  names = uniq(baseRows.map(org)).sort(orgOrder);
  const bounds = scheduleBounds(baseRows);
  hours = [];
  if (bounds[0] != null) for (let h = bounds[0]; h < bounds[1]; h += 60) hours.push(h);
  if (!names.includes(selectedOrg)) selectedOrg = names[0] || '';
  if (!hours.includes(selectedHour)) selectedHour = hours[0] ?? null;
  const rows = mode === 'org' ? baseRows.filter((r) => org(r) === selectedOrg) : baseRows;
  const timed = rows.filter((r) => kind(r) === 'timed');
  const selectedRows =
    mode === 'hour'
      ? timed.filter(
          (r) =>
            selectedHour != null && min(r.start) < selectedHour + 60 && min(r.end) > selectedHour,
        )
      : rows;

  return { rows, timed, selectedRows };
}
export function selectView(next, targetOrg, hour) {
  if (targetOrg) selectedOrg = targetOrg;
  if (hour != null) selectedHour = hour;
  mode = next;
}
export function setNotice(type, text) {
  noticeType = type;
  noticeText = text;
}
export function replacePrograms(rows) {
  // Validate all overrides before replacing the currently displayed programs.
  const abbreviations = buildOrgShortIndex(rows);
  data = rows;
  setOrgShortIndex(abbreviations);
  indexTitles();

  mode = 'all';
  selectedOrg = '';
  selectedHour = null;
}
