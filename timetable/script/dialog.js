import { $, el, btn, platformLabel } from './dom.js';
import { t, roleLabel, locLabel } from './i18n.js';
import { org, orgLabel, isFaculty } from './organization.js';
import { title, names, baseRows, selectedOrg, mode } from './state.js';
let activeDetail = null;
export function showDetail(r) {
  activeDetail = r;
  $('detailId').textContent = r.id;
  const box = $('detailBody');
  box.replaceChildren(el('h2', '', title(r)));
  const dl = el('dl');
  for (const [k, v] of [
    [t('org'), orgLabel(org(r))],
    [t('period'), r.start + ' – ' + r.end],
    [t('location'), locLabel(r.location)],
    [t('speaker'), r.speaker],
    [t('role'), roleLabel(r)],
    [t('capacity'), r.capacity_display],
  ])
    if (v) {
      const dd = el('dd');
      if (k === t('location')) dd.append(platformLabel(r.location));
      else dd.textContent = v;
      dl.append(el('dt', '', k), dd);
    }
  box.append(dl);
  const details = el('details', 'original');
  details.append(el('summary', '', t('original')), el('p', '', r.title), el('p', '', org(r)));
  box.append(details);
  if (!$('detail').open) $('detail').showModal();
}

export function openOrgDialog(navigateToOrg) {
  const wrap = $('orgChoices');
  wrap.replaceChildren();
  for (const [category, subset] of [
    [t('faculties'), names.filter((n) => isFaculty(n))],
    [t('otherOrg'), names.filter((n) => !isFaculty(n))],
  ]) {
    if (!subset.length) continue;
    wrap.append(el('h3', 'orggroup', category));
    const grid = el('div', 'org-choice-grid');
    for (const name of subset) {
      const b = btn('', () => {
        $('orgDialog').close();
        navigateToOrg(name);
      });
      b.append(
        el('span', '', orgLabel(name)),
        el('small', '', baseRows.filter((r) => org(r) === name).length + t('count')),
      );
      b.setAttribute('aria-pressed', String(mode === 'org' && selectedOrg === name));
      grid.append(b);
    }
    wrap.append(grid);
  }
  if (!names.length) wrap.append(el('p', 'empty', t('empty')));
  $('orgDialog').showModal();
}

export function refreshDetail() {
  if ($('detail').open && activeDetail) showDetail(activeDetail);
}
export function bindDialogs() {
  $('closeOrg').onclick = () => $('orgDialog').close();
  $('orgDialog').onclick = (e) => {
    if (e.target === $('orgDialog')) $('orgDialog').close();
  };
  $('close').onclick = () => $('detail').close();
  $('detail').onclick = (e) => {
    if (e.target === $('detail')) $('detail').close();
  };
}
