/** Text measurement shared by the layout modules (canvas-based, DOM-free fallback). */
import { CHART_FONT, CHART_MONO } from './themes.js';

const ctx = typeof document !== 'undefined' ? document.createElement('canvas').getContext('2d') : null;

/** Text width in px, including letter-spacing. */
export function measure(str, size, { weight = 400, mono = false, ls = 0 } = {}) {
  const s = String(str);
  if (!ctx) return s.length * size * (mono ? 0.6 : 0.52) + ls * s.length;
  ctx.font = `${weight} ${size}px ${mono ? CHART_MONO : CHART_FONT}`;
  return ctx.measureText(s).width + ls * s.length;
}
