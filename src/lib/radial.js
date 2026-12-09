/**
 * Part-to-whole and comparison charts: pie, doughnut, semi-circle, radial
 * bars, dumbbell. Called from buildScene with the chart box already laid out;
 * pushes primitives into `items` (arc, circle, line, text).
 *
 * All of them key colour by category (palette order) except the dumbbell,
 * which keys by series (first two Y columns).
 */
import { measure } from './measure.js';

const TAU = Math.PI * 2;

/** Category legend: dot + name (+ value), as a column or a wrapped row. */
function legend(items, entries, box, { k, s, C, column }) {
  const dot = k * 0.32;
  const rowH = k * 1.9;
  if (column) {
    let y = box.y;
    entries.forEach((e) => {
      items.push({ t: 'circle', cx: box.x + dot, cy: y + k * 0.5, r: dot, fill: e.color });
      items.push({ t: 'text', x: box.x + dot * 2 + 12 * s, y: y + k * 0.86, s: e.name, size: k, w: 500, fill: C.text });
      if (e.value != null) items.push({ t: 'text', x: box.x + box.w, y: y + k * 0.86, s: e.value, size: k, w: 400, mono: true, fill: C.secondary, anchor: 'end' });
      y += rowH;
    });
    return y - box.y;
  }
  // wrapped row, left-aligned
  let x = box.x;
  let y = box.y;
  entries.forEach((e) => {
    const label = e.value != null ? `${e.name}  ${e.value}` : e.name;
    const w = dot * 2 + 12 * s + measure(label, k, { weight: 500 });
    if (x + w > box.x + box.w && x > box.x) { x = box.x; y += rowH; }
    items.push({ t: 'circle', cx: x + dot, cy: y + k * 0.5, r: dot, fill: e.color });
    items.push({ t: 'text', x: x + dot * 2 + 12 * s, y: y + k * 0.86, s: e.name, size: k, w: 500, fill: C.text });
    if (e.value != null) items.push({ t: 'text', x: x + dot * 2 + 12 * s + measure(`${e.name}  `, k, { weight: 500 }), y: y + k * 0.86, s: e.value, size: k, w: 400, mono: true, fill: C.secondary });
    x += w + 36 * s;
  });
  return y + rowH - box.y;
}

/**
 * Split the chart box into a figure box and a legend box. Wide frames put the
 * legend to the right of the figure; tall ones put it underneath.
 */
function split(box, { k, s, showLegend, nEntries, legendW }) {
  if (!showLegend) return { fig: box, leg: null, column: false };
  const wide = box.w >= box.h * 1.15;
  if (wide) {
    const lw = Math.min(box.w * 0.42, Math.max(legendW + 40 * s, box.w * 0.28));
    return {
      fig: { x: box.x, y: box.y, w: box.w - lw - 48 * s, h: box.h },
      leg: { x: box.x + box.w - lw, y: box.y, w: lw, h: box.h },
      column: true,
    };
  }
  const rows = Math.max(1, Math.ceil(nEntries / 3));
  const lh = rows * k * 1.9 + 24 * s;
  return {
    fig: { x: box.x, y: box.y, w: box.w, h: box.h - lh },
    leg: { x: box.x, y: box.y + box.h - lh + 24 * s, w: box.w, h: lh },
    column: false,
  };
}

/** Pie / doughnut / semi-circle. */
export function drawRadialPart(items, ctx, kind) {
  const { st, C, s, k, box, series, cats, fmt, catColor } = ctx;
  const sr = series[0];
  const vals = sr.values.map((v) => (Number.isNaN(v) || v < 0 ? 0 : v));
  const total = vals.reduce((a, b) => a + b, 0);
  const entries = cats.map((c, i) => ({ name: c, color: catColor(i), value: total ? `${Math.round((vals[i] / total) * 100)}%` : fmt(vals[i]) }));
  const legendW = Math.max(...entries.map((e) => measure(e.name, k, { weight: 500 }) + measure(e.value, k, { mono: true }) + k * 2.5));
  const { fig, leg, column } = split(box, { k, s, showLegend: st.legend, nEntries: entries.length, legendW });

  const semi = kind === 'semi';
  // Radius: fit the figure box (a semi-circle only needs half the height)
  const r1 = semi
    ? Math.min(fig.w / 2, fig.h * 0.92)
    : Math.min(fig.w, fig.h) / 2;
  const cx = fig.x + fig.w / 2;
  const cy = semi ? fig.y + (fig.h - r1) / 2 + r1 : fig.y + fig.h / 2;
  const r0 = kind === 'pie' ? 0 : r1 * (semi ? 0.6 : 0.62);
  const gap = kind === 'pie' ? 0 : 0.012; // radians between slices

  const start = semi ? -Math.PI / 2 : 0;
  const span = semi ? Math.PI : TAU;
  let a = start;
  vals.forEach((v, i) => {
    if (!total || !v) return;
    const sweep = (v / total) * span;
    const g = vals.filter(Boolean).length > 1 ? gap : 0;
    items.push({ t: 'arc', cx, cy, r0, r1, a0: a + g / 2, a1: a + sweep - g / 2, fill: catColor(i), a: 'scale', ai: i, an: vals.length, ox: cx, oy: cy });
    // slice label when the slice is wide enough
    const mid = a + sweep / 2;
    const share = v / total;
    const labelR = r0 ? (r0 + r1) / 2 : r1 * 0.66;
    const lx = cx + labelR * Math.sin(mid);
    const ly = cy - labelR * Math.cos(mid);
    const txt = `${Math.round(share * 100)}%`;
    const size = Math.max(k * 0.95, Math.min(k * 1.5, (r1 - r0) * 0.3));
    if (sweep * labelR > measure(txt, size, { weight: 500 }) + 16 * s && (r1 - r0) > size * 1.6) {
      items.push({ t: 'text', x: lx, y: ly + size * 0.36, s: txt, size, w: 500, fill: ctx.onColor(catColor(i)), anchor: 'middle', a: 'fade-late' });
    }
    a += sweep;
  });

  // centre figure for doughnut / semi: total (or the lead value's share)
  if (r0 > 0 && total) {
    // Percent data that sums to ~100 reads better as the leading share;
    // anything else shows the total (caption = Y label, or TOTAL).
    const lead = vals.indexOf(Math.max(...vals));
    const isShare = ctx.format === 'pct' && Math.abs(total - 100) < 1.5;
    const label = isShare ? `${Math.round(vals[lead])}%` : fmt(total);
    const caption = (isShare ? cats[lead] : st.yLabel || 'Total').toUpperCase();
    const big = Math.max(k * 1.6, Math.min(r0 * 0.55, k * 3.2));
    const capSize = k * 0.85;
    const ty = semi ? cy - capSize * 1.9 : cy + big * 0.36;
    items.push({ t: 'text', x: cx, y: ty, s: label, size: big, w: 500, fill: C.text, anchor: 'middle', a: 'fade-late' });
    items.push({ t: 'text', x: cx, y: ty + k * 1.4, s: caption, size: capSize, w: 400, mono: true, ls: 0.08 * k, fill: C.axisLabel, anchor: 'middle', a: 'fade-late' });
  }

  if (leg) legend(items, entries, leg, { k, s, C, column });
}

/** Radial bars: one arc per category from 12 o'clock, longest outside. */
export function drawRadialBars(items, ctx) {
  const { st, C, s, k, box, series, cats, fmt, catColor } = ctx;
  const sr = series[0];
  const vals = sr.values.map((v) => (Number.isNaN(v) || v < 0 ? 0 : v));
  const isPct = ctx.format === 'pct' && Math.max(...vals) <= 100;
  const maxV = isPct ? 100 : Math.max(...vals, 0);
  const maxAngle = isPct ? TAU : TAU * 0.75;
  const entries = cats.map((c, i) => ({ name: c, color: catColor(i), value: fmt(vals[i]) }));
  const legendW = Math.max(...entries.map((e) => measure(e.name, k, { weight: 500 }) + measure(e.value, k, { mono: true }) + k * 2.5));
  const { fig, leg, column } = split(box, { k, s, showLegend: st.legend, nEntries: entries.length, legendW });

  const n = cats.length;
  const R = Math.min(fig.w, fig.h) / 2;
  const cx = fig.x + fig.w / 2;
  const cy = fig.y + fig.h / 2;
  const inner = R * 0.3;
  const track = (R - inner) / n;
  const thick = Math.min(track * 0.7, 64 * s);
  const r = (i) => inner + track * (n - 1 - i) + (track - thick) / 2; // first category outermost
  const nameSize = Math.max(k * 0.9, Math.min(thick * 0.55, k * 1.2));

  cats.forEach((c, i) => {
    const r0 = r(i);
    const r1 = r0 + thick;
    const rm = (r0 + r1) / 2;
    // rings are stroked circles (round caps) so the sweep can animate via dash offset
    items.push({ t: 'ring', cx, cy, r: rm, w: thick, frac: maxAngle / TAU, stroke: C.grid, opacity: 0.45 });
    const a1 = maxV ? (vals[i] / maxV) * maxAngle : 0;
    if (a1 > 0) items.push({ t: 'ring', cx, cy, r: rm, w: thick, frac: a1 / TAU, stroke: catColor(i), a: 'sweep', ai: i, an: n });
    // category name at the start of its ring (left of 12 o'clock)
    items.push({ t: 'text', x: cx - thick * 0.6 - 6 * s, y: cy - rm + nameSize * 0.36, s: c, size: nameSize, w: 500, fill: C.text, anchor: 'end' });
    // value just past the end of the arc, along the ring
    const label = fmt(vals[i]);
    const vw = measure(label, nameSize, { weight: 500, mono: true });
    const endAng = a1 + (thick * 0.55 + vw / 2) / rm;
    const px = cx + rm * Math.sin(endAng);
    const py = cy - rm * Math.cos(endAng);
    if (endAng < maxAngle - vw / rm) items.push({ t: 'text', x: px, y: py + nameSize * 0.36, s: label, size: nameSize, w: 500, mono: true, fill: C.text, anchor: 'middle', a: 'fade-late', ai: i, an: n });
  });
  if (leg) legend(items, entries, leg, { k, s, C, column });
}

/** Dumbbell: two series per category joined by a line. */
export function drawDumbbell(items, ctx) {
  const { st, C, s, k, box, series, cats, fmt } = ctx;
  const a = series[0];
  const b = series[1];
  const vals = cats.map((_, i) => [a.values[i], b.values[i]]);
  const all = vals.flat().filter((v) => !Number.isNaN(v));
  let mn = Math.min(...all);
  let mx = Math.max(...all);
  if (st.zero) { mn = Math.min(0, mn); mx = Math.max(0, mx); }
  const padV = (mx - mn || 1) * 0.08;
  mn -= padV; mx += padV;

  // legend row on top (series), then rows
  const legH = st.legend ? k * 2.2 : 0;
  if (st.legend) {
    legend(items, [{ name: a.name, color: a.color }, { name: b.name, color: b.color }], { x: box.x, y: box.y, w: box.w }, { k, s, C, column: false });
  }
  const n = cats.length;
  const top = box.y + legH;
  const rawSlot = (box.h - legH) / n;
  const rowH = Math.min(rawSlot, 120 * s);
  const dot = Math.max(st.dotSize * s, Math.min(rowH * 0.2, 16 * s));
  const labelSize = Math.max(k * 1.05, Math.min(rowH * 0.34, k * 1.5));
  const labelW = Math.max(...cats.map((c) => measure(c, labelSize)));
  const valSize = Math.max(k * 0.95, Math.min(rowH * 0.3, k * 1.3));
  const valW = Math.max(...all.map((v) => measure(fmt(v), valSize, { weight: 500, mono: true })));
  const px0 = box.x + labelW + 40 * s + valW + 12 * s;
  const px1 = box.x + box.w - valW - 12 * s;
  const X = (v) => px0 + ((v - mn) / (mx - mn)) * (px1 - px0);

  // light vertical guides
  const ticks = 4;
  for (let t = 0; t <= ticks; t += 1) {
    const x = px0 + ((px1 - px0) * t) / ticks;
    items.push({ t: 'line', x1: x, y1: top, x2: x, y2: top + rowH * n, stroke: C.grid, w: Math.max(1, 1.5 * s) });
  }

  cats.forEach((c, i) => {
    const cy = top + rowH * i + rowH / 2;
    items.push({ t: 'text', x: box.x, y: cy + labelSize * 0.36, s: c, size: labelSize, w: 400, fill: C.text });
    const [va, vb] = vals[i];
    if (Number.isNaN(va) && Number.isNaN(vb)) return;
    if (!Number.isNaN(va) && !Number.isNaN(vb)) {
      items.push({ t: 'path', pts: [[X(va), cy], [X(vb), cy]], stroke: C.grid, w: Math.max(2 * s, dot * 0.5), a: 'draw', ai: i, an: n });
    }
    const left = Math.min(...[va, vb].filter((v) => !Number.isNaN(v)));
    const right = Math.max(...[va, vb].filter((v) => !Number.isNaN(v)));
    [[va, a.color], [vb, b.color]].forEach(([v, col]) => {
      if (Number.isNaN(v)) return;
      items.push({ t: 'circle', cx: X(v), cy, r: dot, fill: col, ring: C.bg, rw: Math.max(1.5, 2 * s), a: 'pop', ai: i, an: n });
      const atLeft = v === left && left !== right;
      const atRight = v === right || left === right;
      if (atLeft) items.push({ t: 'text', x: X(v) - dot - 10 * s, y: cy + valSize * 0.36, s: fmt(v), size: valSize, w: 500, mono: true, fill: C.text, anchor: 'end', a: 'fade-late', ai: i, an: n });
      else if (atRight) items.push({ t: 'text', x: X(v) + dot + 10 * s, y: cy + valSize * 0.36, s: fmt(v), size: valSize, w: 500, mono: true, fill: C.text, a: 'fade-late', ai: i, an: n });
    });
  });
}
