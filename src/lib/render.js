/**
 * Renderers for a scene from scene.js.
 * - sceneToSVG: preview + SVG export (vector, editable in Figma); with
 *   opts.animate it carries the build-in: a left-to-right clip wipe over the
 *   marks (CSS, paused until `.play`)
 * - sceneToCanvas: PNG export at any pixel ratio (vectors redrawn, no upscaling)
 */
import { CHART_FONT, CHART_MONO } from './themes.js';
import { LOGO, ARROW } from './logo.js';

const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f2 = (n) => +(+n).toFixed(2);
const isGrad = (f) => f && typeof f === 'object';

/** Rounded bar: vertical bars round the top (bottom when negative), horizontal bars round the right end. */
function barPath({ x, y, w, h, r: radius, neg, dir }) {
  if (dir === 'h') {
    const r = Math.min(radius, h / 2, w);
    if (r <= 0) return `M${x},${y}h${w}v${h}h${-w}Z`;
    return `M${x},${y}h${w - r}q${r},0 ${r},${r}v${h - 2 * r}q0,${r} ${-r},${r}h${-(w - r)}Z`;
  }
  const r = Math.min(radius, w / 2, h);
  if (r <= 0) return `M${x},${y}h${w}v${h}h${-w}Z`;
  return neg
    ? `M${x},${y}h${w}v${h - r}q0,${r} ${-r},${r}h${-(w - 2 * r)}q${-r},0 ${-r},${-r}Z`
    : `M${x},${y + h}v${-(h - r)}q0,${-r} ${r},${-r}h${w - 2 * r}q${r},0 ${r},${r}v${h - r}Z`;
}

/**
 * Annular sector: centre (cx, cy), radii r0 (inner, 0 for a pie) and r1,
 * angles a0 → a1 in radians, 0 at 12 o'clock, clockwise. Optional `cap`
 * rounds the two ends with a radius of (r1 - r0) / 2.
 */
function arcPath({ cx, cy, r0, r1, a0, a1, cap }) {
  const pt = (r, a) => [cx + r * Math.sin(a), cy - r * Math.cos(a)];
  const sweep = a1 - a0;
  if (sweep <= 0) return '';
  if (sweep >= Math.PI * 2 - 1e-6) {
    // full ring / disc: two half arcs so the path closes
    const [x0, y0] = pt(r1, 0); const [x1, y1] = pt(r1, Math.PI);
    let d = `M${f2(x0)},${f2(y0)}A${f2(r1)},${f2(r1)} 0 1 1 ${f2(x1)},${f2(y1)}A${f2(r1)},${f2(r1)} 0 1 1 ${f2(x0)},${f2(y0)}Z`;
    if (r0 > 0) {
      const [i0, j0] = pt(r0, 0); const [i1, j1] = pt(r0, Math.PI);
      d += `M${f2(i0)},${f2(j0)}A${f2(r0)},${f2(r0)} 0 1 0 ${f2(i1)},${f2(j1)}A${f2(r0)},${f2(r0)} 0 1 0 ${f2(i0)},${f2(j0)}Z`;
    }
    return d;
  }
  const large = sweep > Math.PI ? 1 : 0;
  const [sx, sy] = pt(r1, a0); const [ex, ey] = pt(r1, a1);
  const [ix, iy] = pt(r0, a1); const [jx, jy] = pt(r0, a0);
  const cr = cap ? (r1 - r0) / 2 : 0;
  const endCap = cap ? `A${f2(cr)},${f2(cr)} 0 0 1 ${f2(ix)},${f2(iy)}` : `L${f2(ix)},${f2(iy)}`;
  const startCap = cap ? `A${f2(cr)},${f2(cr)} 0 0 1 ${f2(sx)},${f2(sy)}` : 'Z';
  if (r0 <= 0) return `M${f2(cx)},${f2(cy)}L${f2(sx)},${f2(sy)}A${f2(r1)},${f2(r1)} 0 ${large} 1 ${f2(ex)},${f2(ey)}Z`;
  return `M${f2(sx)},${f2(sy)}A${f2(r1)},${f2(r1)} 0 ${large} 1 ${f2(ex)},${f2(ey)}${endCap}A${f2(r0)},${f2(r0)} 0 ${large} 0 ${f2(jx)},${f2(jy)}${startCap}`;
}

/** Stand-in for the footer arrow chip until assets/brand/arrow.svg is added. */
function arrowPaths(x, y, size) {
  const u = size / 40;
  const box = `M${x + 6 * u},${y + 6 * u}h${28 * u}v${28 * u}h${-28 * u}Z`;
  const shaft = `M${x + 13 * u},${y + 20 * u}H${x + 26 * u}`;
  const head = `M${x + 21 * u},${y + 15 * u}L${x + 26 * u},${y + 20 * u}L${x + 21 * u},${y + 25 * u}`;
  return { box, shaft, head, sw: 1.6 * u, r: 3 * u };
}

/** Build-in easing: ease-out cubic — quick start, soft landing, no bounce. */
const EASE = 'cubic-bezier(0.33, 1, 0.68, 1)';

/**
 * Horizontal extent of the animated marks, so the wipe starts exactly at the
 * graph's leftmost point and ends at its rightmost.
 */
function marksExtent(items) {
  let x0 = Infinity;
  let x1 = -Infinity;
  const add = (a, b) => { x0 = Math.min(x0, a); x1 = Math.max(x1, b); };
  for (const it of items) {
    if (!it.a) continue;
    switch (it.t) {
      case 'path': it.pts.forEach((p) => add(p[0] - (it.w || 0), p[0] + (it.w || 0))); break;
      case 'circle': add(it.cx - it.r - (it.rw || 0), it.cx + it.r + (it.rw || 0)); break;
      case 'bar': add(it.x, it.x + it.w); break;
      case 'arc': add(it.cx - it.r1, it.cx + it.r1); break;
      case 'ring': add(it.cx - it.r - it.w / 2, it.cx + it.r + it.w / 2); break;
      case 'text': {
        const w = (it.s?.length || 0) * it.size * 0.6;
        if (it.anchor === 'end') add(it.x - w, it.x);
        else if (it.anchor === 'middle') add(it.x - w / 2, it.x + w / 2);
        else add(it.x, it.x + w);
        break;
      }
      default:
    }
  }
  return Number.isFinite(x0) ? { x0, x1 } : null;
}

/**
 * The CSS that drives the build-in: a clip rectangle over the marks scales
 * from zero width (anchored at the graph's left edge) to full width. Paused
 * until the root svg has the `play` class; `instant` jumps to the end; `reset`
 * drops the animation so it can restart from zero.
 */
function animationCSS(id, D, originX) {
  const q = `#${id}`;
  return [
    `${q} .sg-wipe{transform-box:view-box;transform-origin:${f2(originX)}px 0px;animation:sg-wipe ${f2(D)}s ${EASE} both paused}`,
    `${q}.play .sg-wipe{animation-play-state:running}`,
    `${q}.instant .sg-wipe{animation-duration:0s}`,
    `${q}.reset .sg-wipe{animation:none;transform:scaleX(0)}`,
    '@keyframes sg-wipe{from{transform:scaleX(0)}to{transform:scaleX(1)}}',
    `@media (prefers-reduced-motion:reduce){${q} .sg-wipe{animation:none!important;transform:none!important}}`,
  ].join('');
}

/**
 * Render a scene to SVG markup.
 * opts.animate     — { duration } in seconds: the marks are wrapped in a
 *                    clip-path that reveals them left to right, paused until
 *                    the root svg gets the `play` class. Omit for a static SVG.
 * opts.transparent — leave out the frame background.
 * opts.responsive  — no width/height attributes; the svg fills its container.
 * opts.id          — id for the root svg (needed to scope the animation CSS).
 */
export function sceneToSVG({ items, width, height }, opts = {}) {
  const { animate, transparent, responsive } = opts;
  const id = opts.id || 'sg';
  const D = animate ? Math.max(0.2, +animate.duration || 1.5) : 0;
  const defs = [];
  const extent = animate ? marksExtent(items) : null;
  const wipe = extent ? { x0: extent.x0 - 6, x1: extent.x1 + 6 } : null;
  if (wipe) {
    defs.push(`<clipPath id="${id}-clip"><rect class="sg-wipe" x="${f2(wipe.x0)}" y="0" width="${f2(wipe.x1 - wipe.x0)}" height="${f2(height)}"/></clipPath>`);
  }
  const paint = (f) => {
    if (!isGrad(f)) return f;
    const gid = `${id}-g${defs.length}`;
    defs.push(`<linearGradient id="${gid}" gradientUnits="userSpaceOnUse" x1="${f2(f.x1)}" y1="${f2(f.y1)}" x2="${f2(f.x2)}" y2="${f2(f.y2)}">${f.stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a < 1 ? ` stop-opacity="${a}"` : ''}/>`).join('')}</linearGradient>`);
    return `url(#${gid})`;
  };
  const anim = () => '';
  const statics = [];
  const marks = [];
  let first = true;
  for (const it of items) {
    const body = wipe && it.a ? marks : statics;
    const isBg = first && it.t === 'rect' && it.x === 0 && it.y === 0 && it.w === width && it.h === height;
    first = false;
    switch (it.t) {
      case 'rect':
        if (isBg && transparent) break;
        body.push(`<rect x="${f2(it.x)}" y="${f2(it.y)}" width="${f2(it.w)}" height="${f2(it.h)}" rx="${f2(it.r || 0)}" fill="${paint(it.fill)}"/>`);
        break;
      case 'line':
        body.push(`<line x1="${f2(it.x1)}" y1="${f2(it.y1)}" x2="${f2(it.x2)}" y2="${f2(it.y2)}" stroke="${it.stroke}" stroke-width="${f2(it.w)}"/>`);
        break;
      case 'path': {
        if (it.pts.length < 2) break;
        const d = `M${it.pts.map((p) => `${f2(p[0])},${f2(p[1])}`).join('L')}${it.closed ? 'Z' : ''}`;
        const pl = '';
        body.push(it.closed
          ? `<path d="${d}" fill="${paint(it.fill)}" fill-opacity="${it.opacity}"${anim(it)}/>`
          : `<path d="${d}" fill="none" stroke="${it.stroke}" stroke-width="${f2(it.w)}" stroke-linecap="round" stroke-linejoin="round"${pl}${it.dash ? ` stroke-dasharray="${it.dash.map(f2).join(' ')}"` : ''}${it.opacity != null && it.opacity < 1 ? ` stroke-opacity="${it.opacity}"` : ''}${anim(it)}/>`);
        break;
      }
      case 'circle':
        body.push(`<circle cx="${f2(it.cx)}" cy="${f2(it.cy)}" r="${f2(it.r)}" fill="${it.fill}"${it.ring ? ` stroke="${it.ring}" stroke-width="${f2(it.rw || 2)}"` : ''}${anim(it)}/>`);
        break;
      case 'ring':
        // stroked circle with a dash: starts at 12 o'clock, clockwise, round caps
        body.push(`<circle cx="${f2(it.cx)}" cy="${f2(it.cy)}" r="${f2(it.r)}" fill="none" stroke="${it.stroke}" stroke-width="${f2(it.w)}" stroke-linecap="round" pathLength="1" stroke-dasharray="${f2(it.frac)} 1"${it.opacity != null ? ` stroke-opacity="${it.opacity}"` : ''} transform="rotate(-90 ${f2(it.cx)} ${f2(it.cy)})"${anim(it)}/>`);
        break;
      case 'bar':
        body.push(`<path d="${barPath(it)}" fill="${paint(it.fill)}"${it.stroke ? ` stroke="${it.stroke}" stroke-width="${f2(it.sw)}"` : ''}${anim(it)}/>`);
        break;
      case 'arc':
        body.push(`<path d="${arcPath(it)}" fill="${it.fill}"${it.opacity != null ? ` fill-opacity="${it.opacity}"` : ''}${it.stroke ? ` stroke="${it.stroke}" stroke-width="${f2(it.sw)}" stroke-linejoin="round"` : ''}${anim(it)}/>`);
        break;
      case 'text':
        body.push(`<text x="${f2(it.x)}" y="${f2(it.y)}" font-family="${(it.mono ? CHART_MONO : CHART_FONT).replace(/"/g, "'")}" font-size="${f2(it.size)}" font-weight="${it.w}" fill="${it.fill}" text-anchor="${it.anchor || 'start'}"${it.ls ? ` letter-spacing="${f2(it.ls)}"` : ''}${it.rot ? ` transform="rotate(${it.rot} ${f2(it.x)} ${f2(it.y)})"` : ''}${anim(it)}>${esc(it.s)}</text>`);
        break;
      case 'logo':
        body.push(`<g transform="translate(${f2(it.x)} ${f2(it.y)}) scale(${f2(it.h / LOGO.height * 1000) / 1000})" fill="${it.fill}">${LOGO.paths.map((d) => `<path d="${d}"/>`).join('')}</g>`);
        break;
      case 'arrow':
        if (ARROW) {
          const sc = it.size / Math.max(ARROW.width, ARROW.height);
          const paintAttr = ARROW.stroked ? `fill="none" stroke="${it.stroke}"` : `fill="${it.stroke}"`;
          body.push(`<g transform="translate(${f2(it.x)} ${f2(it.y)}) scale(${f2(sc * 1000) / 1000})" ${paintAttr}>${ARROW.paths.map((d) => `<path d="${d}"/>`).join('')}</g>`);
        } else {
          const a = arrowPaths(it.x, it.y, it.size);
          body.push(`<g fill="none" stroke="${it.stroke}" stroke-width="${f2(a.sw)}" stroke-linecap="round" stroke-linejoin="round"><rect x="${f2(it.x + it.size * 0.15)}" y="${f2(it.y + it.size * 0.15)}" width="${f2(it.size * 0.7)}" height="${f2(it.size * 0.7)}" rx="${f2(a.r)}"/><path d="${a.shaft}"/><path d="${a.head}"/></g>`);
        }
        break;
      default:
    }
  }
  const size = responsive ? ' style="display:block;width:100%;height:100%"' : ` width="${width}" height="${height}"`;
  const style = wipe ? `<style>${animationCSS(id, D, wipe.x0)}</style>` : '';
  const idAttr = animate || opts.id ? ` id="${id}"` : '';
  const group = wipe ? `<g clip-path="url(#${id}-clip)">${marks.join('')}</g>` : '';
  return `<svg xmlns="http://www.w3.org/2000/svg"${idAttr}${size} viewBox="0 0 ${width} ${height}">${style}${defs.length ? `<defs>${defs.join('')}</defs>` : ''}${statics.join('')}${group}</svg>`;
}

export function sceneToCanvas({ items, width, height }, ratio = 2) {
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(width * ratio);
  canvas.height = Math.round(height * ratio);
  const c = canvas.getContext('2d');
  c.scale(ratio, ratio);

  const paint = (f) => {
    if (!isGrad(f)) return f;
    const g = c.createLinearGradient(f.x1, f.y1, f.x2, f.y2);
    f.stops.forEach(([o, col, a]) => {
      if (a >= 1) { g.addColorStop(o, col); return; }
      // apply stop opacity via a temporary fillStyle round-trip
      c.fillStyle = col;
      const hex = c.fillStyle; // normalised #rrggbb
      const n = parseInt(hex.slice(1), 16);
      g.addColorStop(o, `rgba(${(n >> 16) & 255},${(n >> 8) & 255},${n & 255},${a})`);
    });
    return g;
  };

  for (const it of items) {
    c.save();
    switch (it.t) {
      case 'rect':
        c.fillStyle = paint(it.fill);
        c.beginPath();
        if (it.r && c.roundRect) c.roundRect(it.x, it.y, it.w, it.h, it.r); else c.rect(it.x, it.y, it.w, it.h);
        c.fill();
        break;
      case 'line':
        c.strokeStyle = it.stroke;
        c.lineWidth = it.w;
        c.beginPath();
        c.moveTo(it.x1, it.y1);
        c.lineTo(it.x2, it.y2);
        c.stroke();
        break;
      case 'path':
        if (it.pts.length < 2) break;
        c.beginPath();
        it.pts.forEach((p, i) => (i ? c.lineTo(p[0], p[1]) : c.moveTo(p[0], p[1])));
        if (it.closed) {
          c.closePath();
          c.globalAlpha = it.opacity;
          c.fillStyle = paint(it.fill);
          c.fill();
        } else {
          if (it.opacity != null) c.globalAlpha = it.opacity;
          if (it.dash) c.setLineDash(it.dash);
          c.strokeStyle = it.stroke;
          c.lineWidth = it.w;
          c.lineCap = 'round';
          c.lineJoin = 'round';
          c.stroke();
        }
        break;
      case 'circle':
        c.beginPath();
        c.arc(it.cx, it.cy, it.r, 0, Math.PI * 2);
        c.fillStyle = it.fill;
        c.fill();
        if (it.ring) { c.strokeStyle = it.ring; c.lineWidth = it.rw || 2; c.stroke(); }
        break;
      case 'arc': {
        const p = new Path2D(arcPath(it));
        if (it.opacity != null) c.globalAlpha = it.opacity;
        c.fillStyle = it.fill;
        c.fill(p);
        if (it.stroke) { c.strokeStyle = it.stroke; c.lineWidth = it.sw; c.lineJoin = 'round'; c.stroke(p); }
        break;
      }
      case 'ring':
        if (it.opacity != null) c.globalAlpha = it.opacity;
        c.strokeStyle = it.stroke;
        c.lineWidth = it.w;
        c.lineCap = 'round';
        c.beginPath();
        c.arc(it.cx, it.cy, it.r, -Math.PI / 2, -Math.PI / 2 + it.frac * Math.PI * 2);
        c.stroke();
        break;
      case 'bar': {
        const p = new Path2D(barPath(it));
        c.fillStyle = paint(it.fill);
        c.fill(p);
        if (it.stroke) { c.strokeStyle = it.stroke; c.lineWidth = it.sw; c.stroke(p); }
        break;
      }
      case 'text':
        c.font = `${it.w} ${it.size}px ${it.mono ? CHART_MONO : CHART_FONT}`;
        if ('letterSpacing' in c) c.letterSpacing = `${it.ls || 0}px`;
        c.fillStyle = it.fill;
        c.textAlign = it.anchor === 'middle' ? 'center' : it.anchor === 'end' ? 'right' : 'left';
        c.textBaseline = 'alphabetic';
        if (it.rot) {
          c.translate(it.x, it.y);
          c.rotate((it.rot * Math.PI) / 180);
          c.fillText(it.s, 0, 0);
        } else c.fillText(it.s, it.x, it.y);
        break;
      case 'logo':
        c.translate(it.x, it.y);
        c.scale(it.h / LOGO.height, it.h / LOGO.height);
        c.fillStyle = it.fill;
        LOGO.paths.forEach((d) => c.fill(new Path2D(d)));
        break;
      case 'arrow':
        if (ARROW) {
          const sc = it.size / Math.max(ARROW.width, ARROW.height);
          c.translate(it.x, it.y);
          c.scale(sc, sc);
          ARROW.paths.forEach((d) => {
            if (ARROW.stroked) { c.strokeStyle = it.stroke; c.lineWidth = 1.5; c.stroke(new Path2D(d)); }
            else { c.fillStyle = it.stroke; c.fill(new Path2D(d)); }
          });
        } else {
          const a = arrowPaths(it.x, it.y, it.size);
          c.strokeStyle = it.stroke;
          c.lineWidth = a.sw;
          c.lineCap = 'round';
          c.lineJoin = 'round';
          c.beginPath();
          c.roundRect(it.x + it.size * 0.15, it.y + it.size * 0.15, it.size * 0.7, it.size * 0.7, a.r);
          c.stroke();
          c.stroke(new Path2D(a.shaft));
          c.stroke(new Path2D(a.head));
        }
        break;
      default:
    }
    c.restore();
  }
  return canvas;
}
