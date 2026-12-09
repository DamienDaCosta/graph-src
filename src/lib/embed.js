/**
 * "Export for Framer": a self-contained HTML snippet with the animated SVG.
 *
 * - No footer, no builder UI, transparent background (the page shows through).
 * - Fills its container: a wrapper with the chart's aspect ratio, svg at 100%.
 * - Animation is CSS inside the svg (paused); a tiny inline script adds the
 *   `play` class the first time the chart is at least 35% in view, once.
 * - Honours prefers-reduced-motion (the svg's CSS disables the animation, so
 *   the final state shows at once).
 * - No external dependencies. Fonts come from the host page: text asks for
 *   Roobert / Roobert Mono first and falls back to system faces.
 */
import { buildScene } from './scene.js';
import { sceneToSVG } from './render.js';

const uid = () => `sg-${Math.random().toString(36).slice(2, 8)}`;

export function buildEmbed(settings) {
  const id = uid();
  const scene = buildScene({ ...settings, footer: false });
  const animate = settings.animate !== false ? { duration: settings.animDuration || 1.5 } : null;
  const svg = sceneToSVG(scene, { animate, transparent: true, responsive: true, id });
  const ratio = `${scene.width} / ${scene.height}`;
  const script = animate
    ? `<script>(function(){var s=document.getElementById("${id}");if(!s)return;var p=function(){s.classList.add("play")};if(!("IntersectionObserver" in window)){p();return}var o=new IntersectionObserver(function(e){for(var i=0;i<e.length;i++){if(e[i].isIntersecting){p();o.disconnect();break}}},{threshold:0.35});o.observe(s)})();</script>`
    : '';
  const html = `<!-- Span Graph embed · ${scene.width}×${scene.height} · paste into a Framer Embed component -->
<div class="span-graph" style="width:100%;aspect-ratio:${ratio};background:transparent">
${svg}
</div>
${script}`;
  return { html, id, width: scene.width, height: scene.height };
}

/** Standalone document for the in-builder preview iframe (same code, plus a page to scroll). */
export function embedPreviewDocument(html) {
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><style>html,body{margin:0;background:transparent}body{padding:0}</style></head><body>${html}</body></html>`;
}
