/**
 * Brand vectors read from src/assets/brand/ at build time, so the chart
 * can draw them in any colour in both SVG and canvas output.
 * - span-logo.svg — footer logo (required)
 * - arrow.svg     — footer arrow chip (optional; a drawn stand-in is used
 *                   until the exact Figma export is dropped in)
 */
import raw from '../assets/brand/span-logo.svg?raw';

function parseSvg(src) {
  const vb = src.match(/viewBox="([^"]+)"/)?.[1].split(/[\s,]+/).map(Number) ?? [0, 0, 24, 24];
  return {
    width: vb[2],
    height: vb[3],
    paths: [...src.matchAll(/\sd="([^"]+)"/g)].map((m) => m[1]),
    stroked: /stroke="(?!none)[^"]*"/.test(src),
  };
}

export const LOGO = parseSvg(raw);

const optional = import.meta.glob('../assets/brand/arrow.svg', { query: '?raw', import: 'default', eager: true });
const arrowRaw = Object.values(optional)[0];
export const ARROW = arrowRaw ? parseSvg(arrowRaw) : null;
