import { $ } from './dom.js';
import { activeSheet, hasHorizontalOverflow } from './navigation.js';

export function createScrollHints({ content, viewport }) {
  const right = $('hintRight'), down = $('hintDown');
  let timer, generation = 0, x, y;
  function hide() {
    generation++;
    clearTimeout(timer);
    right.hidden = down.hidden = true;
  }
  viewport.addEventListener('scroll', () => {
    if (right.hidden && down.hidden) return;
    if (viewport.scrollLeft !== x || viewport.scrollTop !== y) hide();
  }, { passive: true });
  $('mapwrap').addEventListener('pointerdown', hide, { capture: true });

  return function update(show) {
    hide();
    if (!show) return;
    const current = generation;
    // Navigation may restore a column immediately after render.
    requestAnimationFrame(() => {
      if (current !== generation) return;
      const sheet = activeSheet(content, viewport);
      if (!sheet) return;
      x = viewport.scrollLeft;
      y = viewport.scrollTop;
      const box = viewport.getBoundingClientRect();
      const edgeX = box.left + viewport.clientLeft + viewport.clientWidth;
      const edgeY = box.top + viewport.clientTop + viewport.clientHeight;
      const headers = sheet.querySelector('.headers'), ticks = sheet.querySelector('.rail');
      const header = headers.getBoundingClientRect(), rail = ticks.getBoundingClientRect();
      if (hasHorizontalOverflow(viewport, x) && header.bottom > box.top && header.top < edgeY) {
        // Soften only the part of a label or navigation icon directly behind the hint.
        const overlap = [...headers.querySelectorAll('.name, .expandicon, .org-heading')].some(node => {
          const rect = node.getBoundingClientRect();
          return rect.right > edgeX - 24 && rect.left < edgeX;
        });
        right.classList.toggle('overlap', overlap);
        right.style.setProperty('--hint-bg', headers.querySelector('.org-heading') ? 'white' : '#e0edf5');
        right.style.height = header.height - 2 + 'px';
        right.style.left = edgeX - 14 + 'px';
        right.style.top = header.top + header.height / 2 + 'px';
        right.hidden = false;
      }
      if (viewport.scrollHeight - y > viewport.clientHeight + 1 && rail.top < edgeY - 24) {
        const bottom = Math.min(edgeY, rail.bottom);
        const overlap = [...ticks.querySelectorAll('.tick')].some(node => {
          const top = node.getBoundingClientRect().top;
          return top < bottom && top + 44 > bottom - 24;
        });
        down.classList.toggle('overlap', overlap);
        down.style.width = rail.width - 2 + 'px';
        down.style.left = rail.left + rail.width / 2 + 'px';
        down.style.top = bottom - 14 + 'px';
        down.hidden = false;
      }
      if (!right.hidden || !down.hidden) {
        // Allow the delayed chevron to finish all three 900ms pulses.
        const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
        timer = setTimeout(hide, reduced ? 2250 : 3150);
      }
    });
  };
}
