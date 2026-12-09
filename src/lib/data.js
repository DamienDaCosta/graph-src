/**
 * Data parsing + value formatting. Pure functions, no DOM.
 */

/** Parse pasted CSV / TSV / semicolon data. First row = column names. */
export function parseTable(text) {
  const lines = String(text).replace(/\r/g, '').split('\n').filter((l) => l.trim());
  if (!lines.length) return { cols: [], rows: [] };
  const head = lines[0];
  const delim = head.includes('\t') ? '\t'
    : head.split(';').length > head.split(',').length ? ';' : ',';
  const split = (line) => {
    const out = [];
    let cur = '';
    let quoted = false;
    for (const c of line) {
      if (c === '"') quoted = !quoted;
      else if (c === delim && !quoted) { out.push(cur.trim()); cur = ''; }
      else cur += c;
    }
    out.push(cur.trim());
    return out;
  };
  return { cols: split(head), rows: lines.slice(1).map(split) };
}

/** "1,234", "$12", "45%" → number. Empty → NaN (gap in the line). */
export function toNumber(v) {
  if (v == null) return NaN;
  const s = String(v).replace(/[\s,$€£%]/g, '');
  return s === '' ? NaN : Number(s);
}

export const Y_FORMATS = [
  { value: 'auto', label: 'Auto' },
  { value: 'compact', label: 'Compact (12k)' },
  { value: 'pct', label: 'Percent' },
  { value: 'usd', label: 'Dollars' },
  { value: 'eur', label: 'Euros' },
];

/** Format a value; `step` (tick step) decides decimals on axes. */
export function formatValue(v, mode, step) {
  // axis ticks: decimals follow the tick step (0.05 → 2); single values keep up to 2
  const dec = step != null
    ? Math.min(3, (String(+step.toPrecision(6)).split('.')[1] || '').length)
    : Math.abs(v) % 1 ? (Math.abs(v) < 1 ? 3 : Math.abs(v) < 10 ? 2 : 1) : 0;
  switch (mode) {
    case 'compact': {
      const a = Math.abs(v);
      if (a >= 1e9) return `${+(v / 1e9).toFixed(1)}B`;
      if (a >= 1e6) return `${+(v / 1e6).toFixed(1)}M`;
      if (a >= 1e3) return `${+(v / 1e3).toFixed(1)}k`;
      return String(+v.toFixed(dec));
    }
    case 'pct': return `${v.toFixed(dec)}%`;
    case 'usd': return `${v < 0 ? '-$' : '$'}${Math.abs(v).toLocaleString('en-US', { minimumFractionDigits: v === 0 && step != null ? 0 : dec, maximumFractionDigits: dec })}`;
    case 'eur': return `${v < 0 ? '-' : ''}${Math.abs(v).toLocaleString('fr-FR', { minimumFractionDigits: v === 0 && step != null ? 0 : dec, maximumFractionDigits: dec })} €`;
    default: return v.toLocaleString('en-US', { minimumFractionDigits: step != null && v !== 0 ? dec : 0, maximumFractionDigits: dec });
  }
}

/** Round axis ticks (1 / 2 / 5 × 10ⁿ) covering [min, max]. */
export function niceTicks(min, max, count = 5) {
  if (min === max) { min -= 1; max += 1; }
  const raw = (max - min) / count;
  const mag = 10 ** Math.floor(Math.log10(raw));
  const r = raw / mag;
  const step = (r < 1.5 ? 1 : r < 3 ? 2 : r < 7 ? 5 : 10) * mag;
  const lo = Math.floor(min / step) * step;
  const hi = Math.ceil(max / step) * step;
  const ticks = [];
  for (let v = lo; v <= hi + step / 2; v += step) ticks.push(+v.toFixed(10));
  return { ticks, lo, hi, step };
}

/**
 * Ticks for a second axis with exactly `intervals` steps, so its labels sit
 * on the left axis's gridlines. Steps are 1 / 2 / 2.5 / 5 × 10ⁿ.
 */
export function alignedTicks(min, max, intervals) {
  if (min === max) { min -= 1; max += 1; }
  const raw = (max - min) / intervals;
  let mag = 10 ** Math.floor(Math.log10(raw));
  const steps = [1, 2, 2.5, 5];
  let si = steps.findIndex((m) => m * mag >= raw - 1e-12);
  if (si < 0) { si = 0; mag *= 10; }
  for (let guard = 0; guard < 40; guard += 1) {
    const step = steps[si] * mag;
    const lo = Math.floor(min / step + 1e-9) * step;
    if (lo + step * intervals >= max - 1e-9) {
      const ticks = [];
      for (let q = 0; q <= intervals; q += 1) ticks.push(+(lo + q * step).toFixed(10));
      return { ticks, lo, hi: lo + step * intervals, step };
    }
    si += 1;
    if (si === steps.length) { si = 0; mag *= 10; }
  }
  return niceTicks(min, max, intervals);
}
