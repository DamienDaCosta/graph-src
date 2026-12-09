/**
 * Layout: settings → a flat list of drawing primitives ("scene").
 * The same scene feeds both renderers (SVG preview/export, canvas PNG),
 * so what you see is exactly what you export.
 *
 * Frame layout follows the Figma "Data Journalism" template (node 796:279),
 * designed at 1920 × 1080 and scaled uniformly to the export size:
 *   heading 72 / sub-heading 36 at 64px inset → chart → footer fade band
 *   (219px) with logo · source · SPAN.APP + arrow, centred 88px from the bottom.
 *
 * Fixed layout choices (no UI): logo always shown, footer reads SPAN.APP on the frame
 * background, single-series bars take one palette colour per category. Number format is detected from the data
 * (%, $, € in the pasted cells).
 *
 * Primitives: rect, line, path, circle, bar, ring, text, logo, arrow.
 * Marks carry a flag `a` ('mark'): the SVG renderer reveals flagged items
 * with a left-to-right wipe when animating. Static elements (grid, axes,
 * heading, legend, footer) carry none.
 */
import { parseTable, toNumber, formatValue, niceTicks, alignedTicks } from './data.js';
import { LOGO } from './logo.js';
import { measure } from './measure.js';
import { drawRadialPart, drawRadialBars, drawDumbbell } from './radial.js';

export { measure };

const REF_W = 1920;
const REF_H = 1080;

/** Greedy word wrap; with maxLines the last line keeps the remainder. */
function wrap(text, size, maxW, opts, maxLines = Infinity) {
  const words = String(text).split(/\s+/).filter(Boolean);
  const lines = [];
  let cur = '';
  words.forEach((w) => {
    const next = cur ? `${cur} ${w}` : w;
    if (cur && measure(next, size, opts) > maxW && lines.length < maxLines - 1) { lines.push(cur); cur = w; }
    else cur = next;
  });
  if (cur) lines.push(cur);
  return lines;
}

/**
 * Wrap into the fewest lines that fit maxW, with the lines as even in width
 * as possible (no short ragged last line): the narrowest width that still
 * needs no more lines than a greedy wrap at maxW.
 */
function balanced(text, size, maxW, opts) {
  const n = wrap(text, size, maxW, opts).length;
  if (n < 2) return wrap(text, size, maxW, opts);
  let lo = 0;
  let hi = maxW;
  for (let i = 0; i < 24; i += 1) {
    const mid = (lo + hi) / 2;
    if (wrap(text, size, mid, opts).length <= n) hi = mid; else lo = mid;
  }
  return wrap(text, size, hi, opts);
}

/** Number format from the pasted cells (%, $, €), else plain numbers. */
function detectFormat(raw) {
  return raw.some((v) => v.includes('%')) ? 'pct'
    : raw.some((v) => v.includes('$')) ? 'usd'
    : raw.some((v) => v.includes('€')) ? 'eur'
    : 'auto';
}

/** Index of the last non-empty value, or -1. */
function lastIndex(values) {
  let i = values.length - 1;
  while (i >= 0 && Number.isNaN(values[i])) i -= 1;
  return i;
}

/** Cut a single line with an ellipsis so it fits maxW. */
function clip(line, size, maxW, opts) {
  if (measure(line, size, opts) <= maxW) return line;
  let t = line;
  while (t.length > 1 && measure(`${t}…`, size, opts) > maxW) t = t.slice(0, -1);
  return `${t.trimEnd()}…`;
}

/** Columns + series derived from the pasted data and the column picks. */
export function readSeries(settings) {
  const { cols, rows } = parseTable(settings.data);
  const xi = Math.max(0, cols.indexOf(settings.xCol));
  const yIdx = settings.yCols.map((c) => cols.indexOf(c)).filter((i) => i >= 0 && i !== xi);
  const cells = (ci) => rows.map((r) => String(r[ci] ?? ''));
  return {
    cols,
    format: detectFormat(yIdx.flatMap(cells)),
    categories: rows.map((r) => r[xi] ?? ''),
    series: yIdx.map((ci, j) => ({
      name: cols[ci],
      color: settings.colors.palette[j % settings.colors.palette.length],
      values: rows.map((r) => toNumber(r[ci])),
      format: detectFormat(cells(ci)), // per series, for a second axis with its own unit
    })),
  };
}

/**
 * Trend-line colour: the next palette entry after the ones the plotted
 * series use, so reordering the palette changes it predictably. With the
 * whole palette in use it wraps to the first entry.
 */
function trendColor(palette, usedCount) {
  return palette[usedCount % palette.length];
}

/** Least-squares trend: exponential when every y > 0, else linear. */
function fitTrend(pts) {
  if (pts.length < 2) return null;
  const expo = pts.every(([, y]) => y > 0);
  const ys = pts.map(([, y]) => (expo ? Math.log(y) : y));
  const n = pts.length;
  const mx = pts.reduce((a, [x]) => a + x, 0) / n;
  const my = ys.reduce((a, y) => a + y, 0) / n;
  let num = 0;
  let den = 0;
  pts.forEach(([x], i) => { num += (x - mx) * (ys[i] - my); den += (x - mx) ** 2; });
  if (!den) return null;
  const b = num / den;
  const a = my - b * mx;
  return (x) => (expo ? Math.exp(a + b * x) : a + b * x);
}

export function buildScene(st) {
  const C = st.colors;
  const W = st.width;
  const H = st.height;
  const s = Math.min(W / REF_W, H / REF_H); // geometry scale from the 1920 × 1080 design
  // Type scales with the frame's area, so square and portrait formats don't
  // shrink text to the short side (1080² → 0.75 instead of 0.56).
  const ts = Math.max(s, Math.sqrt((W * H) / (REF_W * REF_H)));
  // Frame inset: 64px at 1920 × 1080, times the Padding setting (1 = the Figma template)
  const pad = 64 * s * Math.min(3, Math.max(1, st.padScale ?? 1));
  const k = st.tickSize * ts;               // axis text size
  const hair = Math.max(1, 1.5 * s);        // grid / axis stroke
  const items = [];
  const { categories: cats, series, format } = readSeries(st);
  const fmt = (v, step) => formatValue(v, format, step);
  const BAR_R = (st.barRadius ?? 6) * s;
  const brand = 'SPAN.APP';

  const pal = C.palette;
  const catColor = (i) => pal[i % pal.length];
  const trendC = trendColor(pal, series.length);
  /** Label colour that stays readable on a bar fill. */
  const onColor = (hex) => {
    const n = parseInt(hex.slice(1), 16);
    const lum = (0.2126 * (n >> 16) + 0.7152 * ((n >> 8) & 255) + 0.0722 * (n & 255)) / 255;
    return lum > 0.6 ? '#282523' : '#FFFFFF';
  };

  items.push({ t: 'rect', x: 0, y: 0, w: W, h: H, fill: C.bg, r: 0 });

  // ---------- header: heading + sub-heading (Figma 796:280) ----------
  let y = pad;
  let hSize = st.titleSize * ts;
  const hWeight = st.titleWeight ?? 400;
  if (st.title) {
    // Wrap to as many lines as needed, never clipping. If the heading would
    // take more than a third of the frame, step the size down until it fits.
    const maxW = W - 2 * pad - 2;
    const fits = (size) => wrap(st.title, size, maxW, { ls: -0.02 * size, weight: hWeight });
    // "Heading lines" (0 = any) also steps the size down until the heading fits in that
    // many lines, within the same floor (55% of the set size), so it is a target, not a hard cap.
    const maxLines = st.titleLines > 0 ? st.titleLines : Infinity;
    let lines = fits(hSize);
    while ((lines.length * hSize * 1.1 > H * 0.34 || lines.length > maxLines) && hSize > st.titleSize * ts * 0.55) {
      hSize = Math.round(hSize * 0.94);
      lines = fits(hSize);
    }
    const ls = -0.02 * hSize;
    lines.forEach((line) => {
      items.push({ t: 'text', x: pad, y: y + hSize * 0.86, s: line, size: hSize, w: hWeight, fill: C.text, ls });
      y += hSize * 1.1;
    });
  }
  if (st.subtitle) {
    const ss = Math.max(hSize * 0.5, 14 * ts);
    y += 16 * s;
    // wrap instead of running past the right inset (a subtitle that fits stays exactly as typed)
    const maxW = W - 2 * pad - 2;
    const sOpts = { ls: -0.011 * ss };
    const subLines = measure(st.subtitle, ss, sOpts) <= maxW ? [st.subtitle] : balanced(st.subtitle, ss, maxW, sOpts);
    subLines.forEach((line, i) => {
      if (i) y += ss * 1.2;
      items.push({ t: 'text', x: pad, y: y + ss * 0.86, s: line, size: ss, w: 400, fill: C.secondary, ls: -0.011 * ss });
    });
    y += ss * 1.1;
  }

  // ---------- footer (Figma 796:283): logo · source · SPAN.APP, or hidden ----------
  const showFooter = st.footer !== false;
  const fy = H - 88 * s - (pad - 64 * s); // vertical centre of the footer row (moves in with extra padding)
  const logoH = 37.65 * ts;
  const arrowS = 40 * ts;
  if (showFooter) {
    const logoW = (LOGO.width / LOGO.height) * logoH;
    const leftW = logoW + 28 * s;
    const brandSize = 32 * ts;
    const brandLs = 0.04 * brandSize;
    const brandW = measure(brand, brandSize, { weight: 500, mono: true, ls: brandLs });
    const rightW = brandW + 12 * s + arrowS;
    items.push({ t: 'logo', x: pad, y: fy - logoH / 2, h: logoH, fill: C.secondary });
    items.push({ t: 'text', x: W - pad - rightW, y: fy + brandSize * 0.36, s: brand, size: brandSize, w: 500, mono: true, ls: brandLs, fill: C.brandText });
    items.push({ t: 'arrow', x: W - pad - arrowS, y: fy - arrowS / 2, size: arrowS, stroke: C.brandText });
    if (st.source) {
      const srcSize = 28 * ts;
      const srcW = measure(st.source, srcSize, { ls: -0.011 * srcSize });
      const free = Math.max(0, (W - 2 * pad - leftW - rightW - srcW) / 2);
      items.push({ t: 'text', x: pad + leftW + free, y: fy + srcSize * 0.36, s: st.source, size: srcSize, w: 400, fill: C.muted, ls: -0.011 * srcSize });
    }
  }

  // ---------- chart region ----------
  const cx0 = pad;
  const cx1 = W - pad;
  let cy0 = y + 56 * s;
  const footerTop = fy - Math.max(logoH, arrowS) / 2;
  // chart ends 56px (at 1920) above the footer row, or at the bottom inset when hidden
  const cy1 = showFooter ? footerTop - 56 * s : H - pad;

  // Y-axis title (mono caps, above the plot) + legend on the same row
  const capsLs = 0.08 * k;
  // Line-type extras: names at the line ends replace the legend; a second axis
  // takes the series listed in y2Cols (only when some series stay on the left)
  const lineish = ['line', 'dots', 'area'].includes(st.type);
  const endName = lineish && !!st.endName;
  const y2Names = lineish && Array.isArray(st.y2Cols) ? st.y2Cols : [];
  const onY2 = (sr) => y2Names.includes(sr.name);
  const hasData = (sr) => sr.values.some((v) => !Number.isNaN(v));
  const y2On = series.some((sr) => onY2(sr) && hasData(sr)) && series.some((sr) => !onY2(sr) && hasData(sr));
  const nameOf = (sr) => (y2On && onY2(sr) ? `${sr.name} (right axis)` : sr.name);
  const y2Lab = y2On && st.y2Label ? st.y2Label : '';
  const multi = series.length > 1 && st.legend && !endName && !['pie', 'doughnut', 'semi', 'radial', 'dumbbell'].includes(st.type);
  const radialType = ['pie', 'doughnut', 'semi', 'radial', 'dumbbell'].includes(st.type);
  if ((st.yLabel && !radialType) || multi || y2Lab) {
    // the legend gets its own row when both axis titles need this one, or when its
    // "(right axis)" names would run into the Y label
    const legendW = multi ? series.reduce((sum, sr) => sum + measure(nameOf(sr), k, { weight: 500 }) + 46 * s + k * 0.3, 0) : 0;
    const yLabW = st.yLabel ? measure(st.yLabel.toUpperCase(), k, { mono: true, ls: capsLs }) : 0;
    const crowded = y2On && cx1 - legendW < cx0 + yLabW + 32 * s;
    const labY = multi && (y2Lab || crowded) ? cy0 + k * 2 : cy0;
    if (st.yLabel) items.push({ t: 'text', x: cx0, y: labY + k * 0.8, s: st.yLabel.toUpperCase(), size: k, w: 400, mono: true, ls: capsLs, fill: C.axisLabel });
    if (y2Lab) items.push({ t: 'text', x: cx1, y: labY + k * 0.8, s: y2Lab.toUpperCase(), size: k, w: 400, mono: true, ls: capsLs, fill: C.axisLabel, anchor: 'end' });
    if (multi) {
      let lx = cx1;
      [...series].reverse().forEach((sr) => {
        const name = nameOf(sr);
        const w = measure(name, k, { weight: 500 });
        lx -= w;
        items.push({ t: 'text', x: lx, y: cy0 + k * 0.8, s: name, size: k, w: 500, fill: C.secondary });
        lx -= 14 * s + k * 0.3;
        items.push({ t: 'circle', cx: lx + k * 0.3, cy: cy0 + k * 0.45, r: k * 0.3, fill: sr.color });
        lx -= 32 * s;
      });
    }
    cy0 = labY + k * 2.4;
  }

  const empty = !series.length || !cats.length;
  if (empty || cy1 - cy0 < 40 * s) {
    items.push({
      t: 'text', x: W / 2, y: (cy0 + cy1) / 2, size: k * 1.2, w: 500, fill: C.muted, anchor: 'middle',
      s: !cats.length ? 'Paste some data to begin' : 'Turn on at least one Y column',
    });
    return { items, width: W, height: H };
  }

  // ---------- part-to-whole + comparison charts ----------
  const RADIAL = ['pie', 'doughnut', 'semi', 'radial', 'dumbbell'];
  if (RADIAL.includes(st.type)) {
    if (st.type === 'dumbbell' && series.length < 2) {
      items.push({ t: 'text', x: W / 2, y: (cy0 + cy1) / 2, size: k * 1.2, w: 500, fill: C.muted, anchor: 'middle', s: 'Dumbbell needs two Y columns' });
      return { items, width: W, height: H };
    }
    const rctx = { st, C, s, k, series, cats, fmt, catColor, onColor, format, box: { x: cx0, y: cy0, w: cx1 - cx0, h: cy1 - cy0 } };
    if (st.type === 'dumbbell') drawDumbbell(items, rctx);
    else if (st.type === 'radial') drawRadialBars(items, rctx);
    else drawRadialPart(items, rctx, st.type);
    return { items, width: W, height: H };
  }

  // ---------- horizontal bars (reference chart, right) ----------
  if (st.type === 'hbar') {
    // "Group series" draws every series as a stack of bars per category;
    // otherwise only the first series is drawn, as before.
    const grouped = !!st.hbarGroup && series.length > 1;
    const drawn = grouped ? series : [series[0]];
    const m = drawn.length;
    const maxV = Math.max(0, ...drawn.flatMap((sr) => sr.values).filter((v) => !Number.isNaN(v)));
    const n = cats.length;
    // Bars grow with the plot height (square / portrait), capped so a short
    // list never turns into slabs; the gap stays ≤ 28% of a bar (of a group, when grouped).
    const rawSlot = (cy1 - cy0) / n;
    const barH = Math.min(rawSlot * 0.78, 200 * s * (grouped ? Math.min(m, 2) : 1)); // group height
    const slot = Math.min(rawSlot, barH / 0.74);
    const band = barH / m;                                   // one series' share of the group
    const gapB = grouped ? Math.min(6 * s, band * 0.12) : 0; // space between bars in a group
    // Labels and values grow with the bar, between 1× and 1.7× the axis text size
    // (grouped bars can be thinner than that floor: values then shrink to fit the bar, or are dropped below 0.6×)
    const valSize = Math.min(Math.max(k * 1.05, Math.min((band - gapB) * 0.42, k * 1.7)), grouped ? (band - gapB) * 0.8 : Infinity);
    const showValues = st.barValues !== false && valSize >= k * 0.6;
    const labelSize = Math.max(k * 1.15, Math.min(barH * 0.4, k * 1.6));
    const labelW = Math.max(...cats.map((c) => measure(c, labelSize, { weight: 400 })));
    const px0 = cx0 + labelW + 40 * s;
    const px1 = cx1 - 12 * s;
    const Xv = (v) => px0 + (maxV ? (Math.max(0, v) / maxV) * (px1 - px0) : 0);

    items.push({ t: 'line', x1: px0, y1: cy0, x2: px0, y2: cy0 + slot * n, stroke: C.grid, w: hair });
    cats.forEach((c, i) => {
      const gy = cy0 + slot * i + (slot - barH) / 2;
      items.push({ t: 'text', x: px0 - 40 * s, y: gy + barH / 2 + labelSize * 0.35, s: c, size: labelSize, w: 400, fill: C.text, anchor: 'end' });
      drawn.forEach((sr, j) => {
        const v = sr.values[i];
        if (Number.isNaN(v)) return;
        const fillC = series.length > 1 ? sr.color : catColor(i);
        const by = gy + j * band + gapB / 2;
        const bh = band - gapB;
        const mid = by + bh / 2;
        const bx = px0 + hair / 2;
        const bw = Math.max(0, Xv(v) - bx);
        items.push({
          t: 'bar', dir: 'h', x: bx, y: by, w: bw, h: bh, r: BAR_R,
          fill: fillC, a: 'mark',
        });
        if (!showValues) return;
        const label = fmt(v);
        const lw = measure(label, valSize, { weight: 500 });
        const inside = lw + 28 * s < bw;
        items.push({
          t: 'text', x: inside ? bx + bw - 14 * s : bx + bw + 12 * s, y: mid + valSize * 0.36, s: label, size: valSize, w: 500,
          fill: inside ? onColor(fillC) : C.text, anchor: inside ? 'end' : 'start', a: 'mark',
        });
      });
    });
    return { items, width: W, height: H };
  }

  // ---------- x/y plots: line, dots, area, bar, scatter ----------
  const isBar = st.type === 'bar';
  const isScatter = st.type === 'scatter';
  const fromZero = st.zero || isBar || st.type === 'area';

  const xLabH = st.xLabel ? k * 2.6 : 0;
  const xTickH = k * (isBar ? 3.3 : 2);
  const py0 = cy0 + k * 0.5;
  const py1 = cy1 - xTickH - xLabH;

  // value range of a set of series, padded or anchored at zero
  const span = (list) => {
    const all = list.flatMap((sr) => sr.values).filter((v) => !Number.isNaN(v));
    let lo = Math.min(...all);
    let hi = Math.max(...all);
    if (fromZero) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
    else { const p = (hi - lo) * 0.04; lo -= p; hi += p; }
    return [lo, hi];
  };
  // each axis formats with the units of its own series (%, $, € or plain)
  const sideFormat = (list) => ['pct', 'usd', 'eur'].find((f) => list.some((sr) => sr.format === f)) || 'auto';
  const leftSeries = y2On ? series.filter((sr) => !onY2(sr)) : series;
  const rightSeries = y2On ? series.filter(onY2) : [];
  const fmtFor = (f) => (v, step) => formatValue(v, f, step);
  const fmtL = y2On ? fmtFor(sideFormat(leftSeries)) : fmt;
  const fmtR = fmtFor(sideFormat(rightSeries));

  let [mn, mx] = span(leftSeries);
  if (isBar && series.length === 1 && st.barValues !== false) { const p = (mx - mn) * 0.08; if (mx > 0) mx += p; if (mn < 0) mn -= p; }
  const nt = niceTicks(mn, mx, Math.max(3, Math.min(6, Math.round((py1 - py0) / (90 * s)))));
  const yLabels = nt.ticks.map((v) => fmtL(v, nt.step).toUpperCase()); // axis text is uppercase
  const tickOpts = { mono: true };
  const yTickW = Math.max(...yLabels.map((l) => measure(l, k, tickOpts))) + 24 * s;
  // second axis: same number of intervals, so its labels sit on the left axis's gridlines
  const nt2 = y2On ? alignedTicks(...span(rightSeries), nt.ticks.length - 1) : null;
  const y2Labels = nt2 ? nt2.ticks.map((v) => fmtR(v, nt2.step).toUpperCase()) : [];
  const y2TickW = nt2 ? Math.max(...y2Labels.map((l) => measure(l, k, tickOpts))) + 24 * s : 0;

  // endpoint labels (value and/or series name) to the right of each line's last point;
  // space is reserved on the right only for lines that reach the last category
  const endValue = lineish && !!st.endValue;
  const endDot = lineish && !!st.endDot;
  const evSize = k * 1.4;  // end value
  const enSize = k * 0.95; // end name
  const endR = Math.max(st.dotSize * 1.6, st.lineWidth * 2.2) * s; // end dot radius
  const endGap = endR + 14 * s;
  const nameW = Math.max(160 * s, (cx1 - cx0) * 0.26); // names wrap (3 lines) and clip to this
  const ends = (endValue || endName) ? series.map((sr) => {
    const li = lastIndex(sr.values);
    if (li < 0) return null;
    const vText = endValue ? (y2On && onY2(sr) ? fmtR : fmtL)(sr.values[li]) : '';
    const nameOpts = { weight: 500 };
    const nameLines = endName ? wrap(nameOf(sr), enSize, nameW, nameOpts, 3).map((l) => clip(l, enSize, nameW, nameOpts)) : [];
    const w = Math.max(vText ? measure(vText, evSize, { weight: 600 }) : 0, ...nameLines.map((l) => measure(l, enSize, nameOpts)));
    return { sr, li, vText, nameLines, w, atEnd: li === cats.length - 1 };
  }).filter(Boolean) : [];
  const atEnd = ends.filter((e) => e.atEnd);
  const endW = atEnd.length ? endGap + Math.max(...atEnd.map((e) => e.w)) + 8 * s : 0;

  const px0 = cx0 + yTickW;
  const px1 = cx1 - y2TickW - endW;
  const Y = (v) => py1 - ((v - nt.lo) / (nt.hi - nt.lo)) * (py1 - py0);
  const Y2 = nt2 ? (v) => py1 - ((v - nt2.lo) / (nt2.hi - nt2.lo)) * (py1 - py0) : Y;
  const Yof = (sr) => (y2On && onY2(sr) ? Y2 : Y);

  // X scale: categorical, or numeric for scatter
  const n = cats.length;
  let X;
  let xTicks;
  const inset = isBar ? 0 : 24 * s; // breathing room so end dots clear the frame
  if (isScatter) {
    const xs = cats.map((c, i) => { const v = toNumber(c); return Number.isNaN(v) ? i : v; });
    const xt = niceTicks(Math.min(...xs), Math.max(...xs), Math.max(3, Math.round((px1 - px0) / (320 * s))));
    const lo = Math.min(...xs) === xt.lo ? xt.lo - xt.step / 2 : xt.lo;
    const hi = Math.max(...xs) === xt.hi ? xt.hi + xt.step / 2 : xt.hi;
    X = (v) => px0 + inset + ((v - lo) / (hi - lo)) * (px1 - px0 - 2 * inset);
    xTicks = xt.ticks.filter((v) => v >= lo && v <= hi).map((v) => ({ x: X(v), label: formatValue(v, 'auto').toUpperCase() }));
    series.forEach((sr) => { sr.xs = xs; });
  } else {
    const band = (px1 - px0) / n;
    X = (i) => (isBar ? px0 + band * (i + 0.5) : n === 1 ? (px0 + px1) / 2 : px0 + inset + (i * (px1 - px0 - 2 * inset)) / (n - 1));
    if (isBar) {
      // bar labels wrap onto two lines inside their band; a line that still
      // doesn't fit is cut with an ellipsis
      const maxW = band * 0.92;
      const cut = (line) => clip(line, k, maxW, tickOpts);
      xTicks = cats.map((c, i) => ({ x: X(i), lines: wrap(String(c).toUpperCase(), k, maxW, tickOpts, 2).map(cut) }));
    } else {
      const maxLabel = Math.max(...cats.map((c) => measure(String(c).toUpperCase(), k, tickOpts))) + 24 * s;
      const slotW = (px1 - px0) / Math.max(1, n - 1);
      const every = Math.max(1, Math.ceil(maxLabel / slotW));
      xTicks = cats.map((c, i) => ({ x: X(i), label: String(c).toUpperCase(), show: i % every === 0 })).filter((t) => t.show);
    }
  }

  // grid: horizontal at y ticks, vertical at x ticks
  // (with "Horizontal grid" off, the bottom and zero rules stay as the chart's floor)
  nt.ticks.forEach((v, i) => {
    const atBase = i === 0;
    if (st.hGrid !== false || atBase || v === 0) items.push({ t: 'line', x1: px0, y1: Y(v), x2: px1, y2: Y(v), stroke: C.grid, w: hair });
    items.push({ t: 'text', x: px0 - 24 * s, y: Y(v) + k * 0.36, s: yLabels[i], size: k, w: 400, mono: true, fill: C.text, anchor: 'end' });
    if (nt2) items.push({ t: 'text', x: cx1, y: Y(v) + k * 0.36, s: y2Labels[i], size: k, w: 400, mono: true, fill: C.text, anchor: 'end' });
  });
  xTicks.forEach((t) => {
    if (st.vGrid && !isBar) items.push({ t: 'line', x1: t.x, y1: py0, x2: t.x, y2: py1, stroke: C.grid, w: hair });
    const lines = t.lines || [t.label];
    lines.forEach((line, li) => {
      // keep the label inside the frame: re-anchor near the edges
      const half = measure(line, k, tickOpts) / 2;
      const anchor = t.x - half < cx0 ? 'start' : t.x + half > cx1 ? 'end' : 'middle';
      const x = anchor === 'start' ? Math.max(cx0, t.x - half) : anchor === 'end' ? Math.min(cx1, t.x + half) : t.x;
      items.push({ t: 'text', x, y: py1 + k * 1.6 + li * k * 1.3, s: line, size: k, w: 400, mono: true, fill: C.text, anchor });
    });
  });
  if (st.xLabel) {
    items.push({ t: 'text', x: (px0 + px1) / 2, y: py1 + xTickH + k * 1.6, s: st.xLabel.toUpperCase(), size: k, w: 400, mono: true, ls: capsLs, fill: C.axisLabel, anchor: 'middle' });
  }

  // marks
  if (isBar) {
    const single = series.length === 1;
    const band = (px1 - px0) / n;
    const group = band * 0.64;
    const bw = group / series.length;
    const gap = Math.min(6 * s, bw * 0.12);
    series.forEach((sr, j) => sr.values.forEach((v, i) => {
      if (Number.isNaN(v)) return;
      const x = X(i) - group / 2 + j * bw + gap / 2;
      const y0 = Y(0);
      const y1 = Y(v);
      const top = Math.min(y0, y1);
      const h = Math.abs(y1 - y0);
      items.push({
        t: 'bar', x, y: top, w: bw - gap, h, r: BAR_R, neg: v < 0,
        fill: single ? catColor(i) : sr.color, a: 'mark',
      });
      if (single && st.barValues !== false) {
        // value above (below, when negative) each bar, sized with the bar width
        const vs = Math.max(k, Math.min((bw - gap) * 0.32, k * 1.7));
        items.push({
          t: 'text', x: x + (bw - gap) / 2, y: v < 0 ? top + h + vs * 1.05 : top - vs * 0.4,
          s: fmt(v), size: vs, w: 500, fill: C.text, anchor: 'middle', a: 'mark',
        });
      }
    }));
  } else if (isScatter) {
    series.forEach((sr) => {
      const pts = sr.values.map((v, i) => [sr.xs[i], v]).filter(([, v]) => !Number.isNaN(v));
      if (st.trend) {
        const f = fitTrend(pts);
        if (f) {
          const xs = pts.map(([x]) => x);
          const a = Math.min(...xs);
          const b = Math.max(...xs);
          const ext = (b - a) * 0.06;
          const line = [];
          for (let q = 0; q <= 60; q += 1) {
            const xv = a - ext + ((b - a + 2 * ext) * q) / 60;
            const yv = f(xv);
            if (yv >= nt.lo && yv <= nt.hi) line.push([X(xv), Y(yv)]);
          }
          items.push({ t: 'path', pts: line, stroke: trendC, w: st.lineWidth * s, opacity: series.length === 1 ? 1 : 0.8, a: 'mark' });
        }
      }
      pts.forEach(([xv, v]) => items.push({ t: 'circle', cx: X(xv), cy: Y(v), r: st.dotSize * s, fill: sr.color, a: 'mark' }));
    });
  } else {
    series.forEach((sr) => {
      const right = y2On && onY2(sr);
      const Ys = right ? Y2 : Y;
      const ns = right ? nt2 : nt;
      const segments = [];
      let cur = [];
      sr.values.forEach((v, i) => {
        if (Number.isNaN(v)) { if (cur.length) segments.push(cur); cur = []; }
        else cur.push([X(i), Ys(v)]);
      });
      if (cur.length) segments.push(cur);
      segments.forEach((pts) => {
        if (st.type === 'area' && pts.length > 1) {
          items.push({ t: 'path', pts: [...pts, [pts.at(-1)[0], Ys(ns.lo > 0 ? ns.lo : 0)], [pts[0][0], Ys(ns.lo > 0 ? ns.lo : 0)]], fill: sr.color, opacity: 0.14, closed: true, a: 'mark' });
        }
        items.push({ t: 'path', pts, stroke: sr.color, w: st.lineWidth * s, a: 'mark' });
      });
      if (st.type === 'dots' || (st.type === 'area' && st.areaDots)) {
        sr.values.forEach((v, i) => { if (!Number.isNaN(v)) items.push({ t: 'circle', cx: X(i), cy: Ys(v), r: st.dotSize * s, fill: sr.color, ring: st.type === 'area' ? C.bg : undefined, rw: 2 * s, a: 'mark' }); });
      }
      if (st.trend) {
        const pts = sr.values.map((v, i) => [i, v]).filter(([, v]) => !Number.isNaN(v));
        const f = fitTrend(pts);
        if (f && pts.length > 2) {
          const line = [];
          for (let q = 0; q <= 60; q += 1) {
            const xv = ((n - 1) * q) / 60;
            const yv = f(xv);
            if (yv >= ns.lo && yv <= ns.hi) line.push([X(xv), Ys(yv)]);
          }
          items.push({ t: 'path', pts: line, stroke: trendC, w: st.lineWidth * s * 0.75, opacity: series.length === 1 ? 1 : 0.8, a: 'mark' });
        }
      }
    });

    // "subway stop" on each line's last point: background-filled, ringed in the line colour
    if (endDot) {
      series.forEach((sr) => {
        const li = lastIndex(sr.values);
        if (li < 0) return;
        items.push({
          t: 'circle', cx: X(li), cy: Yof(sr)(sr.values[li]), r: endR,
          fill: C.bg, ring: sr.color, rw: Math.max(2, st.lineWidth * 0.9) * s, a: 'mark',
        });
      });
    }
    // value and/or name right of each endpoint. Labels in the right-hand column are
    // nudged apart so they never overlap, and kept between the plot's top and bottom
    // (if there are too many to fit, they share the space and may touch).
    const blocks = ends.map((e) => {
      const lead = e.vText ? evSize : enSize;
      const h = (e.vText ? evSize * 1.15 : 0) + e.nameLines.length * enSize * 1.25;
      return { ...e, top: Yof(e.sr)(e.sr.values[e.li]) - lead * 0.6, h };
    });
    const col = blocks.filter((b) => b.atEnd).sort((a, b) => a.top - b.top);
    col.forEach((b, i) => { if (i) b.top = Math.max(b.top, col[i - 1].top + col[i - 1].h + 6 * s); });
    const over = col.length ? col.at(-1).top + col.at(-1).h - (py1 + k) : 0;
    if (over > 0) col.forEach((b) => { b.top -= over; });
    const topLim = py0 - k;
    if (col.length && col[0].top < topLim) {
      const total = col.reduce((sum, b) => sum + b.h, 0);
      const gap = col.length > 1 ? (py1 + k - topLim - total) / (col.length - 1) : 0;
      let t = topLim;
      col.forEach((b) => { b.top = t; t += b.h + gap; });
    }
    blocks.forEach((b) => {
      // a label for a line that ends early flips to the left of its point if it would run past the edge
      const flip = !b.atEnd && X(b.li) + endGap + b.w > px1 + endW;
      const x = flip ? X(b.li) - endGap : X(b.li) + endGap;
      const anchor = flip ? 'end' : 'start';
      let ty = b.top;
      if (b.vText) {
        items.push({ t: 'text', x, y: ty + evSize * 0.86, s: b.vText, size: evSize, w: 600, fill: C.text, anchor, a: 'mark' });
        ty += evSize * 1.15;
      }
      b.nameLines.forEach((line) => {
        items.push({ t: 'text', x, y: ty + enSize * 0.9, s: line, size: enSize, w: 500, fill: C.secondary, anchor, a: 'mark' });
        ty += enSize * 1.25;
      });
    });
  }

  return { items: items.filter(Boolean), width: W, height: H };
}
