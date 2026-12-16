import { loadData, parseCSV } from './data.js';
import { configureLocale, selectLanguage, lang, t, jp } from './i18n.js';
import { configureOrganizations, orgLabel, shortOrg } from './organization.js';
import { clock } from './schedule.js';
import { $, el, btn, groupName } from './dom.js';
import { bindDialogs, refreshDetail, openOrgDialog } from './dialog.js';
import { renderSchedule } from './timeline.js';
import { renderHour } from './cards.js';
import {
  data,
  mode,
  noticeType,
  noticeText,
  selectedOrg,
  selectedHour,
  names,
  hours,
  prefix,
  uniq,
  filterPrograms,
  selectView,
  setNotice,
  replacePrograms,
} from './state.js';
let layout = null,
  mapModel = null,
  mapGroup = '',
  lastAll = { x: 0, y: 0, org: '' },
  lastGrid = null,
  drag = null;
const viewport = $('viewport'),
  content = $('content'),
  map = $('minimap'),
  thumb = $('mapThumb');
const prefersReduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
function options(id, values, label, chosen, formatter = (v) => v) {
  const s = $(id);
  s.replaceChildren(new Option(label, ''), ...values.map((v) => new Option(formatter(v), v)));
  s.value = values.includes(chosen) ? chosen : '';
}
function filters(reset = false) {
  const ps = uniq(data.map(prefix)).sort();
  options(
    'prefix',
    ps,
    t('allPrefix'),
    reset ? ps[0] : $('prefix').value,
    (v) => t('prefix') + ' ' + v,
  );
}
function updateUI() {
  document.documentElement.lang = lang;
  document.title = t('brand');
  document.querySelectorAll('[data-i]').forEach((n) => (n.textContent = t(n.dataset.i)));
  $('ja').setAttribute('aria-pressed', lang === 'ja');
  $('en').setAttribute('aria-pressed', lang === 'en');
  $('prefix').setAttribute('aria-label', t('prefix'));
  $('query').placeholder = t('placeholder');
  $('query').setAttribute('aria-label', t('search'));
  $('clearSearch').setAttribute('aria-label', t('clearSearch'));
  $('clearSearch').title = t('clearSearch');
  $('clearFilter').setAttribute('aria-label', t('clearFilter'));
  $('clearFilter').title = t('clearFilter');
  $('notice').className = 'note' + (noticeType === 'error' ? ' error' : '');
  $('notice').textContent = noticeType ? t(noticeType) + noticeText : '';
  map.setAttribute('aria-label', t('minimap') + ' · ' + t('dragHint'));
  document.querySelector('.modes').setAttribute('aria-label', t('view'));
}
function navigateToOrg(name) {
  switchMode('org', { org: name });
}
function arrow(direction, fn, disabled) {
  const b = btn(direction < 0 ? '‹' : '›', fn, 'arrow', t(direction < 0 ? 'previous' : 'next'));
  b.disabled = disabled;
  return b;
}
function renderNav() {
  const nav = $('navigation');
  nav.replaceChildren();
  nav.className = 'navigation ' + (mode === 'org' ? 'orgnav' : '');
  for (const [id, m] of [
    ['allMode', 'all'],
    ['orgMode', 'org'],
    ['hourMode', 'hour'],
  ])
    $(id).setAttribute('aria-pressed', String(mode === m));
  // The overview uses its own table and minimap for navigation; no extra toolbar is needed.
  nav.hidden = mode === 'all';
  if (mode === 'all') return;
  const back = btn('↖ ' + t('whole'), () => switchMode('all'), 'navall', t('returnAll'));
  nav.append(back);
  const values = mode === 'org' ? names : hours,
    selected = mode === 'org' ? selectedOrg : selectedHour,
    idx = values.indexOf(selected),
    go = (v) => (mode === 'org' ? navigateToOrg(v) : switchMode('hour', { hour: v }));
  nav.append(arrow(-1, () => go(values[idx - 1]), idx <= 0));
  const chips = el('div', 'chips ' + (mode === 'hour' ? 'hourchips' : ''));
  for (const v of values) {
    const b = btn(mode === 'org' ? orgLabel(v) : clock(v), () => go(v));
    b.setAttribute('aria-pressed', String(selected === v));
    if (selected === v) b.dataset.current = '1';
    chips.append(b);
  }
  nav.append(
    chips,
    arrow(1, () => go(values[idx + 1]), idx < 0 || idx >= values.length - 1),
  );
  if (mode === 'org')
    nav.append(btn(t('orgList') + ' ▾', () => openOrgDialog(navigateToOrg), 'navall'));
  requestAnimationFrame(() => {
    const cur = chips.querySelector('[data-current]');
    if (cur)
      chips.scrollLeft =
        cur.offsetLeft - chips.offsetLeft - (chips.clientWidth - cur.clientWidth) / 2;
  });
}
function activeSheet() {
  const sheets = [...content.querySelectorAll('.sheet')],
    top = viewport.getBoundingClientRect().top;
  if (!sheets.length) return null;
  return sheets.find((s) => s.getBoundingClientRect().bottom > top + 25) || sheets.at(-1);
}
function anchor() {
  const s = activeSheet();
  if (!s || !layout) return null;
  const rail = s.querySelector('.rail');
  return {
    group: s.dataset.group,
    minute: layout.axes
      .get(s.dataset.group)
      .minuteAt(
        Math.max(0, viewport.getBoundingClientRect().top - rail.getBoundingClientRect().top),
      ),
  };
}
function restoreAnchor(a) {
  if (!a || !layout) return;
  const s =
    [...content.querySelectorAll('.sheet')].find((x) => x.dataset.group === a.group) ||
    content.querySelector('.sheet');
  if (!s) return;
  const rail = s.querySelector('.rail');
  const off =
    rail.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop;
  const sheetTop =
    s.getBoundingClientRect().top - viewport.getBoundingClientRect().top + viewport.scrollTop;
  viewport.scrollTop = Math.max(
    0,
    a.minute === layout.start
      ? sheetTop
      : off + layout.axes.get(s.dataset.group).position(a.minute),
  );
}
// Search styling is derived from the same normalized query as getRows().
function updateSearchState() {
  const raw = $('query').value,
    active = !!raw.normalize('NFKC').trim();
  $('searchline').classList.toggle('filter-active', active);
  $('clearSearch').hidden = raw.length === 0;
  $('filterSummary').classList.toggle('filter-active', active);
  $('filterSummary').hidden = !active;
  $('filterSummaryLabel').textContent = active ? t('filterOn') : '';
}
function render({ preserve = false, at = null, x = null, animate = false } = {}) {
  const oldX = viewport.scrollLeft,
    oldY = viewport.scrollTop;
  drag = null;
  map.classList.remove('dragging');
  const { rows, timed, selectedRows } = filterPrograms($('query').value, $('prefix').value);
  const hourCount = selectedRows.length;
  $('count').textContent =
    (mode === 'hour' ? hourCount : rows.length) + ' / ' + data.length + t('count');
  updateSearchState();
  renderNav();
  content.replaceChildren();
  content.classList.toggle('hourview', mode === 'hour');
  content.classList.toggle('orgview', mode === 'org');
  layout = null;
  mapModel = null;
  mapGroup = '';
  if (!rows.length) {
    if ($('prefix').value)
      content.append(el('h2', 'section-title group-title', groupName($('prefix').value)));
    content.append(el('div', 'empty', t('empty')));
  } else if (mode === 'hour') {
    renderHour(content, rows, selectedRows);
  } else {
    layout = renderSchedule(content, viewport, rows, timed, switchMode);
  }
  $('mapwrap').hidden = !(
    layout &&
    layout.width > 0 &&
    (mode === 'all' || layout.width > viewport.clientWidth - layout.rail)
  );
  if (at && mode !== 'hour') restoreAnchor(at);
  else viewport.scrollTop = preserve ? oldY : 0;
  viewport.scrollLeft = x ?? (preserve ? oldX : 0);
  if (animate && !prefersReduced()) {
    if (mode === 'org') {
      for (const node of content.querySelectorAll('.head,.track')) {
        node.animate(
          [
            { transform: 'scaleX(.94)', transformOrigin: 'left', opacity: 0.65 },
            { transform: 'scaleX(1)', opacity: 1 },
          ],
          { duration: 180, easing: 'ease-out' },
        );
      }
    } else
      content.animate(
        [
          { opacity: 0.55, transform: 'translateY(2px)' },
          { opacity: 1, transform: 'translateY(0)' },
        ],
        { duration: 160, easing: 'ease-out' },
      );
  }
  refreshMap(true);
}
function switchMode(next, { org: targetOrg, hour } = {}) {
  const prior = mode,
    a = anchor();
  if (
    prior === next &&
    (!targetOrg || targetOrg === selectedOrg) &&
    (hour == null || hour === selectedHour)
  )
    return;
  if (prior === 'all' && next !== 'all') {
    let x = viewport.scrollLeft;
    const c = targetOrg && layout?.columns.find((c) => c.name === targetOrg);
    if (c && (c.x + c.width <= x || c.x >= x + viewport.clientWidth - layout.rail)) x = c.x;
    lastAll = { x, y: viewport.scrollTop, org: targetOrg || selectedOrg };
  }
  if (prior !== 'hour' && next === 'hour') lastGrid = a;
  if (prior === 'hour' && next === 'hour' && hour === undefined) return;
  selectView(next, targetOrg, hour);
  if (next === 'all') {
    const restore =
      prior === 'hour'
        ? lastGrid
          ? { ...lastGrid, minute: selectedHour ?? lastGrid.minute }
          : null
        : a;
    render({ at: restore, x: lastAll.x, animate: true });
    if (prior === 'org' && selectedOrg !== lastAll.org && layout) {
      const c = layout.columns.find((c) => c.name === selectedOrg);
      if (c) viewport.scrollLeft = c.x;
    }
    refreshMap(true);
  } else if (next === 'org') {
    render({ at: prior === 'hour' ? lastGrid : a, animate: true });
  } else render({ animate: true });
}
// Organization navigation bar: readable 1–3 character aliases replace miniature events.
// Keep columns proportional except where a minimum label width is required.
// Piecewise mapping preserves the correspondence between the label strip and
// actual schedule coordinates, even when small columns need extra label width.
function labelSegments(cols, w) {
  const n = cols.length,
    total = cols.reduce((s, c) => s + c.width, 0);
  if (!n || !total) return [];
  const floor = Math.min(11.5, w / n);
  let remaining = w,
    weight = total,
    free = cols.map((c, i) => i),
    widths = Array(n).fill(0);
  while (free.length) {
    const tiny = free.filter((i) => weight && (remaining * cols[i].width) / weight < floor - 1e-7);
    if (!tiny.length) {
      for (const i of free)
        widths[i] = weight ? (remaining * cols[i].width) / weight : remaining / free.length;
      break;
    }
    for (const i of tiny) {
      widths[i] = floor;
      remaining -= floor;
      weight -= cols[i].width;
    }
    free = free.filter((i) => !tiny.includes(i));
  }
  let x = 0;
  return cols.map((c, i) => {
    const item = { ...c, px: x, pw: i === n - 1 ? w - x : widths[i] };
    x += item.pw;
    return item;
  });
}
function tableToMap(value) {
  const a = mapModel?.segments || [];
  if (!a.length) return 0;
  const s = a.find((c) => value <= c.x + c.width) || a.at(-1);
  return s.px + s.pw * Math.max(0, Math.min(1, (value - s.x) / s.width));
}
function mapToTable(value) {
  const a = mapModel?.segments || [];
  if (!a.length) return 0;
  const s = a.find((c) => value <= c.px + c.pw) || a.at(-1);
  return s.x + s.width * Math.max(0, Math.min(1, (value - s.px) / s.pw));
}
function makeMap(g) {
  if (!layout || !g) return null;
  const canvas = $('mapCanvas'),
    w = Math.max(1, map.clientWidth),
    h = Math.max(1, canvas.clientHeight),
    dpr = Math.max(1, window.devicePixelRatio || 1);
  canvas.width = Math.round(w * dpr);
  canvas.height = Math.round(h * dpr);
  const ctx = canvas.getContext('2d');
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, w, h);
  const segments = labelSegments(layout.columns, w);
  for (const [i, c] of segments.entries()) {
    ctx.fillStyle = i % 2 ? '#dce8ef' : '#f0f5f8';
    ctx.fillRect(c.px, 0, c.pw, h);
    ctx.strokeStyle = '#9cb4c5';
    ctx.lineWidth = 0.7;
    ctx.beginPath();
    ctx.moveTo(c.px + 0.5, 0);
    ctx.lineTo(c.px + 0.5, h);
    ctx.stroke();
    const label = shortOrg(c.name),
      chars = Array.from(label),
      size = Math.min(12, Math.max(7.5, c.pw - 1.3)),
      cx = c.px + c.pw / 2;
    ctx.save();
    ctx.beginPath();
    ctx.rect(c.px + 0.5, 0, Math.max(0, c.pw - 1), h);
    ctx.clip();
    ctx.fillStyle = '#183c55';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font =
      '700 ' +
      size +
      'px -apple-system,BlinkMacSystemFont,"Hiragino Kaku Gothic ProN",Meiryo,sans-serif';
    const measured = ctx.measureText(label).width,
      verticalSpan = Math.max(1, h - 8);
    if (measured <= c.pw - 2) {
      ctx.fillText(label, cx, h / 2);
    } else if (lang === 'ja' && jp(label)) {
      // Stack longer abbreviations around the same center, above the grip overlap.
      const fitSize = Math.min(size, verticalSpan / chars.length),
        line = Math.min(fitSize + 1, verticalSpan / chars.length);
      ctx.font =
        '700 ' +
        fitSize +
        'px -apple-system,BlinkMacSystemFont,"Hiragino Kaku Gothic ProN",Meiryo,sans-serif';
      chars.forEach((ch, j) => ctx.fillText(ch, cx, h / 2 + (j - (chars.length - 1) / 2) * line));
    } else {
      // Rotated Latin abbreviations are fitted to the centered safe height.
      if (measured > verticalSpan)
        ctx.font = '700 ' + (size * verticalSpan) / measured + 'px sans-serif';
      ctx.translate(cx, h / 2);
      ctx.rotate(-Math.PI / 2);
      ctx.fillText(label, 0, 0);
    }
    ctx.restore();
  }
  return { w, h, g, segments };
}
function refreshMap(force = false) {
  if ($('mapwrap').hidden || !layout) return;
  const sheet = activeSheet();
  if (!sheet) return;
  const g = sheet.dataset.group;
  if (force || !mapModel || g !== mapGroup || mapModel.w !== map.clientWidth) {
    mapModel = makeMap(g);
    mapGroup = g;
  }
  const max = Math.max(0, viewport.scrollWidth - viewport.clientWidth),
    usable = Math.min(layout.width, Math.max(1, layout.width - max)),
    start = Math.min(max, viewport.scrollLeft),
    end = Math.min(layout.width, start + usable);
  const left = tableToMap(start),
    tw = tableToMap(end) - left;
  thumb.style.width = Math.max(0, tw) + 'px';
  thumb.style.left = left + 'px'; // Keep arrows only when the thumb has space; the whole thumb remains draggable.
  thumb.classList.toggle('narrow-handle', tw < 38);
  map.classList.toggle('no-scroll', max <= 0);
  // Preserve a useful nonvisual scrollbar description without displaying organization counts.
  const visible = layout.columns.filter((c) => c.x + c.width > start + 0.5 && c.x < end - 0.5);
  const visibleNames = visible.map((c) => orgLabel(c.name)).join(lang === 'ja' ? '、' : ', ');
  map.setAttribute('aria-valuemin', '0');
  map.setAttribute('aria-valuemax', String(Math.round(max)));
  map.setAttribute('aria-valuenow', String(Math.round(viewport.scrollLeft)));
  map.setAttribute(
    'aria-valuetext',
    (!$('prefix').value ? groupName(g) + ' · ' : '') + (visibleNames || t('minimap')),
  );
  map.dataset.thumbWidth = tw;
  map.dataset.thumbLeft = left;
  map.dataset.visibleWidth = usable;
}
function dragTo(clientX) {
  if (!drag || !mapModel) return;
  const max = viewport.scrollWidth - viewport.clientWidth;
  if (max <= 0) return;
  const x = clientX - map.getBoundingClientRect().left;
  viewport.scrollLeft = Math.max(0, Math.min(max, mapToTable(x) - drag.offset));
  refreshMap();
}
map.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || !layout || !mapModel) return;
  const max = viewport.scrollWidth - viewport.clientWidth;
  if (max <= 0) return;
  e.preventDefault();
  map.focus({ preventScroll: true });
  const x = e.clientX - map.getBoundingClientRect().left,
    left = Number(map.dataset.thumbLeft),
    tw = Number(map.dataset.thumbWidth),
    usable = Number(map.dataset.visibleWidth);
  drag = {
    id: e.pointerId,
    offset: x >= left && x <= left + tw ? mapToTable(x) - viewport.scrollLeft : usable / 2,
  };
  map.setPointerCapture(e.pointerId);
  map.classList.add('dragging');
  dragTo(e.clientX);
});
map.addEventListener('pointermove', (e) => {
  if (drag?.id === e.pointerId) dragTo(e.clientX);
  else if (e.pointerType === 'mouse' && mapModel) {
    const px = e.clientX - map.getBoundingClientRect().left,
      c = mapModel.segments.find((c) => px >= c.px && px < c.px + c.pw);
    map.title = c ? orgLabel(c.name) : '';
  }
});
function finishDrag(e) {
  if (drag?.id === e.pointerId) {
    drag = null;
    map.classList.remove('dragging');
    if (map.hasPointerCapture(e.pointerId)) map.releasePointerCapture(e.pointerId);
  }
}
for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
  map.addEventListener(name, finishDrag);
map.addEventListener('keydown', (e) => {
  const step = Math.max(50, viewport.clientWidth * 0.4);
  let x = viewport.scrollLeft;
  switch (e.key) {
    case 'ArrowLeft':
      x -= step;
      break;
    case 'ArrowRight':
      x += step;
      break;
    case 'PageUp':
      x -= viewport.clientWidth;
      break;
    case 'PageDown':
      x += viewport.clientWidth;
      break;
    case 'Home':
      x = 0;
      break;
    case 'End':
      x = viewport.scrollWidth;
      break;
    default:
      return;
  }
  e.preventDefault();
  viewport.scrollLeft = x;
  refreshMap();
});
let frame = 0;
viewport.addEventListener(
  'scroll',
  () => {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      refreshMap();
    });
  },
  { passive: true },
);
function setLanguage(l) {
  selectLanguage(l);
  updateUI();
  filters();
  render({ preserve: true });
  refreshDetail();
}
async function initialize() {
  document.body.inert = true;
  $('notice').textContent = '読み込み中…';
  try {
    const resources = await loadData();
    configureLocale(resources);
    configureOrganizations(resources.master);
    replacePrograms(parseCSV(resources.csv));
  } finally {
    document.body.inert = false;
  }
  $('notice').textContent = '';

  $('allMode').onclick = () => switchMode('all');
  $('orgMode').onclick = () => switchMode('org');
  $('hourMode').onclick = () => switchMode('hour');
  bindDialogs();
  $('ja').onclick = () => setLanguage('ja');
  $('en').onclick = () => setLanguage('en');
  $('prefix').onchange = () => render();
  $('query').oninput = () => render();
  $('query').addEventListener('search', () => render());
  $('clearSearch').onclick = () => {
    $('query').value = '';
    render();
    $('query').focus({ preventScroll: true });
  };
  // Both clear controls remove the same keyword filter and return to the search field.
  $('clearFilter').onclick = $('clearSearch').onclick;
  $('query').addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('query').value) {
      e.preventDefault();
      $('clearSearch').click();
    }
  });

  $('import').onclick = () => $('file').click();
  $('file').onchange = async () => {
    try {
      if (!$('file').files.length) return;
      replacePrograms(parseCSV(await $('file').files[0].text()));
      filters(true);
      $('query').value = '';
      lastAll = { x: 0, y: 0, org: '' };
      lastGrid = null;
      setNotice('imported', ' (' + data.length + ')');
      render();
    } catch (e) {
      setNotice('error', e.message);
    } finally {
      updateUI();
      $('file').value = '';
    }
  };
  let resizeTimer;
  window.addEventListener('resize', () => {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(() => render({ at: anchor(), preserve: true }), 100);
  });
  updateUI();
  filters(true);
  render();
}
await initialize().catch((error) => {
  console.error(error);
  $('notice').textContent =
    '初期データを読み込めません。HTTPサーバー経由で開き、data/programs.csv と辞書のJSONファイルを確認してください。';
});
