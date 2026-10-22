/**
 * Chart themes. Values from the Figma "Graph Tool" panel (-bydamien, node 58:52)
 * and the "Data Journalism" asset template.
 *
 * The four editable swatches in the Theme section (THEME_KEYS) map to
 * text · secondary · grid · bg. The other colours are derived
 * per theme and not exposed in the UI.
 */
export const THEMES = {
  light: {
    label: 'Span Light',
    text: '#282523',      // heading, tick numbers, highlighted labels
    secondary: '#544F4A', // sub-heading, legend, logo
    grid: '#D8D5D0',      // grid + axis lines
    bg: '#FDFCFA',        // frame background
    // derived (not editable)
    muted: '#86807B',     // source line
    axisLabel: '#6E6964', // X & Y axis titles
    brandText: 'rgba(92, 87, 82, 0.8)', // SPAN.APP
    palette: ['#F6C643', '#D85727', '#7ED0DD', '#4193A9', '#79AFF9', '#306FC4', '#301B70'],
  },
  dark: {
    label: 'Span Dark',
    text: '#F7F6F5',
    secondary: '#B8B2AC',
    grid: '#2E2B28',
    bg: '#141210',
    muted: '#8A847E',
    axisLabel: '#A09A94',
    brandText: 'rgba(220, 214, 208, 0.75)',
    palette: ['#F6C643', '#D85727', '#7ED0DD', '#4193A9', '#79AFF9', '#306FC4', '#8B78C9'],
  },
};

/** Editable theme swatches, in the order shown in the panel. */
export const THEME_KEYS = [
  ['text', 'Heading'],
  ['secondary', 'Secondary text'],
  ['grid', 'Grid'],
  ['bg', 'Background'],
];

/** Roobert when installed locally (as in the dithering app), then system faces. */
export const CHART_FONT = "Roobert, 'Roobert VF', -apple-system, BlinkMacSystemFont, Inter, 'Segoe UI', sans-serif";
export const CHART_MONO = "'Roobert Mono', 'Roobert Mono VF', ui-monospace, 'SF Mono', Menlo, monospace";

export const cloneTheme = (id) => {
  const { label, ...rest } = THEMES[id];
  return JSON.parse(JSON.stringify(rest));
};
