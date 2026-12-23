import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildEmbeddedFontCss } from './lib/font.mjs';
import { renderIcon } from './lib/icons.mjs';
import { buildPixelNameGrid } from './lib/pixel-font.mjs';
import { buildPortraitGrid, buildSevenShades } from './lib/portrait.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const CONFIG_PATH = path.join(ROOT, 'profile', 'config.json');
const DATA_PATH = path.join(ROOT, 'profile', 'data', 'github.json');
const FONTS_DIR = path.join(ROOT, 'profile', 'fonts');
const CARDS_DIR = path.join(ROOT, 'profile', 'cards');
const README_PATH = path.join(ROOT, 'README.md');

function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function shortHash(text) {
  return crypto.createHash('sha1').update(String(text)).digest('hex').slice(0, 7);
}

function seededRand(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0xffffffff;
  };
}

function wrapText(text, maxChars, maxLines = 2) {
  const words = String(text ?? '').trim().split(/\s+/);
  const lines = [];
  let current = '';
  for (const word of words) {
    const candidate = current ? `${current} ${word}` : word;
    if (candidate.length <= maxChars) {
      current = candidate;
    } else {
      if (current) lines.push(current);
      current = word;
      if (lines.length === maxLines - 1) break;
    }
  }
  if (current && lines.length < maxLines) {
    lines.push(current);
  }
  const consumed = lines.join(' ').split(/\s+/).length;
  if (consumed < words.length && lines.length > 0) {
    const last = lines[lines.length - 1];
    lines[lines.length - 1] =
      last.length > maxChars - 3 ? last.slice(0, maxChars - 3).trimEnd() + '...' : last + '...';
  }
  return lines;
}

function formatNumber(n) {
  return Number(n || 0).toLocaleString('en-US');
}

function formatShortDate(isoDate) {
  if (!isoDate) return '';
  const d = new Date(`${isoDate}T00:00:00Z`);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}, ${d.getUTCFullYear()}`;
}

function formatMonthDay(isoDate) {
  if (!isoDate) return '';
  const d = new Date(`${isoDate}T00:00:00Z`);
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  return `${months[d.getUTCMonth()]} ${d.getUTCDate()}`;
}

function levelFromGraphql(level, count) {
  const map = {
    NONE: 0,
    FIRST_QUARTILE: 1,
    SECOND_QUARTILE: 2,
    THIRD_QUARTILE: 3,
    FOURTH_QUARTILE: 4
  };
  if (level && level in map) return map[level];
  if (!count) return 0;
  if (count <= 2) return 1;
  if (count <= 5) return 2;
  if (count <= 9) return 3;
  return 4;
}

/**
 * Deterministic sample data used ONLY when profile/data/github.json is missing.
 */
function buildSampleData(username) {
  const rand = seededRand(20261223);
  const end = new Date(Date.UTC(2026, 11, 22));
  const start = new Date(end);
  start.setUTCDate(start.getUTCDate() - 364);
  // Align start to Sunday
  start.setUTCDate(start.getUTCDate() - start.getUTCDay());

  const weeks = [];
  let cursor = new Date(start);
  let totalContributions = 0;

  // Create a visible 18-day longest streak around week 34..36 and a 6-day current streak
  const streakStartIdx = 34 * 7 + 1;
  const streakEndIdx = streakStartIdx + 17;
  let dayIdx = 0;

  while (cursor <= end) {
    const contributionDays = [];
    for (let dow = 0; dow < 7; dow++) {
      const iso = cursor.toISOString().slice(0, 10);
      let count = 0;
      if (cursor <= end) {
        const daysFromEnd = Math.round((end - cursor) / 86400000);
        if (dayIdx >= streakStartIdx && dayIdx <= streakEndIdx) {
          count = 3 + Math.floor(rand() * 8);
        } else if (daysFromEnd >= 0 && daysFromEnd <= 5) {
          count = 2 + Math.floor(rand() * 5);
        } else {
          const r = rand();
          if (r > 0.48) count = 1 + Math.floor(rand() * 2);
          if (r > 0.78) count = 3 + Math.floor(rand() * 4);
          if (r > 0.92) count = 7 + Math.floor(rand() * 6);
        }
      }
      totalContributions += count;
      contributionDays.push({
        date: iso,
        contributionCount: count,
        contributionLevel:
          count === 0 ? 'NONE' : count <= 2 ? 'FIRST_QUARTILE' : count <= 5 ? 'SECOND_QUARTILE' : count <= 8 ? 'THIRD_QUARTILE' : 'FOURTH_QUARTILE'
      });
      cursor.setUTCDate(cursor.getUTCDate() + 1);
      dayIdx++;
    }
    weeks.push({ contributionDays });
  }

  return {
    isSample: true,
    username,
    stats: {
      commits: 342,
      prs: 18,
      issues: 14,
      stars: 27,
      repos: 7,
      followers: 12
    },
    languages: [
      { name: 'Python', size: 62000 },
      { name: 'SQL', size: 18000 },
      { name: 'JavaScript', size: 11000 },
      { name: 'HTML', size: 6000 },
      { name: 'CSS', size: 3000 }
    ],
    calendar: {
      totalContributions,
      weeks
    }
  };
}

function computeStreaks(calendar) {
  const days = [];
  for (const w of calendar.weeks ?? []) {
    for (const d of w.contributionDays ?? []) {
      days.push(d);
    }
  }
  if (days.length === 0) {
    return {
      total: 0,
      firstDate: '',
      lastDate: '',
      longest: { length: 0, start: '', end: '', dates: new Set() },
      current: { length: 0, start: '', end: '' }
    };
  }

  let bestLen = 0;
  let bestStart = -1;
  let bestEnd = -1;
  let runLen = 0;
  let runStart = 0;

  for (let i = 0; i < days.length; i++) {
    if ((days[i].contributionCount ?? 0) > 0) {
      if (runLen === 0) runStart = i;
      runLen++;
      if (runLen >= bestLen) {
        bestLen = runLen;
        bestStart = runStart;
        bestEnd = i;
      }
    } else {
      runLen = 0;
    }
  }

  const longestDates = new Set();
  if (bestLen > 0) {
    for (let i = bestStart; i <= bestEnd; i++) {
      longestDates.add(days[i].date);
    }
  }

  // Current streak: count backwards from last day (allowing today=0 if yesterday>0)
  let endIdx = days.length - 1;
  if (endIdx > 0 && (days[endIdx].contributionCount ?? 0) === 0 && (days[endIdx - 1].contributionCount ?? 0) > 0) {
    endIdx--;
  }
  let curLen = 0;
  let curStart = endIdx;
  while (endIdx - curLen >= 0 && (days[endIdx - curLen].contributionCount ?? 0) > 0) {
    curStart = endIdx - curLen;
    curLen++;
  }

  return {
    total: calendar.totalContributions ?? days.reduce((s, d) => s + (d.contributionCount ?? 0), 0),
    firstDate: days[0].date,
    lastDate: days[days.length - 1].date,
    longest: {
      length: bestLen,
      start: bestStart >= 0 ? days[bestStart].date : '',
      end: bestEnd >= 0 ? days[bestEnd].date : '',
      dates: longestDates
    },
    current: {
      length: curLen,
      start: curLen > 0 ? days[curStart].date : '',
      end: curLen > 0 ? days[endIdx].date : ''
    }
  };
}

function allocatePercentages(languages) {
  const valid = (languages ?? []).filter((l) => l && l.size > 0);
  if (valid.length === 0) {
    return [{ name: 'Python', pct: 100 }];
  }
  const top = valid.slice(0, 4);
  const restSize = valid.slice(4).reduce((acc, l) => acc + l.size, 0);
  const items = restSize > 0 ? [...top, { name: 'Other', size: restSize }] : top;
  const total = items.reduce((acc, l) => acc + l.size, 0);

  const raw = items.map((item) => {
    const exact = (item.size / total) * 100;
    return { name: item.name, floor: Math.floor(exact), frac: exact - Math.floor(exact) };
  });

  let remaining = 100 - raw.reduce((acc, r) => acc + r.floor, 0);
  const order = raw.map((r, i) => ({ i, frac: r.frac })).sort((a, b) => b.frac - a.frac);
  for (let k = 0; k < remaining; k++) {
    raw[order[k % order.length].i].floor++;
  }

  return raw
    .map((r) => ({ name: r.name, pct: r.floor }))
    .filter((r) => r.pct > 0);
}

async function wrapSvg({ width, height, c, css, body, regularChars = '', boldChars = '', title = '' }) {
  const fontCss = await buildEmbeddedFontCss(FONTS_DIR, { regularChars, boldChars });
  const reducedMotion = `@media (prefers-reduced-motion: reduce){*{animation:none !important;transition:none !important;}}`;

  return [
    `<?xml version="1.0" encoding="UTF-8"?>`,
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img" aria-label="${esc(title)}">`,
    `<title>${esc(title)}</title>`,
    `<style>`,
    fontCss,
    `text{font-family:'JetBrains Mono',monospace;}`,
    css,
    reducedMotion,
    `</style>`,
    `<rect x="1" y="1" width="${width - 2}" height="${height - 2}" rx="16" fill="${c.card}" stroke="${c.border}" stroke-width="2"/>`,
    body,
    `</svg>`
  ].join('\n');
}

function renderCardHeader(title, subtitle, c, { width, isSample = false }) {
  const sq = c.squares;
  const miniSquares = [
    `<rect x="28" y="24" width="8" height="8" rx="2" fill="${sq[1]}"/>`,
    `<rect x="39" y="24" width="8" height="8" rx="2" fill="${sq[2]}"/>`,
    `<rect x="28" y="35" width="8" height="8" rx="2" fill="${sq[3]}"/>`,
    `<rect x="39" y="35" width="8" height="8" rx="2" fill="${sq[4]}"/>`
  ].join('');

  let badge = '';
  if (isSample) {
    const bw = 114;
    const bx = width - 28 - bw;
    badge = [
      `<rect x="${bx}" y="22" width="${bw}" height="24" rx="6" fill="${sq[0]}" stroke="${c.border}" stroke-width="1"/>`,
      `<rect x="${bx + 9}" y="30" width="8" height="8" rx="2" fill="${sq[3]}"/>`,
      `<text x="${bx + 23}" y="38" font-size="11" font-weight="400" fill="${c.secondary}">Sample data</text>`
    ].join('');
  }

  const subEl = subtitle
    ? `<text x="${isSample ? width - 156 : width - 28}" y="39" text-anchor="end" font-size="12" font-weight="400" fill="${c.secondary}">${esc(subtitle)}</text>`
    : '';

  return [
    miniSquares,
    `<text x="58" y="39" font-size="15" font-weight="700" letter-spacing="1.2" fill="${c.text}">${esc(title)}</text>`,
    subEl,
    badge,
    `<line x1="28" y1="56" x2="${width - 28}" y2="56" stroke="${c.border}" stroke-width="1"/>`
  ].join('');
}

// ============================================================================
// CARD 1: HEADER (1280 x 420)
// ============================================================================
async function renderHeaderCard(config, portraitGrid, mode) {
  const W = 1280;
  const H = 420;
  const c = config.colors[mode];
  const sq = c.squares;
  const sevenShades = buildSevenShades(sq);

  // Portrait: 40x40 rounded squares on the left
  const pSize = 40;
  const pCell = 7;
  const pGap = 1.5;
  const pStep = pCell + pGap;
  const pOriginX = 44;
  const pOriginY = 40;
  const pBoxW = pSize * pStep - pGap;

  const portraitRects = [];
  for (let r = 0; r < pSize; r++) {
    for (let col = 0; col < pSize; col++) {
      const level = portraitGrid[r][col];
      let fill = sq[0];
      if (level > 0) {
        // Flip shades between light and dark mode so facial highlights & shadows always read naturally
        const shadeIdx = mode === 'light' ? level - 1 : 7 - level;
        fill = sevenShades[shadeIdx];
      }
      const x = (pOriginX + col * pStep).toFixed(1);
      const y = (pOriginY + r * pStep).toFixed(1);
      // Group delays into 20 diagonal bands to keep CSS compact while rippling smoothly
      const band = Math.floor(((r + col) / (2 * (pSize - 1))) * 19);
      const delay = (band * 0.065).toFixed(2);
      portraitRects.push(
        `<rect class="p-sq" x="${x}" y="${y}" width="${pCell}" height="${pCell}" rx="1.8" fill="${fill}" style="animation-delay:${delay}s"/>`
      );
    }
  }

  // Pixel Name grid on the right
  const { grid: nameGrid, rows, cols } = buildPixelNameGrid(config.shortName, { padX: 2, padY: 2 });
  const availW = 790;
  const nGap = 4;
  const nCell = Math.min(20, Math.floor((availW - (cols - 1) * nGap) / cols));
  const nStep = nCell + nGap;
  const nGridW = cols * nStep - nGap;
  const nGridH = rows * nStep - nGap;
  const nOriginX = 436 + Math.floor((availW - nGridW) / 2);
  const nOriginY = 46 + Math.floor((236 - nGridH) / 2);

  const rand = seededRand(9001);
  const nameRects = [];
  for (let r = 0; r < rows; r++) {
    for (let col = 0; col < cols; col++) {
      const isLetter = nameGrid[r][col];
      const x = nOriginX + col * nStep;
      const y = nOriginY + r * nStep;
      const randLevel = rand() < 0.32 ? 0 : rand() < 0.62 ? 1 : rand() < 0.85 ? 2 : 3;
      const randFill = sq[randLevel];
      const colDelay = (col * 0.045).toFixed(2);

      if (isLetter) {
        // Resting state = bright letter square; animation starts as random graph, lights up L->R, then sweeps light
        nameRects.push(
          `<rect class="n-rand" x="${x}" y="${y}" width="${nCell}" height="${nCell}" rx="4" fill="${randFill}" style="animation-delay:${colDelay}s"/>`,
          `<rect class="n-lit" x="${x}" y="${y}" width="${nCell}" height="${nCell}" rx="4" fill="${sq[3]}" style="animation-delay:${colDelay}s"/>`,
          `<rect class="n-sweep" x="${x}" y="${y}" width="${nCell}" height="${nCell}" rx="4" fill="${mode === 'dark' ? '#FFFFFF' : sq[4]}" style="animation-delay:${colDelay}s"/>`
        );
      } else {
        // Resting state = empty square; animation starts as random contribution graph then settles to empty
        nameRects.push(
          `<rect x="${x}" y="${y}" width="${nCell}" height="${nCell}" rx="4" fill="${sq[0]}"/>`,
          randLevel > 0
            ? `<rect class="n-bg-rand" x="${x}" y="${y}" width="${nCell}" height="${nCell}" rx="4" fill="${randFill}" style="animation-delay:${colDelay}s"/>`
            : ''
        );
      }
    }
  }

  const handleText = `@${config.username}`;
  const roleText = config.role;
  const locText = config.location;

  const css = `
    .p-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: pPop 13s ease-out infinite backwards;
    }
    @keyframes pPop {
      0% { opacity: 0; transform: scale(0.3); }
      4% { opacity: 1; transform: scale(1); }
      84% { opacity: 1; transform: scale(1); }
      90% { opacity: 0; transform: scale(0.3); }
      100% { opacity: 0; transform: scale(0.3); }
    }
    .n-bg-rand {
      opacity: 0;
      animation: bgFade 13s ease-in-out infinite backwards;
    }
    @keyframes bgFade {
      0% { opacity: 0.9; }
      14% { opacity: 0.9; }
      22% { opacity: 0; }
      86% { opacity: 0; }
      94% { opacity: 0.9; }
      100% { opacity: 0.9; }
    }
    .n-rand {
      opacity: 0;
      animation: bgFade 13s ease-in-out infinite backwards;
    }
    .n-lit {
      transform-box: fill-box;
      transform-origin: center;
      animation: letterLit 13s ease-out infinite backwards;
    }
    @keyframes letterLit {
      0%, 13% { opacity: 0; transform: scale(0.55); }
      20% { opacity: 1; transform: scale(1.06); }
      24%, 85% { opacity: 1; transform: scale(1); }
      92%, 100% { opacity: 0; transform: scale(0.55); }
    }
    .n-sweep {
      opacity: 0;
      animation: lightSweep 13s ease-in-out infinite backwards;
    }
    @keyframes lightSweep {
      0%, 30% { opacity: 0; }
      35% { opacity: 0.65; }
      42%, 100% { opacity: 0; }
    }
    .meta-fade {
      animation: metaIn 13s ease-out infinite backwards;
    }
    @keyframes metaIn {
      0%, 10% { opacity: 0; transform: translateY(6px); }
      18%, 86% { opacity: 1; transform: translateY(0); }
      93%, 100% { opacity: 0; transform: translateY(6px); }
    }
  `;

  const body = [
    // Portrait frame
    `<rect x="${pOriginX - 10}" y="${pOriginY - 10}" width="${(pBoxW + 20).toFixed(1)}" height="${(pBoxW + 20).toFixed(1)}" rx="12" fill="none" stroke="${c.border}" stroke-width="1.5"/>`,
    portraitRects.join(''),
    // Pixel name panel
    `<rect x="424" y="30" width="816" height="266" rx="12" fill="none" stroke="${c.border}" stroke-width="1.5"/>`,
    nameRects.join(''),
    // Role & location underneath
    `<g class="meta-fade">`,
    `<text x="436" y="338" font-size="21" font-weight="700" fill="${c.text}">${esc(roleText)}</text>`,
    `<rect x="436" y="362" width="10" height="10" rx="2.5" fill="${sq[3]}"/>`,
    `<text x="456" y="372" font-size="15" font-weight="400" fill="${c.secondary}">${esc(locText)}</text>`,
    `<rect x="1116" y="350" width="124" height="30" rx="8" fill="${sq[0]}" stroke="${c.border}" stroke-width="1"/>`,
    `<text x="1178" y="370" text-anchor="middle" font-size="14" font-weight="700" fill="${sq[mode === 'dark' ? 4 : 3]}">${esc(handleText)}</text>`,
    `</g>`
  ].join('\n');

  return wrapSvg({
    width: W,
    height: H,
    c,
    css,
    body,
    regularChars: locText,
    boldChars: roleText + handleText,
    title: `${config.shortName} - ${config.role}`
  });
}

// ============================================================================
// CARD 2: ABOUT (1280 x 292) — git log --graph
// ============================================================================
async function renderAboutCard(config, mode) {
  const W = 1280;
  const H = 292;
  const c = config.colors[mode];
  const sq = c.squares;
  const commits = (config.about ?? []).slice(0, 4);

  const header = renderCardHeader('ABOUT', 'git log --graph --oneline', c, { width: W });
  const startY = 98;
  const rowGap = 48;
  const branchX = 64;
  const lineEndY = startY + (commits.length - 1) * rowGap;
  const lineLen = Math.max(10, lineEndY - startY);

  let regularChars = 'git log --graph --oneline';
  let boldChars = 'ABOUT(HEAD -> main)';

  const rowsSvg = commits.map((item, idx) => {
    const y = startY + idx * rowGap;
    const hash = shortHash(`${item.message}|${item.date}`);
    const isHead = idx === 0;
    const nodeColor = isHead ? sq[4] : sq[Math.max(1, 3 - idx)];
    const delay = (0.25 + idx * 0.35).toFixed(2);
    const headTag = isHead ? '(HEAD -> main)' : '';
    const msgX = isHead ? 334 : 184;

    regularChars += hash + item.message + item.date;

    return [
      `<g class="commit-row" style="animation-delay:${delay}s">`,
      `<rect x="${branchX - 7}" y="${y - 7}" width="14" height="14" rx="3.5" fill="${nodeColor}" stroke="${c.card}" stroke-width="2"/>`,
      `<text x="96" y="${y + 5}" font-size="14" font-weight="400" fill="${sq[mode === 'dark' ? 4 : 3]}">${esc(hash)}</text>`,
      isHead
        ? `<text x="184" y="${y + 5}" font-size="14" font-weight="700" fill="${sq[mode === 'dark' ? 4 : 4]}">${esc(headTag)}</text>`
        : '',
      `<text x="${msgX}" y="${y + 5}" font-size="15" font-weight="400" fill="${c.text}">${esc(item.message)}</text>`,
      `<text x="${W - 36}" y="${y + 5}" text-anchor="end" font-size="13" font-weight="400" fill="${c.secondary}">${esc(item.date)}</text>`,
      `</g>`
    ].join('');
  });

  const css = `
    .branch-line {
      stroke-dasharray: ${lineLen};
      stroke-dashoffset: 0;
      animation: drawBranch 12s ease-out infinite backwards;
    }
    @keyframes drawBranch {
      0% { stroke-dashoffset: ${lineLen}; }
      18% { stroke-dashoffset: 0; }
      85% { stroke-dashoffset: 0; }
      92% { stroke-dashoffset: ${lineLen}; }
      100% { stroke-dashoffset: ${lineLen}; }
    }
    .commit-row {
      animation: rowIn 12s ease-out infinite backwards;
    }
    @keyframes rowIn {
      0% { opacity: 0; transform: translateX(-10px); }
      6% { opacity: 1; transform: translateX(0); }
      84% { opacity: 1; transform: translateX(0); }
      91% { opacity: 0; transform: translateX(-10px); }
      100% { opacity: 0; transform: translateX(-10px); }
    }
  `;

  const body = [
    header,
    `<line class="branch-line" x1="${branchX}" y1="${startY}" x2="${branchX}" y2="${lineEndY}" stroke="${sq[2]}" stroke-width="3" stroke-linecap="round"/>`,
    rowsSvg.join('\n')
  ].join('\n');

  return wrapSvg({
    width: W,
    height: H,
    c,
    css,
    body,
    regularChars,
    boldChars,
    title: `About ${config.shortName} - git log`
  });
}

// ============================================================================
// CARD 3: STACK (1280 x 346) — 8 square tiles per row, flipping in one by one
// ============================================================================
async function renderStackCard(config, mode) {
  const W = 1280;
  const tools = (config.stack ?? []).slice(0, 16);
  const cols = 8;
  const rows = Math.ceil(tools.length / cols);
  const tileW = 136;
  const tileH = 116;
  const gap = 14;
  const totalW = cols * tileW + (cols - 1) * gap;
  const startX = Math.floor((W - totalW) / 2);
  const startY = 76;
  const H = startY + rows * tileH + (rows - 1) * gap + 28;

  const c = config.colors[mode];
  const sq = c.squares;
  const subtitle = `${tools.length} tools`;
  const header = renderCardHeader('STACK', subtitle, c, { width: W });

  let regularChars = subtitle;
  let boldChars = 'STACK';

  const tilesSvg = tools.map((tool, idx) => {
    const r = Math.floor(idx / cols);
    const col = idx % cols;
    const x = startX + col * (tileW + gap);
    const y = startY + r * (tileH + gap);
    const delay = (idx * 0.09).toFixed(2);
    const iconColor = sq[mode === 'dark' ? 4 : 3];

    regularChars += tool.name;

    return [
      `<g class="tile" style="animation-delay:${delay}s">`,
      `<rect x="${x}" y="${y}" width="${tileW}" height="${tileH}" rx="12" fill="${sq[0]}" stroke="${c.border}" stroke-width="1.2"/>`,
      `<rect x="${x + tileW - 18}" y="${y + 10}" width="8" height="8" rx="2" fill="${sq[1 + (idx % 3)]}"/>`,
      renderIcon(tool.icon, {
        x: x + (tileW - 34) / 2,
        y: y + 24,
        size: 34,
        color: iconColor
      }),
      `<text x="${x + tileW / 2}" y="${y + 92}" text-anchor="middle" font-size="13" font-weight="400" fill="${c.text}">${esc(tool.name)}</text>`,
      `</g>`
    ].join('');
  });

  const css = `
    .tile {
      transform-box: fill-box;
      transform-origin: center;
      animation: tileFlip 12s ease-out infinite backwards;
    }
    @keyframes tileFlip {
      0% { opacity: 0; transform: scaleX(0); }
      5% { opacity: 1; transform: scaleX(1); }
      84% { opacity: 1; transform: scaleX(1); }
      91% { opacity: 0; transform: scaleX(0); }
      100% { opacity: 0; transform: scaleX(0); }
    }
  `;

  return wrapSvg({
    width: W,
    height: H,
    c,
    css,
    body: [header, tilesSvg.join('\n')].join('\n'),
    regularChars,
    boldChars,
    title: `${config.shortName} Tech Stack`
  });
}

// ============================================================================
// CARD 4: STATS (630 x 340, half width) — stacked block towers, log scale
// ============================================================================
async function renderStatsCard(config, data, mode) {
  const W = 630;
  const H = 340;
  const c = config.colors[mode];
  const sq = c.squares;
  const isSample = Boolean(data.isSample);

  const header = renderCardHeader('STATS', isSample ? '' : 'log scale', c, { width: W, isSample });

  const metrics = [
    { label: 'Commits', value: data.stats.commits ?? 0 },
    { label: 'PRs', value: data.stats.prs ?? 0 },
    { label: 'Issues', value: data.stats.issues ?? 0 },
    { label: 'Stars', value: data.stats.stars ?? 0 },
    { label: 'Repos', value: data.stats.repos ?? 0 }
  ];

  const maxBlocks = 10;
  const maxRef = Math.max(100, ...metrics.map((m) => m.value));
  const blockW = 54;
  const blockH = 14;
  const blockGap = 4;
  const baseY = 282;
  const colSpacing = 112;
  const startX = 64;

  let regularChars = isSample ? 'Sample data' : 'log scale';
  let boldChars = 'STATS';

  const towersSvg = [];
  for (let i = 0; i < metrics.length; i++) {
    const m = metrics[i];
    const cx = startX + i * colSpacing + blockW / 2;
    const x = startX + i * colSpacing;
    const blocks =
      m.value <= 0
        ? 1
        : Math.max(1, Math.min(maxBlocks, Math.round((Math.log10(m.value + 1) / Math.log10(maxRef + 1)) * maxBlocks)));

    const valStr = formatNumber(m.value);
    regularChars += m.label;
    boldChars += valStr;

    // Ghost empty slots behind the tower for clean square-grid framing
    for (let b = 0; b < maxBlocks; b++) {
      const by = baseY - (b + 1) * (blockH + blockGap);
      towersSvg.push(
        `<rect x="${x}" y="${by}" width="${blockW}" height="${blockH}" rx="3.5" fill="${sq[0]}" opacity="0.55"/>`
      );
    }

    // Active stacked blocks dropping in
    for (let b = 0; b < blocks; b++) {
      const by = baseY - (b + 1) * (blockH + blockGap);
      const shadeIdx = Math.min(4, 1 + Math.floor((b / Math.max(1, maxBlocks - 1)) * 3.5));
      const fill = m.value === 0 ? sq[1] : sq[shadeIdx];
      const delay = (i * 0.22 + b * 0.065).toFixed(2);
      towersSvg.push(
        `<rect class="blk" x="${x}" y="${by}" width="${blockW}" height="${blockH}" rx="3.5" fill="${fill}" style="animation-delay:${delay}s"/>`
      );
    }

    const numY = baseY - blocks * (blockH + blockGap) - 10;
    const numDelay = (i * 0.22 + blocks * 0.065 + 0.08).toFixed(2);
    towersSvg.push(
      `<text class="num" x="${cx}" y="${numY}" text-anchor="middle" font-size="15" font-weight="700" fill="${c.text}" style="animation-delay:${numDelay}s">${esc(valStr)}</text>`,
      `<text x="${cx}" y="${baseY + 26}" text-anchor="middle" font-size="13" font-weight="400" fill="${c.secondary}">${esc(m.label)}</text>`
    );
  }

  const css = `
    .blk {
      animation: dropIn 12s cubic-bezier(0.22, 1, 0.36, 1) infinite backwards;
    }
    @keyframes dropIn {
      0% { opacity: 0; transform: translateY(-28px); }
      5% { opacity: 1; transform: translateY(0); }
      84% { opacity: 1; transform: translateY(0); }
      91% { opacity: 0; transform: translateY(10px); }
      100% { opacity: 0; transform: translateY(-28px); }
    }
    .num {
      animation: numFade 12s ease-out infinite backwards;
    }
    @keyframes numFade {
      0% { opacity: 0; transform: translateY(-6px); }
      5% { opacity: 1; transform: translateY(0); }
      84% { opacity: 1; transform: translateY(0); }
      91% { opacity: 0; }
      100% { opacity: 0; }
    }
  `;

  return wrapSvg({
    width: W,
    height: H,
    c,
    css,
    body: [
      header,
      `<line x1="36" y1="${baseY + 4}" x2="${W - 36}" y2="${baseY + 4}" stroke="${c.border}" stroke-width="1"/>`,
      towersSvg.join('\n')
    ].join('\n'),
    regularChars,
    boldChars,
    title: `${config.shortName} GitHub Stats`
  });
}

// ============================================================================
// CARD 5: LANGUAGES (630 x 340, half width) — 10x10 grid (1% per square) + legend
// ============================================================================
async function renderLanguagesCard(config, data, mode) {
  const W = 630;
  const H = 340;
  const c = config.colors[mode];
  const sq = c.squares;
  const isSample = Boolean(data.isSample);

  const header = renderCardHeader('LANGUAGES', isSample ? '' : '1 sq = 1%', c, { width: W, isSample });
  const langs = allocatePercentages(data.languages);
  // Assign distinct shades from the square ramp (strongest first)
  const palette = [sq[4], sq[3], sq[2], sq[1], sq[0]];

  const cells = [];
  for (let i = 0; i < langs.length; i++) {
    for (let k = 0; k < langs[i].pct; k++) {
      cells.push(palette[i % palette.length]);
    }
  }
  while (cells.length < 100) cells.push(sq[0]);

  const gOriginX = 38;
  const gOriginY = 82;
  const gCell = 18;
  const gGap = 4;
  const gStep = gCell + gGap;

  const gridRects = [];
  for (let i = 0; i < 100; i++) {
    const r = Math.floor(i / 10);
    const col = i % 10;
    const x = gOriginX + col * gStep;
    const y = gOriginY + r * gStep;
    const delay = (i * 0.018).toFixed(2);
    gridRects.push(
      `<rect x="${x}" y="${y}" width="${gCell}" height="${gCell}" rx="4" fill="${sq[0]}" opacity="0.45"/>`,
      `<rect class="l-sq" x="${x}" y="${y}" width="${gCell}" height="${gCell}" rx="4" fill="${cells[i]}" style="animation-delay:${delay}s"/>`
    );
  }

  let regularChars = isSample ? 'Sample data' : '1 sq = 1%';
  let boldChars = 'LANGUAGES';

  const legendX = 296;
  const legendStartY = 104;
  const legendGap = 40;
  const legendSvg = langs.map((lang, idx) => {
    const y = legendStartY + idx * legendGap;
    const pctStr = `${lang.pct}%`;
    const fill = palette[idx % palette.length];
    const delay = (0.3 + idx * 0.25).toFixed(2);

    regularChars += lang.name;
    boldChars += pctStr;

    return [
      `<g class="leg-row" style="animation-delay:${delay}s">`,
      `<rect x="${legendX}" y="${y - 12}" width="16" height="16" rx="4" fill="${fill}" stroke="${c.border}" stroke-width="1"/>`,
      `<text x="${legendX + 28}" y="${y + 1}" font-size="15" font-weight="400" fill="${c.text}">${esc(lang.name)}</text>`,
      `<text x="${W - 38}" y="${y + 1}" text-anchor="end" font-size="15" font-weight="700" fill="${c.text}">${esc(pctStr)}</text>`,
      `</g>`
    ].join('');
  });

  const css = `
    .l-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: sqFill 12s ease-out infinite backwards;
    }
    @keyframes sqFill {
      0% { opacity: 0; transform: scale(0.35); }
      4% { opacity: 1; transform: scale(1); }
      84% { opacity: 1; transform: scale(1); }
      90% { opacity: 0; transform: scale(0.35); }
      100% { opacity: 0; transform: scale(0.35); }
    }
    .leg-row {
      animation: legIn 12s ease-out infinite backwards;
    }
    @keyframes legIn {
      0% { opacity: 0; transform: translateX(8px); }
      6% { opacity: 1; transform: translateX(0); }
      84% { opacity: 1; transform: translateX(0); }
      91% { opacity: 0; }
      100% { opacity: 0; }
    }
  `;

  return wrapSvg({
    width: W,
    height: H,
    c,
    css,
    body: [header, gridRects.join(''), legendSvg.join('\n')].join('\n'),
    regularChars,
    boldChars,
    title: `${config.shortName} Top Languages`
  });
}

// ============================================================================
// CARD 6: STREAK (1280 x 264) — full year graph + longest streak lighting up
// ============================================================================
async function renderStreakCard(config, data, mode) {
  const W = 1280;
  const H = 264;
  const c = config.colors[mode];
  const sq = c.squares;
  const isSample = Boolean(data.isSample);

  const weeks = (data.calendar?.weeks ?? []).slice(-53);
  const streaks = computeStreaks(data.calendar ?? { weeks: [] });
  const header = renderCardHeader('STREAK', isSample ? '' : `${weeks.length} weeks`, c, { width: W, isSample });

  const gOriginX = 34;
  const gOriginY = 90;
  const cell = 13;
  const gap = 3;
  const step = cell + gap;

  // Ordered list of longest streak dates so we light them up one day at a time
  const orderedStreakDates = [];
  for (const w of weeks) {
    for (const d of w.contributionDays ?? []) {
      if (streaks.longest.dates.has(d.date)) orderedStreakDates.push(d.date);
    }
  }
  const streakIndexByDate = new Map(orderedStreakDates.map((d, i) => [d, i]));

  const graphRects = [];
  for (let wi = 0; wi < weeks.length; wi++) {
    const days = weeks[wi].contributionDays ?? [];
    for (let di = 0; di < days.length; di++) {
      const day = days[di];
      const x = gOriginX + wi * step;
      const y = gOriginY + di * step;
      const lv = levelFromGraphql(day.contributionLevel, day.contributionCount);
      const fill = sq[lv];
      const baseDelay = (wi * 0.022).toFixed(2);

      graphRects.push(
        `<rect class="cal-sq" x="${x}" y="${y}" width="${cell}" height="${cell}" rx="3" fill="${fill}" style="animation-delay:${baseDelay}s"/>`
      );

      if (streakIndexByDate.has(day.date)) {
        const sIdx = streakIndexByDate.get(day.date);
        const sDelay = (1.55 + sIdx * 0.075).toFixed(2);
        const hiColor = mode === 'dark' ? '#FFFFFF' : sq[4];
        graphRects.push(
          `<rect class="st-hi" x="${x - 1}" y="${y - 1}" width="${cell + 2}" height="${cell + 2}" rx="3.5" fill="${sq[4]}" stroke="${hiColor}" stroke-width="1.5" style="animation-delay:${sDelay}s"/>`
        );
      }
    }
  }

  // Right stats column
  const rx = 918;
  const totalStr = formatNumber(streaks.total);
  const totalRange =
    streaks.firstDate && streaks.lastDate
      ? `${formatShortDate(streaks.firstDate)} - ${formatShortDate(streaks.lastDate)}`
      : 'Past year';
  const curStr = `${streaks.current.length} ${streaks.current.length === 1 ? 'day' : 'days'}`;
  const curRange =
    streaks.current.length > 0
      ? `${formatMonthDay(streaks.current.start)} - ${formatMonthDay(streaks.current.end)}`
      : 'No active streak';
  const longStr = `${streaks.longest.length} ${streaks.longest.length === 1 ? 'day' : 'days'}`;
  const longRange =
    streaks.longest.length > 0
      ? `${formatMonthDay(streaks.longest.start)} - ${formatMonthDay(streaks.longest.end)}`
      : 'No streak yet';

  let regularChars =
    (isSample ? 'Sample data' : `${weeks.length} weeks`) +
    'Total contributionsCurrent streakLongest streakLessMore' +
    totalRange +
    curRange +
    longRange;
  let boldChars = 'STREAK' + totalStr + curStr + longStr;

  const statsPanel = [
    `<line x1="${rx - 22}" y1="74" x2="${rx - 22}" y2="${H - 26}" stroke="${c.border}" stroke-width="1"/>`,
    // Total
    `<rect x="${rx}" y="82" width="10" height="10" rx="2.5" fill="${sq[2]}"/>`,
    `<text x="${rx + 18}" y="92" font-size="12" font-weight="400" fill="${c.secondary}">Total contributions</text>`,
    `<text x="${rx + 18}" y="114" font-size="19" font-weight="700" fill="${c.text}">${esc(totalStr)}</text>`,
    `<text x="${rx + 18}" y="130" font-size="11" font-weight="400" fill="${c.secondary}">${esc(totalRange)}</text>`,
    // Current streak
    `<rect x="${rx}" y="146" width="10" height="10" rx="2.5" fill="${sq[3]}"/>`,
    `<text x="${rx + 18}" y="156" font-size="12" font-weight="400" fill="${c.secondary}">Current streak</text>`,
    `<text x="${rx + 18}" y="177" font-size="18" font-weight="700" fill="${c.text}">${esc(curStr)}</text>`,
    `<text x="${rx + 130}" y="176" font-size="11" font-weight="400" fill="${c.secondary}">${esc(curRange)}</text>`,
    // Longest streak
    `<rect x="${rx}" y="198" width="10" height="10" rx="2.5" fill="${sq[4]}"/>`,
    `<text x="${rx + 18}" y="208" font-size="12" font-weight="400" fill="${c.secondary}">Longest streak</text>`,
    `<text x="${rx + 18}" y="230" font-size="19" font-weight="700" fill="${sq[mode === 'dark' ? 4 : 3]}">${esc(longStr)}</text>`,
    `<text x="${rx + 130}" y="229" font-size="11" font-weight="400" fill="${c.secondary}">${esc(longRange)}</text>`,
    // Legend under graph
    `<text x="${gOriginX}" y="228" font-size="11" font-weight="400" fill="${c.secondary}">Less</text>`,
    ...[0, 1, 2, 3, 4].map(
      (lv) => `<rect x="${gOriginX + 38 + lv * 16}" y="218" width="12" height="12" rx="2.5" fill="${sq[lv]}"/>`
    ),
    `<text x="${gOriginX + 124}" y="228" font-size="11" font-weight="400" fill="${c.secondary}">More</text>`
  ].join('\n');

  const css = `
    .cal-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: calPop 14s ease-out infinite backwards;
    }
    @keyframes calPop {
      0% { opacity: 0; transform: scale(0.35); }
      3.5% { opacity: 1; transform: scale(1); }
      86% { opacity: 1; transform: scale(1); }
      92% { opacity: 0; transform: scale(0.35); }
      100% { opacity: 0; transform: scale(0.35); }
    }
    .st-hi {
      transform-box: fill-box;
      transform-origin: center;
      animation: streakLit 14s ease-out infinite backwards;
    }
    @keyframes streakLit {
      0% { opacity: 0; transform: scale(0.5); }
      3.5% { opacity: 1; transform: scale(1.12); }
      6% { opacity: 1; transform: scale(1); }
      85% { opacity: 1; transform: scale(1); }
      91% { opacity: 0; transform: scale(0.5); }
      100% { opacity: 0; transform: scale(0.5); }
    }
  `;

  return wrapSvg({
    width: W,
    height: H,
    c,
    css,
    body: [header, graphRects.join(''), statsPanel].join('\n'),
    regularChars,
    boldChars,
    title: `${config.shortName} Contribution Streak`
  });
}

// ============================================================================
// CARD 7A: PROJECTS HEADING (1280 x 68)
// ============================================================================
async function renderProjectsHeadingCard(config, mode) {
  const W = 1280;
  const H = 68;
  const c = config.colors[mode];
  const sq = c.squares;
  const countText = `${(config.projects ?? []).length} featured repos`;

  const squares = Array.from({ length: 10 }, (_, i) => {
    const fill = sq[i % 5];
    const delay = (i * 0.08).toFixed(2);
    return `<rect class="h-sq" x="${W - 28 - (10 - i) * 16}" y="27" width="12" height="12" rx="3" fill="${fill}" style="animation-delay:${delay}s"/>`;
  }).join('');

  const css = `
    .h-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: hPop 11s ease-out infinite backwards;
    }
    @keyframes hPop {
      0% { opacity: 0; transform: scale(0.4); }
      5% { opacity: 1; transform: scale(1); }
      85% { opacity: 1; transform: scale(1); }
      92% { opacity: 0; transform: scale(0.4); }
      100% { opacity: 0; transform: scale(0.4); }
    }
  `;

  const body = [
    `<rect x="28" y="21" width="10" height="10" rx="2.5" fill="${sq[1]}"/>`,
    `<rect x="41" y="21" width="10" height="10" rx="2.5" fill="${sq[2]}"/>`,
    `<rect x="28" y="34" width="10" height="10" rx="2.5" fill="${sq[3]}"/>`,
    `<rect x="41" y="34" width="10" height="10" rx="2.5" fill="${sq[4]}"/>`,
    `<text x="64" y="39" font-size="16" font-weight="700" letter-spacing="1.2" fill="${c.text}">PROJECTS</text>`,
    `<text x="172" y="39" font-size="13" font-weight="400" fill="${c.secondary}">// ${esc(countText)}</text>`,
    squares
  ].join('\n');

  return wrapSvg({
    width: W,
    height: H,
    c,
    css,
    body,
    regularChars: `// ${countText}`,
    boldChars: 'PROJECTS',
    title: 'Featured Projects'
  });
}

// ============================================================================
// CARD 7B: PROJECT CARD (630 x 210, half width)
// ============================================================================
async function renderProjectCard(project, index, config, mode) {
  const W = 630;
  const H = 210;
  const c = config.colors[mode];
  const sq = c.squares;

  const lines = wrapText(project.description, 58, 2);
  const tags = (project.tags ?? []).slice(0, 3);
  const lang = project.language || 'Code';

  let regularChars = lines.join('') + lang + tags.join('') + '->';
  let boldChars = project.name;

  // Decorative 4-square strip in top right
  const strip = [0, 1, 2, 3]
    .map((k) => {
      const delay = (index * 0.15 + k * 0.08).toFixed(2);
      return `<rect class="p-dot" x="${W - 92 + k * 16}" y="28" width="11" height="11" rx="2.5" fill="${sq[1 + k]}" style="animation-delay:${delay}s"/>`;
    })
    .join('');

  // Tag pills right-aligned along bottom
  let tagCursorX = W - 28;
  const tagEls = [];
  for (let i = tags.length - 1; i >= 0; i--) {
    const t = tags[i];
    const pw = Math.max(54, t.length * 8 + 20);
    tagCursorX -= pw;
    const delay = (0.35 + i * 0.12).toFixed(2);
    tagEls.unshift(
      `<g class="tag-pop" style="animation-delay:${delay}s">`,
      `<rect x="${tagCursorX}" y="156" width="${pw}" height="26" rx="6" fill="${sq[0]}" stroke="${c.border}" stroke-width="1"/>`,
      `<text x="${tagCursorX + pw / 2}" y="173" text-anchor="middle" font-size="11.5" font-weight="400" fill="${c.secondary}">${esc(t)}</text>`,
      `</g>`
    );
    tagCursorX -= 8;
  }

  const css = `
    .p-dot, .tag-pop {
      transform-box: fill-box;
      transform-origin: center;
      animation: cardPop 11s ease-out infinite backwards;
    }
    @keyframes cardPop {
      0% { opacity: 0; transform: scale(0.45); }
      6% { opacity: 1; transform: scale(1); }
      84% { opacity: 1; transform: scale(1); }
      91% { opacity: 0; transform: scale(0.45); }
      100% { opacity: 0; transform: scale(0.45); }
    }
    .p-body {
      animation: bodyFade 11s ease-out infinite backwards;
    }
    @keyframes bodyFade {
      0% { opacity: 0; transform: translateY(6px); }
      7% { opacity: 1; transform: translateY(0); }
      84% { opacity: 1; transform: translateY(0); }
      91% { opacity: 0; }
      100% { opacity: 0; }
    }
  `;

  const body = [
    `<rect x="28" y="26" width="14" height="14" rx="3.5" fill="${sq[3]}"/>`,
    `<text x="52" y="39" font-size="18" font-weight="700" fill="${c.text}">${esc(project.name)}</text>`,
    strip,
    `<line x1="28" y1="56" x2="${W - 28}" y2="56" stroke="${c.border}" stroke-width="1"/>`,
    `<g class="p-body" style="animation-delay:${(0.12 + index * 0.08).toFixed(2)}s">`,
    ...lines.map(
      (line, li) =>
        `<text x="28" y="${88 + li * 25}" font-size="14" font-weight="400" fill="${c.secondary}">${esc(line)}</text>`
    ),
    `</g>`,
    `<rect x="28" y="163" width="12" height="12" rx="3" fill="${sq[4]}"/>`,
    `<text x="48" y="173" font-size="13" font-weight="400" fill="${c.text}">${esc(lang)}</text>`,
    tagEls.join('')
  ].join('\n');

  return wrapSvg({
    width: W,
    height: H,
    c,
    css,
    body,
    regularChars,
    boldChars,
    title: `${project.name} - ${project.description}`
  });
}

// ============================================================================
// CARD 8: LINK BUTTON (300 x 84, 4 separate cards)
// ============================================================================
async function renderLinkCard(link, index, config, mode) {
  const W = 300;
  const H = 84;
  const c = config.colors[mode];
  const sq = c.squares;

  const iconColor = sq[mode === 'dark' ? 4 : 3];
  const accentSquares = [0, 1, 2]
    .map((k) => {
      const delay = (index * 0.12 + k * 0.1).toFixed(2);
      return `<rect class="lk-sq" x="${W - 26}" y="${20 + k * 16}" width="10" height="10" rx="2.5" fill="${sq[2 + k]}" style="animation-delay:${delay}s"/>`;
    })
    .join('');

  const css = `
    .lk-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: lkPop 10s ease-out infinite backwards;
    }
    @keyframes lkPop {
      0% { opacity: 0; transform: scale(0.35); }
      7% { opacity: 1; transform: scale(1); }
      84% { opacity: 1; transform: scale(1); }
      92% { opacity: 0; transform: scale(0.35); }
      100% { opacity: 0; transform: scale(0.35); }
    }
  `;

  const body = [
    `<rect x="18" y="18" width="48" height="48" rx="11" fill="${sq[0]}" stroke="${c.border}" stroke-width="1.2"/>`,
    renderIcon(link.icon, { x: 29, y: 29, size: 26, color: iconColor }),
    `<text x="80" y="38" font-size="16" font-weight="700" fill="${c.text}">${esc(link.label)}</text>`,
    `<text x="80" y="59" font-size="13" font-weight="400" fill="${c.secondary}">${esc(link.handle)}</text>`,
    accentSquares
  ].join('\n');

  return wrapSvg({
    width: W,
    height: H,
    c,
    css,
    body,
    regularChars: link.handle,
    boldChars: link.label,
    title: `${link.label} (${link.handle})`
  });
}

// ============================================================================
// CARD 9: FOOTER (1280 x 104) — git push origin main -> progress -> Everything up-to-date
// ============================================================================
async function renderFooterCard(config, mode) {
  const W = 1280;
  const H = 104;
  const c = config.colors[mode];
  const sq = c.squares;

  const cmdText = '$ git push origin main';
  const doneText = 'Everything up-to-date';
  const count = 28;
  const barX = 330;
  const barY = 45;
  const cell = 14;
  const gap = 5;

  const squares = Array.from({ length: count }, (_, i) => {
    const x = barX + i * (cell + gap);
    const delay = (0.35 + i * 0.06).toFixed(2);
    const shade = sq[1 + Math.floor((i / (count - 1)) * 3.99)];
    return [
      `<rect x="${x}" y="${barY}" width="${cell}" height="${cell}" rx="3.5" fill="${sq[0]}"/>`,
      `<rect class="f-sq" x="${x}" y="${barY}" width="${cell}" height="${cell}" rx="3.5" fill="${shade}" style="animation-delay:${delay}s"/>`
    ].join('');
  }).join('');

  const css = `
    .f-sq {
      transform-box: fill-box;
      transform-origin: center;
      animation: barFill 12s ease-out infinite backwards;
    }
    @keyframes barFill {
      0% { opacity: 0; transform: scale(0.35); }
      4% { opacity: 1; transform: scale(1); }
      84% { opacity: 1; transform: scale(1); }
      91% { opacity: 0; transform: scale(0.35); }
      100% { opacity: 0; transform: scale(0.35); }
    }
    .done-msg {
      animation: doneShow 12s ease-out infinite backwards;
    }
    @keyframes doneShow {
      0%, 18% { opacity: 0; transform: translateX(-6px); }
      24%, 84% { opacity: 1; transform: translateX(0); }
      91%, 100% { opacity: 0; }
    }
  `;

  const body = [
    `<rect x="28" y="45" width="14" height="14" rx="3.5" fill="${sq[3]}"/>`,
    `<text x="54" y="57" font-size="16" font-weight="700" fill="${c.text}">${esc(cmdText)}</text>`,
    squares,
    `<g class="done-msg">`,
    `<rect x="920" y="34" width="324" height="36" rx="9" fill="${sq[0]}" stroke="${c.border}" stroke-width="1"/>`,
    `<rect x="936" y="46" width="12" height="12" rx="3" fill="${sq[4]}"/>`,
    `<text x="958" y="57" font-size="15" font-weight="700" fill="${sq[mode === 'dark' ? 4 : 3]}">${esc(doneText)}</text>`,
    `</g>`
  ].join('\n');

  return wrapSvg({
    width: W,
    height: H,
    c,
    css,
    body,
    regularChars: '',
    boldChars: cmdText + doneText,
    title: 'git push origin main - Everything up-to-date'
  });
}

// ============================================================================
// README.md GENERATOR
// ============================================================================
function pictureTag(name, alt, width) {
  return [
    `<picture>`,
    `<source media="(prefers-color-scheme: dark)" srcset="./profile/cards/${name}-dark.svg" />`,
    `<source media="(prefers-color-scheme: light)" srcset="./profile/cards/${name}-light.svg" />`,
    `<img alt="${esc(alt)}" src="./profile/cards/${name}-light.svg" width="${width}" />`,
    `</picture>`
  ].join('');
}

function buildReadme(config) {
  const projects = (config.projects ?? []).slice(0, 4);
  const links = (config.links ?? []).slice(0, 4);

  const projectLink = (p, i) =>
    `<a href="${p.url}">${pictureTag(`project-${i}`, `${p.name}: ${p.description}`, '49%')}</a>`;

  const linkBtn = (l, i) =>
    `<a href="${l.url}">${pictureTag(`link-${i}`, `${l.label} (${l.handle})`, '23%')}</a>`;

  return [
    `<p align="center">`,
    `  ${pictureTag('header', `${config.shortName} - ${config.role}`, '100%')}`,
    `</p>`,
    ``,
    `<p align="center">`,
    `  ${pictureTag('about', `About ${config.shortName} as a git log graph`, '100%')}`,
    `</p>`,
    ``,
    `<p align="center">`,
    `  ${pictureTag('stack', `${config.shortName} tech stack`, '100%')}`,
    `</p>`,
    ``,
    `<p align="center">`,
    `  ${pictureTag('stats', `${config.shortName} GitHub statistics`, '49%')}`,
    `  ${pictureTag('languages', `${config.shortName} top programming languages`, '49%')}`,
    `</p>`,
    ``,
    `<p align="center">`,
    `  ${pictureTag('streak', `${config.shortName} GitHub contribution streak`, '100%')}`,
    `</p>`,
    ``,
    `<p align="center">`,
    `  ${pictureTag('projects-heading', 'Featured projects heading', '100%')}`,
    `</p>`,
    ``,
    `<p align="center">`,
    `  ${projectLink(projects[0], 0)}`,
    `  ${projectLink(projects[1], 1)}`,
    `</p>`,
    ``,
    `<p align="center">`,
    `  ${projectLink(projects[2], 2)}`,
    `  ${projectLink(projects[3], 3)}`,
    `</p>`,
    ``,
    `<p align="center">`,
    ...links.map((l, i) => `  ${linkBtn(l, i)}`),
    `</p>`,
    ``,
    `<p align="center">`,
    `  ${pictureTag('footer', 'git push origin main - Everything up-to-date', '100%')}`,
    `</p>`,
    ``
  ].join('\n');
}

async function loadGitHubData(config) {
  try {
    const raw = await fs.readFile(DATA_PATH, 'utf8');
    const parsed = JSON.parse(raw);
    return { ...parsed, isSample: false };
  } catch {
    console.log('profile/data/github.json not found; rendering Stats, Languages, and Streak with labeled Sample data.');
    return buildSampleData(config.username);
  }
}

async function main() {
  const config = JSON.parse(await fs.readFile(CONFIG_PATH, 'utf8'));
  const data = await loadGitHubData(config);
  const avatarPath = path.resolve(ROOT, config.avatar || 'profile/avatar.png');
  const portraitGrid = await buildPortraitGrid(avatarPath, 40);

  await fs.mkdir(CARDS_DIR, { recursive: true });

  const tasks = [];
  for (const mode of ['light', 'dark']) {
    tasks.push({ name: `header-${mode}.svg`, render: () => renderHeaderCard(config, portraitGrid, mode) });
    tasks.push({ name: `about-${mode}.svg`, render: () => renderAboutCard(config, mode) });
    tasks.push({ name: `stack-${mode}.svg`, render: () => renderStackCard(config, mode) });
    tasks.push({ name: `stats-${mode}.svg`, render: () => renderStatsCard(config, data, mode) });
    tasks.push({ name: `languages-${mode}.svg`, render: () => renderLanguagesCard(config, data, mode) });
    tasks.push({ name: `streak-${mode}.svg`, render: () => renderStreakCard(config, data, mode) });
    tasks.push({ name: `projects-heading-${mode}.svg`, render: () => renderProjectsHeadingCard(config, mode) });

    (config.projects ?? []).slice(0, 4).forEach((project, idx) => {
      tasks.push({
        name: `project-${idx}-${mode}.svg`,
        render: () => renderProjectCard(project, idx, config, mode)
      });
    });

    (config.links ?? []).slice(0, 4).forEach((link, idx) => {
      tasks.push({
        name: `link-${idx}-${mode}.svg`,
        render: () => renderLinkCard(link, idx, config, mode)
      });
    });

    tasks.push({ name: `footer-${mode}.svg`, render: () => renderFooterCard(config, mode) });
  }

  for (const t of tasks) {
    const svg = await t.render();
    await fs.writeFile(path.join(CARDS_DIR, t.name), svg, 'utf8');
  }

  const readme = buildReadme(config);
  await fs.writeFile(README_PATH, readme, 'utf8');

  console.log(`Rendered ${tasks.length} SVG cards into profile/cards/ and updated README.md.`);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
