import * as simpleIcons from 'simple-icons';

// Build slug -> icon lookup map once
const iconsBySlug = new Map();
for (const value of Object.values(simpleIcons)) {
  if (value && typeof value === 'object' && value.slug && value.path) {
    iconsBySlug.set(value.slug.toLowerCase(), value);
  }
}

// Clean 24x24 custom line icons for tools/links not present in simple-icons
const CUSTOM_LINE_ICONS = {
  sql: [
    '<ellipse cx="12" cy="5.5" rx="7.5" ry="3"/>',
    '<path d="M4.5 5.5v13c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3v-13"/>',
    '<path d="M4.5 12c0 1.66 3.36 3 7.5 3s7.5-1.34 7.5-3"/>'
  ].join(''),
  powerbi: [
    '<rect x="4" y="13" width="3.5" height="7" rx="1"/>',
    '<rect x="10.25" y="9" width="3.5" height="11" rx="1"/>',
    '<rect x="16.5" y="4" width="3.5" height="16" rx="1"/>'
  ].join(''),
  excel: [
    '<rect x="3.5" y="4" width="17" height="16" rx="2"/>',
    '<path d="M3.5 9.5h17M3.5 14.5h17M9.5 4v16"/>',
    '<path d="M13 11.5l4.5 5M17.5 11.5l-4.5 5"/>'
  ].join(''),
  vscode: [
    '<path d="M16.5 3.5l4 2v13l-4 2-9-7.5-3.5 2.5-1.5-1.2L7 12 2.5 9.7 4 8.5l3.5 2.5 9-7.5z"/>',
    '<path d="M16.5 7.5v9"/>'
  ].join(''),
  matplotlib: [
    '<path d="M4 20h16M4 20V4"/>',
    '<path d="M6.5 16l4-5 3.5 2.5 5.5-7"/>',
    '<circle cx="10.5" cy="11" r="1.2"/>',
    '<circle cx="14" cy="13.5" r="1.2"/>',
    '<circle cx="19.5" cy="6.5" r="1.2"/>'
  ].join(''),
  linkedin: [
    '<rect x="3.5" y="3.5" width="17" height="17" rx="3"/>',
    '<path d="M8 10.5v6M8 7.5v.5"/>',
    '<path d="M11.5 16.5v-6m0 2c0-1.4 1.1-2.2 2.3-2.2s2.2.8 2.2 2.4v3.8"/>'
  ].join(''),
  email: [
    '<rect x="3" y="5" width="18" height="14" rx="2.5"/>',
    '<path d="M3.8 6.5l8.2 6.2 8.2-6.2"/>'
  ].join(''),
  fallback: [
    '<rect x="4" y="4" width="16" height="16" rx="3"/>',
    '<path d="M9.5 9.5L7 12l2.5 2.5M14.5 9.5L17 12l-2.5 2.5"/>'
  ].join('')
};

/**
 * Returns an SVG <g> element positioned at (x, y) with the given size,
 * rendering either the simple-icons filled path or a clean custom line icon.
 */
export function renderIcon(slug, { x, y, size, color }) {
  const key = String(slug || '').toLowerCase().trim();
  const scale = size / 24;
  const si = iconsBySlug.get(key);

  if (si) {
    return `<g transform="translate(${x.toFixed(2)},${y.toFixed(2)}) scale(${scale.toFixed(4)})"><path d="${si.path}" fill="${color}"/></g>`;
  }

  const lineSvg = CUSTOM_LINE_ICONS[key] ?? CUSTOM_LINE_ICONS.fallback;
  return `<g transform="translate(${x.toFixed(2)},${y.toFixed(2)}) scale(${scale.toFixed(4)})" fill="none" stroke="${color}" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round">${lineSvg}</g>`;
}
