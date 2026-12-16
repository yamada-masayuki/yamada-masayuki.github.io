import { t, cls, locLabel } from './i18n.js';
export const $ = (id) => document.getElementById(id),
  el = (tag, cls, text) => {
    const n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text !== undefined) n.textContent = text;
    return n;
  };
// One location label component used in the timeline, cards and modal.
// The square uses currentColor, so it always matches the label hue.
function platformLabel(location, extra = '') {
  const label = el('span', 'platform-label ' + cls(location) + (extra ? ' ' + extra : ''));
  label.append(el('span', 'platform-text', locLabel(location)));
  return label;
}
function btn(label, fn, klass = '', aria = '') {
  const b = el('button', klass, label);
  b.type = 'button';
  b.onclick = fn;
  if (aria) b.setAttribute('aria-label', aria);
  return b;
}
function icon() {
  const span = el('span', 'expandicon', '⤢');
  span.setAttribute('aria-hidden', 'true');
  return span;
}
function groupName(p) {
  return t('prefix') + ' ' + p;
}
export { btn, icon, groupName, platformLabel };
