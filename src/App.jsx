import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Section, Subsection, SliderRow, SelectRow, Swatch, TextRow, TextAreaRow, ToggleRow,
} from './components/Panel.jsx';
import { PaletteList } from './components/PaletteList.jsx';
import { parseTable } from './lib/data.js';
import { buildScene } from './lib/scene.js';
import { sceneToSVG, sceneToCanvas } from './lib/render.js';
import { buildEmbed, embedPreviewDocument } from './lib/embed.js';
import { FramerExport } from './components/FramerExport.jsx';
import { THEMES, THEME_KEYS, cloneTheme } from './lib/themes.js';

const STORAGE_KEY = 'span-graph:v10';

// Settings and defaults follow the Figma "Graph Tool" panel (-bydamien, node 58:52).
const SIZES = [
  { value: '1920x1080', label: 'Slide – 1920x1080' },
  { value: '1200x675', label: 'Post – 1200x675' },
  { value: '1080x1080', label: 'Square – 1080x1080' },
  { value: '1080x1350', label: 'Portrait – 1080x1350' },
];

const TYPES = [
  { value: 'line', label: 'Line' },
  { value: 'dots', label: 'Line + dot' },
  { value: 'area', label: 'Area' },
  { value: 'bar', label: 'Bar' },
  { value: 'hbar', label: 'Bar – horizontal' },
  { value: 'scatter', label: 'Scatter' },
  { value: 'dumbbell', label: 'Dumbbell' },
  { value: 'pie', label: 'Pie' },
  { value: 'doughnut', label: 'Doughnut' },
  { value: 'semi', label: 'Semi-circle' },
  { value: 'radial', label: 'Radial bar' },
];

const XY = ['line', 'dots', 'area', 'bar', 'hbar', 'scatter'];
const LINEISH = ['line', 'dots', 'area'];

const DEFAULTS = {
  data: '',
  xCol: '',
  yCols: [],
  // Text
  title: '',
  subtitle: '',
  source: '',
  titleSize: 64,
  titleWeight: 400, // 300 = light heading
  titleLines: 0,    // most heading lines before the size steps down (0 = any)
  tickSize: 24,
  legend: true,
  footer: true,
  // Graph
  xLabel: '',
  yLabel: '',
  // Chart
  type: 'area',
  lineWidth: 3,
  dotSize: 8,
  areaDots: false,
  barRadius: 6,
  barValues: true,
  trend: true,
  zero: true,
  vGrid: true,
  hGrid: true,
  padScale: 1,      // frame inset × this (1–3)
  endDot: false,    // line types: ringed dot on each line's last point
  endValue: false,  // line types: last value beside it
  endName: false,   // line types: series name beside it (replaces the legend)
  hbarGroup: false, // horizontal bars: draw every series, grouped
  y2Cols: [],       // line types: series read against a right-hand axis
  y2Label: '',
  // Size
  width: 1920,
  height: 1080,
  // Animation
  animate: true,
  animDuration: 1.5,
  // Theme
  theme: 'light',
  colors: cloneTheme('light'),
};

function loadSettings() {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null');
    return saved ? { ...DEFAULTS, ...saved } : DEFAULTS;
  } catch {
    return DEFAULTS;
  }
}

const slugify = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 60);

function download(blob, name) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** True when the text looks like a table (≥ 2 columns, ≥ 1 data row). */
const looksLikeTable = (text) => {
  const { cols, rows } = parseTable(text);
  return cols.length >= 2 && rows.length >= 1;
};

export default function App() {
  const [settings, setSettings] = useState(loadSettings);
  const [status, setStatus] = useState('');
  const [dragOver, setDragOver] = useState(false);
  const fileInputRef = useRef(null);
  const previewRef = useRef(null);
  const [replayNonce, setReplayNonce] = useState(0);
  const [framerOpen, setFramerOpen] = useState(false);

  const set = useCallback((key, value) => setSettings((s) => ({ ...s, [key]: value })), []);
  const setColor = useCallback((key, value) => setSettings((s) => ({ ...s, colors: { ...s.colors, [key]: value } })), []);
  const setPaletteColor = (i, c) => setSettings((s) => ({
    ...s, colors: { ...s.colors, palette: s.colors.palette.map((p, j) => (j === i ? c : p)) },
  }));

  useEffect(() => {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch { /* private mode */ }
  }, [settings]);

  useEffect(() => {
    if (!status) return undefined;
    const t = setTimeout(() => setStatus(''), 2400);
    return () => clearTimeout(t);
  }, [status]);

  // Re-measure once Roobert / system fonts are ready
  const [fontsReady, setFontsReady] = useState(false);
  useEffect(() => { document.fonts?.ready.then(() => setFontsReady(true)); }, []);

  // ---------- data in: drop a CSV/TSV on the stage, paste cells anywhere, or browse ----------
  const loadData = useCallback((text, origin) => {
    if (!looksLikeTable(text)) { setStatus('Need at least two columns'); return; }
    const { cols, rows } = parseTable(text);
    setSettings((s) => ({ ...s, data: text, xCol: cols[0], yCols: cols.slice(1), y2Cols: [] })); // new data starts with every series on the left
    setStatus(`${origin} · ${rows.length} rows × ${cols.length} columns`);
  }, []);

  const handleFile = useCallback((file) => {
    if (!file) return;
    file.text().then((t) => loadData(t, file.name));
  }, [loadData]);

  useEffect(() => {
    const onPaste = (e) => {
      const tag = e.target?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return; // typing in a field
      const text = e.clipboardData?.getData('text/plain');
      if (text && looksLikeTable(text)) { e.preventDefault(); loadData(text, 'Pasted'); }
    };
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [loadData]);

  const onDrop = (e) => {
    e.preventDefault();
    setDragOver(false);
    const file = e.dataTransfer.files?.[0];
    if (file) { handleFile(file); return; }
    const text = e.dataTransfer.getData('text/plain');
    if (text) loadData(text, 'Dropped');
  };

  // ---------- columns ----------
  const { cols } = useMemo(() => parseTable(settings.data), [settings.data]);
  const hasData = cols.length >= 2;
  const xCol = cols.includes(settings.xCol) ? settings.xCol : cols[0] || '';
  const yOptions = cols.filter((c) => c !== xCol);

  // Keep column picks valid while the data is edited by hand
  useEffect(() => {
    setSettings((s) => {
      if (cols.length < 2) return s;
      const nextX = cols.includes(s.xCol) ? s.xCol : cols[0];
      const valid = s.yCols.filter((c) => cols.includes(c) && c !== nextX);
      const nextY = valid.length ? valid : cols.filter((c) => c !== nextX);
      if (nextX === s.xCol && nextY.join('\u0000') === s.yCols.join('\u0000')) return s;
      return { ...s, xCol: nextX, yCols: nextY };
    });
  }, [cols]);

  const toggleY = (col, on) => setSettings((s) => {
    const next = on ? [...s.yCols, col] : s.yCols.filter((c) => c !== col);
    return { ...s, yCols: yOptions.filter((c) => next.includes(c)) }; // keep data order
  });

  // ---------- scene ----------
  const scene = useMemo(() => (hasData ? buildScene({ ...settings, xCol }) : null), [settings, xCol, hasData, fontsReady]);
  const svg = useMemo(() => (scene ? sceneToSVG(scene) : ''), [scene]);
  const previewSvg = useMemo(
    () => (scene ? sceneToSVG(scene, settings.animate ? { animate: { duration: settings.animDuration }, id: 'preview' } : {}) : ''),
    [scene, settings.animate, settings.animDuration],
  );

  // ---------- preview playback ----------
  // The build-in animation plays when the chart itself changes (data, type,
  // columns), when animation is switched on, and on Replay. Other edits
  // (text, colours, sizes) jump straight to the end state so typing stays calm.
  const shapeKey = `${settings.type}|${settings.data}|${xCol}|${settings.yCols.join(',')}|${settings.animate}`;
  const lastShape = useRef('');
  const lastReplay = useRef(0);
  useEffect(() => {
    const el = previewRef.current?.querySelector('svg');
    if (!el || !settings.animate) { lastShape.current = shapeKey; return; }
    const fresh = shapeKey !== lastShape.current;
    lastShape.current = shapeKey;
    el.classList.remove('play', 'instant');
    el.classList.add('reset');
    void el.getBoundingClientRect(); // flush: animations are dropped, then re-created from 0
    el.classList.remove('reset');
    if (!fresh && replayNonce === lastReplay.current) el.classList.add('instant');
    lastReplay.current = replayNonce;
    el.classList.add('play');
  }, [previewSvg, shapeKey, replayNonce, settings.animate]);
  const replay = () => setReplayNonce((n) => n + 1);
  const baseName = slugify(settings.title) || 'span-graph';

  // ---------- export ----------
  const exportPNG = async () => {
    if (!scene) return;
    await document.fonts?.ready;
    sceneToCanvas(buildScene({ ...settings, xCol }), 2).toBlob((blob) => download(blob, `${baseName}.png`), 'image/png');
  };
  const exportSVG = () => { if (svg) download(new Blob([svg], { type: 'image/svg+xml' }), `${baseName}.svg`); };
  const copyPNG = async () => {
    if (!scene) return;
    try {
      await navigator.clipboard.write([
        new ClipboardItem({
          'image/png': (document.fonts?.ready ?? Promise.resolve()).then(
            () => new Promise((r) => sceneToCanvas(buildScene({ ...settings, xCol }), 2).toBlob(r, 'image/png')),
          ),
        }),
      ]);
      setStatus('PNG copied');
    } catch {
      setStatus('Copy blocked — use Export');
    }
  };

  const ratio = settings.height / settings.width;

  return (
    <div className="app">
      {/* ---------- left panel ---------- */}
      <aside className="panel">
        <Section title="Text">
          <TextRow label="Title" value={settings.title} placeholder="Heading" onChange={(v) => set('title', v)} />
          <TextRow label="Subtitle" value={settings.subtitle} placeholder="Sub-heading" onChange={(v) => set('subtitle', v)} />
          <TextRow label="Source" value={settings.source} placeholder="Source: …" onChange={(v) => set('source', v)} />

          <Subsection id="typography" title="Typography">
            <SliderRow label="Heading size" value={settings.titleSize} min={32} max={120} step={1} decimals={0}
              onChange={(v) => set('titleSize', v)} />
            <SelectRow
              ariaLabel="Heading lines"
              value={String(settings.titleLines || 0)}
              options={[
                { value: '0', label: 'Heading lines – auto' },
                { value: '1', label: 'Heading lines – 1' },
                { value: '2', label: 'Heading lines – 2' },
                { value: '3', label: 'Heading lines – 3' },
              ]}
              onChange={(v) => set('titleLines', Number(v))}
            />
            <ToggleRow label="Light heading" value={settings.titleWeight === 300}
              onChange={(v) => set('titleWeight', v ? 300 : 400)} />
            <SliderRow label="Axis text size" value={settings.tickSize} min={12} max={40} step={1} decimals={0}
              onChange={(v) => set('tickSize', v)} />
          </Subsection>

          <Subsection id="layout" title="Layout">
            {!(settings.endName && LINEISH.includes(settings.type)) && (
              <ToggleRow label="Legend" value={settings.legend} onChange={(v) => set('legend', v)} />
            )}
            <ToggleRow label="Footer" value={settings.footer} onChange={(v) => set('footer', v)} />
            <SliderRow label="Padding" value={settings.padScale} min={1} max={3} step={0.1} decimals={1}
              onChange={(v) => set('padScale', v)} />
          </Subsection>
        </Section>

        <Section title="Graph">
          <TextAreaRow
            ariaLabel="Data"
            placeholder={'Paste CSV or cells from Sheets\nFirst row = column names'}
            value={settings.data}
            onChange={(v) => set('data', v)}
          />
          <SelectRow
            ariaLabel="X column"
            value={xCol}
            options={hasData ? cols.map((c) => ({ value: c, label: `X – ${c}` })) : [{ value: '', label: 'X – no data yet' }]}
            onChange={(v) => setSettings((s) => ({ ...s, xCol: v, yCols: s.yCols.filter((c) => c !== v) }))}
          />
          {hasData
            ? yOptions.map((c) => {
                const idx = settings.yCols.indexOf(c);
                return (
                  <ToggleRow
                    key={c}
                    label={c}
                    dot={idx >= 0 ? settings.colors.palette[idx % settings.colors.palette.length] : undefined}
                    value={idx >= 0}
                    onChange={(on) => toggleY(c, on)}
                  />
                );
              })
            : <p className="hint">Paste data above, or drop a CSV on the stage, to pick your series.</p>}
          <TextRow label="X Label" value={settings.xLabel} placeholder="None" onChange={(v) => set('xLabel', v)} />
          <TextRow label="Y Label" value={settings.yLabel} placeholder="None" onChange={(v) => set('yLabel', v)} />
        </Section>

        <Section title="Chart">
          <SelectRow ariaLabel="Chart type" value={settings.type} options={TYPES} onChange={(v) => set('type', v)} />
          <SliderRow label="Line width" value={settings.lineWidth} min={1} max={12} step={0.5} decimals={1}
            onChange={(v) => set('lineWidth', v)} />
          <SliderRow label="Dot size" value={settings.dotSize} min={2} max={24} step={1} decimals={0}
            onChange={(v) => set('dotSize', v)} />
          {settings.type === 'area' && (
            <ToggleRow label="Dots" value={settings.areaDots} onChange={(v) => set('areaDots', v)} />
          )}
          {['bar', 'hbar'].includes(settings.type) && (
            <SliderRow label="Border radius" value={settings.barRadius} min={0} max={40} step={1} decimals={0}
              onChange={(v) => set('barRadius', v)} />
          )}
          {['bar', 'hbar'].includes(settings.type) && (
            <ToggleRow label="Values" value={settings.barValues} onChange={(v) => set('barValues', v)} />
          )}
          {XY.includes(settings.type) && !['bar', 'hbar'].includes(settings.type) && (
            <ToggleRow label="Trend line" value={settings.trend} onChange={(v) => set('trend', v)} />
          )}
          {settings.type === 'hbar' && settings.yCols.length > 1 && (
            <ToggleRow label="Group series" value={settings.hbarGroup} onChange={(v) => set('hbarGroup', v)} />
          )}
          {((XY.includes(settings.type) && settings.type !== 'hbar') || settings.type === 'dumbbell') && (
            <Subsection id="grid-scale" title="Grid & scale">
              <ToggleRow label="Start at zero" value={settings.zero} onChange={(v) => set('zero', v)} />
              {XY.includes(settings.type) && (
                <>
                  <ToggleRow label="Vertical grid" value={settings.vGrid} onChange={(v) => set('vGrid', v)} />
                  <ToggleRow label="Horizontal grid" value={settings.hGrid} onChange={(v) => set('hGrid', v)} />
                </>
              )}
            </Subsection>
          )}
          {LINEISH.includes(settings.type) && (
            <Subsection id="line-ends" title="Line ends">
              <ToggleRow label="End dot" value={settings.endDot} onChange={(v) => set('endDot', v)} />
              <ToggleRow label="End value" value={settings.endValue} onChange={(v) => set('endValue', v)} />
              <ToggleRow label="End name" value={settings.endName} onChange={(v) => set('endName', v)} />
            </Subsection>
          )}
          {LINEISH.includes(settings.type) && settings.yCols.length > 1 && (
            <Subsection id="right-axis" title="Right axis">
              {settings.yCols.map((c, i) => (
                <ToggleRow
                  key={`y2-${c}`}
                  label={c}
                  dot={settings.colors.palette[i % settings.colors.palette.length]}
                  value={(settings.y2Cols || []).includes(c)}
                  onChange={(on) => setSettings((s) => ({
                    ...s, y2Cols: on ? [...(s.y2Cols || []), c] : (s.y2Cols || []).filter((x) => x !== c),
                  }))}
                />
              ))}
              {(settings.y2Cols || []).some((c) => settings.yCols.includes(c)) && (
                <TextRow label="Right label" value={settings.y2Label} placeholder="None" onChange={(v) => set('y2Label', v)} />
              )}
            </Subsection>
          )}
        </Section>

        <Section title="Size">
          <SelectRow
            ariaLabel="Size"
            value={`${settings.width}x${settings.height}`}
            options={SIZES}
            onChange={(v) => {
              const [w, h] = v.split('x').map(Number);
              setSettings((s) => ({ ...s, width: w, height: h }));
            }}
          />
        </Section>

        <Section title="Animation">
          <ToggleRow label="Animate graph" value={settings.animate} onChange={(v) => set('animate', v)} />
          {settings.animate && (
            <SliderRow label="Duration" value={settings.animDuration} min={0.5} max={4} step={0.1} decimals={1}
              onChange={(v) => set('animDuration', v)} />
          )}
          {settings.animate && (
            <button type="button" className="export-secondary" disabled={!scene} onClick={replay}>Replay animation</button>
          )}
        </Section>

        <div className="export-stack">
          <button type="button" className="export-primary" disabled={!scene} onClick={exportPNG}>Export PNG</button>
          <div className="export-pair">
            <button type="button" className="export-secondary" disabled={!scene} onClick={copyPNG}>Copy</button>
            <button type="button" className="export-secondary" disabled={!scene} onClick={exportSVG}>SVG</button>
          </div>
          <button type="button" className="export-secondary" disabled={!scene} onClick={() => setFramerOpen(true)}>Export for Framer</button>
        </div>
      </aside>

      {/* ---------- stage ---------- */}
      <main
        className="stage"
        onDragOver={(e) => { e.preventDefault(); setDragOver(true); }}
        onDragLeave={() => setDragOver(false)}
        onDrop={onDrop}
      >
        {scene ? (
          <div
            ref={previewRef}
            className="preview-box"
            style={{
              aspectRatio: `${settings.width} / ${settings.height}`,
              height: `min(calc(100vh - 32px), calc((100vw - 656px) * ${ratio.toFixed(4)}))`,
            }}
            title="Drop or paste new data to replace"
            // SVG is generated from our own scene; text content is escaped in render.js
            dangerouslySetInnerHTML={{ __html: previewSvg }}
          />
        ) : (
          <button
            type="button"
            className={`dropzone dropzone-wide ${dragOver ? 'drag' : ''}`}
            onClick={() => fileInputRef.current?.click()}
          >
            <strong>Drop data here</strong>
            <span>paste cells from Sheets, or click to browse — CSV / TSV</span>
          </button>
        )}
        {status && <span className="status-pill">{status}</span>}
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,.tsv,.txt,text/csv,text/tab-separated-values,text/plain"
          hidden
          onChange={(e) => { handleFile(e.target.files?.[0]); e.target.value = ''; }}
        />
      </main>

      {/* ---------- right panel ---------- */}
      <aside className="panel panel-right">
        <Section title="Theme">
          <SelectRow
            ariaLabel="Theme"
            value={settings.theme}
            options={Object.entries(THEMES).map(([value, t]) => ({ value, label: t.label }))}
            onChange={(v) => setSettings((s) => ({ ...s, theme: v, colors: cloneTheme(v) }))}
          />
          <div className="swatch-row">
            {THEME_KEYS.map(([key, label]) => (
              <Swatch key={key} color={settings.colors[key]} onColor={(c) => setColor(key, c)} ariaLabel={`${label} color`} />
            ))}
          </div>
        </Section>

        <Section title="Palette">
          <PaletteList
            colors={settings.colors.palette}
            onChange={setPaletteColor}
            onReorder={(palette) => setSettings((s) => ({ ...s, colors: { ...s.colors, palette } }))}
          />
          <p className="hint">Drag the grip to reorder. Series and categories take colors in this order; the trend line takes the next one.</p>
        </Section>
      </aside>

      {framerOpen && scene && (
        <FramerExport
          build={() => buildEmbed({ ...settings, xCol })}
          previewDoc={embedPreviewDocument}
          onClose={() => setFramerOpen(false)}
        />
      )}

      <footer className="credits">
        <span className="credits-version">v0.4</span>
        <span className="credits-app">Span Graph tool</span>
        <span className="credits-by">
          by{' '}
          <a href="https://x.com/DamienDacosta" target="_blank" rel="noreferrer">
            Damien
          </a>
        </span>
      </footer>
    </div>
  );
}
