import { createScrollHints } from './scrollHints.js';
import { loadData, parseCSV } from './data.js';
import { configureLocale, selectLanguage, lang, t } from './i18n.js';
import { configureOrganizations } from './organization.js';
import { $, el, groupName } from './dom.js';
import { bindDialogs, refreshDetail } from './dialog.js';
import { renderSchedule } from './timeline.js';
import { renderHour } from './cards.js';
import {
  data,
  mode,
  noticeType,
  noticeText,
  prefix,
  uniq,
  filterPrograms,
  focusColumns,
  setNotice,
  replacePrograms,
} from './state.js';
import { createNavigation } from './navigation.js';
import { createMinimap } from './minimap.js';

let layout = null;
const viewport = $('viewport'),
  content = $('content');
const view = { viewport, content, getLayout: () => layout };
const minimap = createMinimap(view);
const updateHints = createScrollHints(view);
const { bindNavigation, switchMode, renderNav, anchor, restoreAnchor, resetPosition } =
  createNavigation(view, render, minimap.refreshMap);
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
  $('moreLabel').setAttribute('aria-label', t('moreOptions'));
  $('searchToggle').setAttribute('aria-label', t('searchToggle'));
  $('query').placeholder = t('placeholder');
  $('query').setAttribute('aria-label', t('search'));
  $('clearSearch').setAttribute('aria-label', t('clearSearch'));
  $('clearSearch').title = t('clearSearch');
  $('clearFilter').setAttribute('aria-label', t('clearFilter'));
  $('clearFilter').title = t('clearFilter');
  $('notice').className = 'note' + (noticeType === 'error' ? ' error' : '');
  $('notice').textContent = noticeType ? t(noticeType) + noticeText : '';
  document.querySelector('.modes').setAttribute('aria-label', t('view'));
}
// Search styling is derived from the same normalized query as getRows().
function updateSearchState() {
  const raw = $('query').value,
    active = !!raw.normalize('NFKC').trim();
  if (active) $('searchToggle').setAttribute('aria-expanded', 'true');
  $('searchline').classList.toggle('filter-active', active);
  $('clearSearch').hidden = raw.length === 0;
  $('filterSummary').classList.toggle('filter-active', active);
  $('filterSummary').hidden = !active;
  $('filterSummaryLabel').textContent = active ? t('filterOn') : '';
}
const hourSections = new Map();
const hourWidths = { 1: 720, 2: 900, 3: 1080, 4: 1280 };
function focusWidth(view, columns) {
  if (!columns) return;
  if (view === 'hour') return hourWidths[columns];
  if (view !== 'org') return;
  if (columns <= 3) return 1080;
  if (columns <= 12) return 1920;
}
function render({ preserve = false, at = null, x = null, animate = false, hints = true, hourAction } = {}) {
  const oldX = viewport.scrollLeft,
    oldY = viewport.scrollTop;
  const { rows, timed, selectedRows } = filterPrograms($('query').value, $('prefix').value);
  const hourCount = selectedRows.length;
  $('count').replaceChildren(
    el('strong', '', mode === 'hour' ? hourCount : rows.length),
    document.createTextNode(' / ' + data.length + t('count')),
  );
  updateSearchState();
  if (mode !== 'hour') hourSections.clear();
  renderNav(hourAction);
  content.replaceChildren();
  content.classList.toggle('hourview', mode === 'hour');
  content.classList.toggle('orgview', mode === 'org');
  const columns = matchMedia('(min-width:601px)').matches ? focusColumns($('prefix').value) : 0;
  const limit = focusWidth(mode, columns);
  content.classList.toggle('centered', !!limit);
  content.style.setProperty('--focus-width', limit ? limit + 'px' : 'none');
  layout = null;
  if (!rows.length) {
    if ($('prefix').value)
      content.append(el('h2', 'section-title group-title', groupName($('prefix').value)));
    content.append(el('div', 'empty', t('empty')));
  } else if (mode === 'hour') {
    renderHour(content, rows, selectedRows, hourSections, limit ? columns : Infinity);
  } else {
    layout = renderSchedule(content, viewport, rows, timed, switchMode, limit, columns);
  }
  minimap.resetMap();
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
  minimap.refreshMap(true);
  updateHints(hints && !!layout);
}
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

  bindNavigation();
  bindDialogs();
  $('ja').onclick = () => setLanguage('ja');
  $('en').onclick = () => setLanguage('en');
  $('prefix').onchange = () => render();
  const toggle = $('searchToggle');
  function setSearchOpen(open) {
    // Expanding the toolbar moves the header underneath the fixed scroll hints.
    updateHints(false);
    toggle.setAttribute('aria-expanded', String(open));
  }
  toggle.onclick = () => {
    const open = toggle.getAttribute('aria-expanded') !== 'true' || !!$('query').value.trim();
    setSearchOpen(open);
    if (open) $('query').focus({ preventScroll: true });
  };
  $('query').oninput = () => render({ hints: false });
  $('query').addEventListener('search', () => render({ hints: false }));
  $('clearSearch').onclick = () => {
    $('query').value = '';
    render({ hints: false });
    $('query').focus({ preventScroll: true });
  };
  // Both clear controls remove the same keyword filter and return to the search field.
  $('clearFilter').onclick = $('clearSearch').onclick;
  $('query').addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && $('query').value) {
      e.preventDefault();
      $('clearSearch').click();
    } else if (e.key === 'Escape' && toggle.offsetWidth) {
      setSearchOpen(false);
      toggle.focus();
    }
  });

  const tools = $('moreTools');
  window.addEventListener('click', (event) => {
    if (!tools.contains(event.target)) tools.open = false;
  });
  tools.addEventListener('focusout', (event) => {
    if (event.relatedTarget && !tools.contains(event.relatedTarget)) tools.open = false;
  });
  tools.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') {
      tools.open = false;
      $('moreLabel').focus();
    }
  });
  $('import').onclick = () => {
    tools.open = false;
    $('moreLabel').focus();
    $('file').click();
  };
  $('file').onchange = async () => {
    try {
      if (!$('file').files.length) return;
      replacePrograms(parseCSV(await $('file').files[0].text()));
      filters(true);
      $('query').value = '';
      resetPosition();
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
    resizeTimer = setTimeout(() => render({ at: anchor(), preserve: true, hints: false }), 100);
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
