import { $, el, btn } from './dom.js';
import { lang, t } from './i18n.js';
import { orgLabel } from './organization.js';
import { clock } from './schedule.js';
import { openOrgDialog } from './dialog.js';
import { mode, names, hours, selectedOrg, selectedHour, selectView } from './state.js';

// Ignore small horizontal overflow in organization view when zooming.
export function hasHorizontalOverflow(viewport, offset = 0) {
  return viewport.scrollWidth - viewport.clientWidth - offset > (mode === 'org' ? 8 : 1);
}

export function activeSheet(content, viewport) {
  const sheets = [...content.querySelectorAll('.sheet')],
    top = viewport.getBoundingClientRect().top;
  if (!sheets.length) return null;
  return sheets.find((s) => s.getBoundingClientRect().bottom > top + 25) || sheets.at(-1);
}

export function createNavigation({ content, viewport, getLayout }, render, refreshMap) {
  let lastAll = { x: 0, org: '' },
    lastGrid = null;
  function resetPosition() {
    lastAll = { x: 0, org: '' };
    lastGrid = null;
  }
  function navigateToOrg(name) {
    switchMode('org', { org: name });
  }
  function arrow(direction, fn, disabled) {
    const b = btn(direction < 0 ? '‹' : '›', fn, 'arrow', t(direction < 0 ? 'previous' : 'next'));
    b.disabled = disabled;
    return b;
  }
  let updateHourNav;
  function renderNav(hourAction) {
    if (hourAction && updateHourNav) {
      updateHourNav(hourAction);
      return;
    }
    updateHourNav = null;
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
    const compactOrg = mode === 'org' && lang === 'en' && !matchMedia('(min-width:601px)').matches;
    const values = mode === 'org' ? names : hours,
      selected = mode === 'org' ? selectedOrg : selectedHour,
      idx = values.indexOf(selected),
      go = (v, hourAction = 'select') =>
        mode === 'org' ? navigateToOrg(v) : switchMode('hour', { hour: v, hourAction });
    let current = idx;
    const prev = arrow(-1, () => go(values[current - 1], 'step'), idx <= 0);
    const next = arrow(1, () => go(values[current + 1], 'step'), idx < 0 || idx >= values.length - 1);
    nav.append(prev);
    const chips = el('div', 'chips ' + (mode === 'hour' ? 'hourchips' : ''));
    if (compactOrg) chips.classList.add('compact-org');
    if (mode === 'hour') chips.style.setProperty('--hour-count', String(values.length));
    for (const v of values) {
      const b = btn('', () => go(v));
      if (mode === 'hour') {
        b.append(el('span', 'hour-label', clock(v) + ' –'));
        b.setAttribute('aria-label', clock(v) + ' – ' + clock(v + 60) + ' · ' + t('viewHour'));
      } else if (compactOrg) {
        b.append(el('span', 'org-name', orgLabel(v)));
      } else b.textContent = orgLabel(v);
      b.setAttribute('aria-pressed', String(selected === v));
      if (selected === v) b.dataset.current = '1';
      chips.append(b);
    }
    nav.append(chips, next);
    function center(button, smooth = false) {
      if (!button || chips.scrollWidth <= chips.clientWidth) return;
      const left = button.offsetLeft - chips.offsetLeft - (chips.clientWidth - button.clientWidth) / 2;
      if (smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches)
        chips.scrollTo({ left, behavior: 'smooth' });
      else chips.scrollLeft = left;
    }
    if (mode === 'hour') {
      center(chips.children[current]);
      updateHourNav = (action) => {
        const old = chips.children[current];
        old.setAttribute('aria-pressed', 'false');
        delete old.dataset.current;
        current = values.indexOf(selectedHour);
        const active = chips.children[current];
        active.setAttribute('aria-pressed', 'true');
        active.dataset.current = '1';
        prev.disabled = current <= 0;
        next.disabled = current >= values.length - 1;
        if (action === 'step') center(active, true);
        // Stop any ongoing arrow scroll at the tapped position.
        else if (chips.scrollWidth > chips.clientWidth)
          chips.scrollTo({ left: chips.scrollLeft, behavior: 'instant' });
      };
    } else {
      const label = compactOrg ? t('orgListShort') : t('orgList');
      nav.append(btn(label + ' ▾', () => openOrgDialog(navigateToOrg), 'navall', compactOrg ? label + ' · ' + t('orgList') : t('orgList')));
      requestAnimationFrame(() => center(chips.children[current]));
    }
  }
  function anchor() {
    const layout = getLayout(),
      s = activeSheet(content, viewport);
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
    const layout = getLayout();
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
  function switchMode(next, { org: targetOrg, hour, hourAction } = {}) {
    const prior = mode,
      a = anchor();
    if (
      prior === next &&
      (!targetOrg || targetOrg === selectedOrg) &&
      (hour == null || hour === selectedHour)
    )
      return;
    if (prior === 'all' && next !== 'all') {
      const layout = getLayout();
      let x = viewport.scrollLeft;
      const c = targetOrg && layout?.columns.find((c) => c.name === targetOrg);
      if (c && (c.x + c.width <= x || c.x >= x + viewport.clientWidth - layout.rail)) x = c.x;
      lastAll = { x, org: targetOrg || selectedOrg };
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
      const layout = getLayout();
      if (prior === 'org' && selectedOrg !== lastAll.org && layout) {
        const c = layout.columns.find((c) => c.name === selectedOrg);
        if (c) viewport.scrollLeft = c.x;
      }
      refreshMap(true);
    } else if (next === 'org') {
      render({ at: prior === 'hour' ? lastGrid : a, animate: true });
    } else render({ animate: true, hourAction });
  }
  function bindNavigation() {
    $('allMode').onclick = () => switchMode('all');
    $('orgMode').onclick = () => switchMode('org');
    $('hourMode').onclick = () => switchMode('hour');
  }
  return { bindNavigation, switchMode, renderNav, anchor, restoreAnchor, resetPosition };
}
