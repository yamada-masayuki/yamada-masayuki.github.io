import { $, groupName } from './dom.js';
import { t, lang } from './i18n.js';
import { orgLabel, shortOrg } from './organization.js';
import { mode } from './state.js';
import { activeSheet, hasHorizontalOverflow } from './navigation.js';

// Organization navigation bar: readable 1–3 character aliases replace miniature events.
// Keep columns proportional except where a minimum label width is required.
// Piecewise mapping preserves the correspondence between the label strip and
// actual schedule coordinates, even when small columns need extra label width.
export function labelSegments(cols, w) {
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

// Choose one orientation and type size for the entire strip.
const mapFont = (size) =>
  `700 ${size}px -apple-system,BlinkMacSystemFont,"Hiragino Kaku Gothic ProN",Meiryo,sans-serif`;

export function mapTypography(ctx, segments, labels, height, headerSize, language) {
  ctx.font = mapFont(headerSize);
  if (labels.every((label, i) => ctx.measureText(label).width + 4 <= segments[i].pw))
    return { direction: 'horizontal', size: headerSize };

  const stack = language === 'ja';
  const span = Math.max(1, height - 8);
  const size = Math.min(headerSize, stack ? 10 : 11);
  ctx.font = mapFont(size);
  let scale = 1;
  labels.forEach((label, i) => {
    const chars = Array.from(label);
    const width = stack ? Math.max(...chars.map(ch => ctx.measureText(ch).width)) : size;
    const length = stack ? chars.length * size : ctx.measureText(label).width;
    scale = Math.min(scale, Math.max(1, segments[i].pw - 0.5) / width, span / length);
  });
  return { direction: stack ? 'stack' : 'rotate', size: size * scale };
}

export function createMinimap({ viewport, content, getLayout }) {
  const map = $('minimap'),
    thumb = $('mapThumb');
  let mapModel = null,
    drag = null;
  function resetMap() {
    if (drag) finishDrag(drag.id);
    mapModel = null;
    const layout = getLayout();
    map.setAttribute('aria-label', t('minimap') + ' · ' + t('dragHint'));
    $('mapwrap').hidden = !(
      layout &&
      layout.width > 0 &&
      (mode === 'all' || hasHorizontalOverflow(viewport))
    );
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
  function makeMap(g, layout) {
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
    const labels = segments.map(c => shortOrg(c.name));
    const header = content.querySelector('.headbtn') || content.querySelector('.org-heading');
    const headerSize = parseFloat(getComputedStyle(header).fontSize) || 11;
    const { direction, size } = mapTypography(ctx, segments, labels, h, headerSize, lang);
    ctx.font = mapFont(size);
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    for (const [i, c] of segments.entries()) {
      ctx.fillStyle = i % 2 ? '#dce8ef' : '#f0f5f8';
      ctx.fillRect(c.px, 0, c.pw, h);
      ctx.strokeStyle = '#9cb4c5';
      ctx.lineWidth = 0.7;
      ctx.beginPath();
      ctx.moveTo(c.px + 0.5, 0);
      ctx.lineTo(c.px + 0.5, h);
      ctx.stroke();
      const label = labels[i], cx = c.px + c.pw / 2;
      ctx.save();
      ctx.beginPath();
      ctx.rect(c.px + 0.5, 0, Math.max(0, c.pw - 1), h);
      ctx.clip();
      ctx.fillStyle = '#183c55';
      if (direction === 'horizontal') {
        ctx.fillText(label, cx, h / 2);
      } else if (direction === 'stack') {
        const chars = Array.from(label);
        const line = Math.min(size + 1, (h - 8) / chars.length);
        chars.forEach((ch, j) => ctx.fillText(ch, cx, h / 2 + (j - (chars.length - 1) / 2) * line));
      } else {
        ctx.translate(cx, h / 2);
        ctx.rotate(-Math.PI / 2);
        ctx.fillText(label, 0, 0);
      }
      ctx.restore();
    }
    return { w, h, g, segments };
  }
  function refreshMap(force = false) {
    const layout = getLayout();
    if ($('mapwrap').hidden || !layout) return;
    const sheet = activeSheet(content, viewport);
    if (!sheet) return;
    const g = sheet.dataset.group;
    if (force || !mapModel || g !== mapModel.g || mapModel.w !== map.clientWidth) {
      mapModel = makeMap(g, layout);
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
    if (e.button !== 0 || !mapModel) return;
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
  function finishDrag(pointerId) {
    if (drag?.id === pointerId) {
      drag = null;
      map.classList.remove('dragging');
      if (map.hasPointerCapture(pointerId)) map.releasePointerCapture(pointerId);
    }
  }
  for (const name of ['pointerup', 'pointercancel', 'lostpointercapture'])
    map.addEventListener(name, (e) => finishDrag(e.pointerId));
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

  return { resetMap, refreshMap, tableToMap, mapToTable };
}
