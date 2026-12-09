# Span Graph

Branded graph tool: paste data, pick a chart type, and export a
Span-styled chart as PNG (2×) or SVG. Same stack and panel design as
the dithering app.

## Run it

```bash
npm install
npm run dev      # opens on http://localhost:5173
```

Production build: `npm run build` (output in `dist/`, deployable to any
static host).

## Asset layout

Matches the Figma "Data Journalism" template (file 0426, node 796:279),
designed at 1920 × 1080. Geometry (insets, footer position) scales with
the short side; type scales with the frame's area, so square and
portrait formats keep text legible. The heading wraps to as many lines
as it needs and steps its size down if it would take more than a third
of the frame, so it is never clipped.

- Heading 72px Roobert (−2% tracking) and sub-heading 36px, 64px inset
- Chart area between the header and the footer
- Footer: 219px fade band; Span logo · source line · SPAN.APP (Roobert
  Mono, 4% tracking) + arrow chip, centred 88px from the bottom

Chart styling follows the Span reference charts: mono axis text and
caps axis titles, light grid on both axes, palette-coloured bars, and a
trend line in the next palette colour after the plotted series.

## Workflow

1. Paste CSV or cells from Sheets/Excel into the Data box at the top of
   **Graph** — or drop a CSV/TSV on the stage, paste anywhere on the
   page, or click the stage to browse. The first row becomes column
   names.
2. **Graph**: pick the X column; toggle each Y column on/off. Each series
   takes the next palette color (the dot shows which).
3. **Text**: title, subtitle, source line, heading and axis text size,
   legend on/off, footer on/off (logo, source and SPAN.APP; the chart
   takes the space when hidden). Axis titles live in Graph (X Label / Y Label).
4. **Chart**: type, then the options that apply to it.
   - *Line, line + dot, area* (with a Dots toggle), *scatter*: line
     width, dot size, trend line, start at zero, vertical grid.
   - *Bar, horizontal bar*: border radius, values on/off. One palette color per
     category for a single series; one per series otherwise.
   - *Dumbbell*: first two Y columns per category, joined by a line.
   - *Pie, doughnut, semi-circle*: first Y column, one slice per
     category, share labels on slices that fit; the doughnut and
     semi-circle centre shows the leading share for percentage data,
     or the total (captioned with the Y label).
   - *Radial bar*: one ring per category from 12 o'clock; percentages
     fill a full turn at 100%, other values scale to the largest.
   The legend lists categories for these, and sits to the right on wide
   frames or below on square and portrait.
5. **Size**: slide 1920×1080, post 1200×675, square or portrait.
6. **Animation**: Animate graph on/off (default on), Duration (1.5s),
   Replay. The build-in plays in the preview when the chart changes and
   on Replay; other edits jump to the end state.
7. Export PNG (2× retina), SVG (vector, opens in Figma), Copy the PNG to
   the clipboard, or **Export for Framer** (below).

## Export for Framer

"Export for Framer" opens a sheet with a live preview and the embed code.
The snippet is a self-contained HTML block: a wrapper with the chart's
aspect ratio and an inline SVG that fills it, plus a few lines of script.

- No footer, no builder UI, transparent background; fonts come from the
  host page (Roobert first, then system faces).
- The animation is CSS inside the SVG, paused until the script adds the
  `play` class the first time the chart is at least 35% in view, once.
  No replay on scrolling away and back. `prefers-reduced-motion` shows
  the finished chart at once.
- Paste into a Framer **Embed** component set to HTML. Size the Embed by
  width; height follows the chart's aspect ratio. The PNG and SVG
  exports are unchanged and stay static.

The build-in is one left-to-right reveal for every chart type: the marks
(lines, areas, dots, bars, slices, rings, value labels) sit inside an SVG
clip-path whose rectangle scales from the graph's leftmost point to its
rightmost, so lines draw along their path, areas follow their line, bars
appear in horizontal order. Grid, axes, ticks, heading, legend and footer
stay still. Easing is an ease-out cubic; the CSS lives in `render.js`
(`animationCSS`).


Number format is detected from the data: cells containing `%`, `$` or
`€` format the axis accordingly. Settings and the last dataset are
remembered in the browser.

Panel layout, controls and default values follow the Figma file
"-bydamien › Graph Tool" (node 58:52).

## Brand defaults

- **Theme** — four editable swatches: heading `#282523`, secondary text
  `#544F4A`, grid `#D8D5D0`, background `#FDFCFA`.
  Switching Span Light / Span Dark resets them.
- **Palette** — seven series colors, editable by swatch or hex and
  reorderable by dragging the grip (or arrow keys on a focused grip).
  Series and categories take colors in list order; the trend line takes
  the next color after the series in use. Default order:
  `#F6C643`, `#D85727`, `#7ED0DD`, `#4193A9`, `#79AFF9`, `#306FC4`,
  `#301B70`.

Fixed (no UI): the Span logo and SPAN.APP + arrow in the footer, on the
same background as the chart. Single-series bars take one palette
color per category; multi-series bars take one color per series.
Themes live in `src/lib/themes.js`.

Fonts: chart and UI use Roobert first and fall back to system faces.
Installed locally, Roobert is picked up by both the preview and the PNG
export. To ship it to everyone, add `@font-face` rules in
`src/styles.css` pointing at the font files.

Logo: `src/assets/brand/span-logo.svg` is read at build time and drawn
in the theme's secondary color. Replace the file to update it.

Arrow chip: drawn as a stand-in (Figma's asset CDN wasn't reachable at
build time). Export the arrow from Figma as SVG and drop it in as
`src/assets/brand/arrow.svg`; it's picked up automatically.

## Architecture

- `src/lib/data.js` — CSV/TSV parsing, number cleanup, value formats,
  nice axis ticks. Pure functions.
- `src/lib/scene.js` — frame layout (heading, footer, x/y plots):
  settings → flat list of primitives (text, lines, paths, bars, arcs,
  logo). `src/lib/radial.js` draws pie / doughnut / semi-circle /
  radial bar / dumbbell into the same box; `src/lib/measure.js` is the
  shared text measurer.
- `src/lib/render.js` — two renderers for the same scene: SVG (preview,
  SVG export and the Framer embed; `opts.animate` adds the build-in CSS)
  and canvas (PNG at any pixel ratio, vectors redrawn, no raster
  upscaling). Preview and export always match.
- `src/lib/embed.js` — builds the self-contained Framer snippet.
- `src/lib/themes.js` — brand themes and chart font.
- `src/components/Panel.jsx` — panel rows shared with the dithering app
  (Section, SliderRow, SelectRow, Swatch, Segmented) plus TextRow,
  ToggleRow and HexRow.

To add a chart type: add an entry to `TYPES` in `App.jsx` and draw its
marks in `buildScene` (scene.js) using the existing primitives.
