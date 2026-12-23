import sharp from 'sharp';

function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  return [
    parseInt(clean.slice(0, 2), 16),
    parseInt(clean.slice(2, 4), 16),
    parseInt(clean.slice(4, 6), 16)
  ];
}

function rgbToHex([r, g, b]) {
  const clamp = (v) => Math.max(0, Math.min(255, Math.round(v)));
  return '#' + [r, g, b].map((v) => clamp(v).toString(16).padStart(2, '0')).join('').toUpperCase();
}

function lerpColor(hexA, hexB, t) {
  const a = hexToRgb(hexA);
  const b = hexToRgb(hexB);
  return rgbToHex([
    a[0] + (b[0] - a[0]) * t,
    a[1] + (b[1] - a[1]) * t,
    a[2] + (b[2] - a[2]) * t
  ]);
}

/**
 * Generates 7 smooth shades from the 5-color square ramp (1..7 = 7 portrait shades).
 */
export function buildSevenShades(squares5) {
  const stops = squares5.slice(1); // 4 active accent shades
  const shades = [];
  for (let i = 0; i < 7; i++) {
    const pos = (i / 6) * (stops.length - 1);
    const idx = Math.min(stops.length - 2, Math.floor(pos));
    const frac = pos - idx;
    shades.push(lerpColor(stops[idx], stops[idx + 1], frac));
  }
  return shades;
}

/**
 * High-res subpixel portrait processor:
 * 1. Resizes to 240x240 (6x6 subpixels per cell for a 40x40 grid) with sharpening.
 * 2. Detects plain border background in RGB space with tight tolerance so light clothing
 *    (like a white collared shirt) is preserved and hair edges have zero white halo.
 * 3. Tightly frames the foreground subject with balanced padding so the face fills the grid.
 * 4. Averages only foreground subpixels per cell and applies gentle contrast enhancement
 *    so eyes, brows, nose, lips, hair, and collar read crisply across 7 shades.
 */
export async function buildPortraitGrid(avatarPath, size = 40) {
  const sub = 6;
  const hi = size * sub; // 240x240

  const { data } = await sharp(avatarPath)
    .resize(hi, hi, {
      fit: 'cover',
      position: sharp.strategy.attention
    })
    .sharpen({ sigma: 1.2, m1: 1.2, m2: 2.0 })
    .removeAlpha()
    .raw()
    .toBuffer({ resolveWithObject: true });

  // Sample outer top/left/right border pixels to estimate backdrop RGB
  const sampleR = [];
  const sampleG = [];
  const sampleB = [];
  const pushSample = (r, c) => {
    const o = (r * hi + c) * 3;
    sampleR.push(data[o]);
    sampleG.push(data[o + 1]);
    sampleB.push(data[o + 2]);
  };
  for (let i = 0; i < hi; i++) {
    pushSample(0, i);
    pushSample(1, i);
    pushSample(i, 0);
    pushSample(i, hi - 1);
  }
  sampleR.sort((a, b) => a - b);
  sampleG.sort((a, b) => a - b);
  sampleB.sort((a, b) => a - b);
  const bgR = sampleR[Math.floor(sampleR.length / 2)];
  const bgG = sampleG[Math.floor(sampleG.length / 2)];
  const bgB = sampleB[Math.floor(sampleB.length / 2)];

  // Tight RGB distance threshold (12 per channel) prevents bleeding into white shirts/skin
  const isBackdropPixel = (idx) => {
    const o = idx * 3;
    return (
      Math.abs(data[o] - bgR) <= 12 &&
      Math.abs(data[o + 1] - bgG) <= 12 &&
      Math.abs(data[o + 2] - bgB) <= 12
    );
  };

  // Flood-fill from top, left, and right borders (not bottom, where shoulders/shirt sit)
  const isBg = new Uint8Array(hi * hi);
  const queue = new Int32Array(hi * hi);
  let qHead = 0;
  let qTail = 0;

  const trySeed = (idx) => {
    if (!isBg[idx] && isBackdropPixel(idx)) {
      isBg[idx] = 1;
      queue[qTail++] = idx;
    }
  };

  for (let c = 0; c < hi; c++) trySeed(c);
  for (let r = 0; r < hi; r++) {
    trySeed(r * hi);
    trySeed(r * hi + (hi - 1));
  }

  while (qHead < qTail) {
    const idx = queue[qHead++];
    const r = Math.floor(idx / hi);
    const c = idx % hi;
    if (r > 0) trySeed(idx - hi);
    if (r < hi - 1) trySeed(idx + hi);
    if (c > 0) trySeed(idx - 1);
    if (c < hi - 1) trySeed(idx + 1);
  }

  const bgRatio = qTail / (hi * hi);
  const useBgMask = bgRatio >= 0.05 && bgRatio <= 0.72;

  // Dilate background mask by 1px on hi-res image to strip bright anti-aliasing halo around hair
  if (useBgMask) {
    const dilated = new Uint8Array(isBg);
    for (let r = 1; r < hi - 1; r++) {
      for (let c = 1; c < hi - 1; c++) {
        const idx = r * hi + c;
        if (isBg[idx]) continue;
        if (isBg[idx - 1] || isBg[idx + 1] || isBg[idx - hi] || isBg[idx + hi]) {
          const o = idx * 3;
          const lum = 0.299 * data[o] + 0.587 * data[o + 1] + 0.114 * data[o + 2];
          const bgLum = 0.299 * bgR + 0.587 * bgG + 0.114 * bgB;
          if (Math.abs(lum - bgLum) < 75) {
            dilated[idx] = 1;
          }
        }
      }
    }
    isBg.set(dilated);
  }

  // Compute tight bounding box of foreground so the face & shoulders fill the 40x40 grid cleanly
  let minR = 0;
  let maxR = hi - 1;
  let minC = 0;
  let maxC = hi - 1;
  if (useBgMask) {
    minR = hi;
    maxR = 0;
    minC = hi;
    maxC = 0;
    for (let r = 0; r < hi; r++) {
      for (let c = 0; c < hi; c++) {
        if (!isBg[r * hi + c]) {
          if (r < minR) minR = r;
          if (r > maxR) maxR = r;
          if (c < minC) minC = c;
          if (c > maxC) maxC = c;
        }
      }
    }
    // Add modest breathing room on top/sides while keeping bottom flush with shoulders
    const fgH = maxR - minR + 1;
    const fgW = maxC - minC + 1;
    const box = Math.min(hi, Math.round(Math.max(fgH, fgW) * 1.08));
    const centerC = Math.round((minC + maxC) / 2);
    minC = Math.max(0, Math.min(hi - box, centerC - Math.floor(box / 2)));
    maxC = minC + box - 1;
    minR = Math.max(0, Math.min(hi - box, minR - Math.round(box * 0.05)));
    maxR = minR + box - 1;
  }

  const cropW = maxC - minC + 1;
  const cropH = maxR - minR + 1;

  // Downsample foreground-only subpixels into 40x40 luminance grid
  const rawLum = Array.from({ length: size }, () => Array(size).fill(-1));
  const fgValues = [];

  for (let gr = 0; gr < size; gr++) {
    const r0 = minR + Math.floor((gr / size) * cropH);
    const r1 = Math.max(r0 + 1, minR + Math.floor(((gr + 1) / size) * cropH));
    for (let gc = 0; gc < size; gc++) {
      const c0 = minC + Math.floor((gc / size) * cropW);
      const c1 = Math.max(c0 + 1, minC + Math.floor(((gc + 1) / size) * cropW));

      let sumLum = 0;
      let fgCount = 0;
      let totalCount = 0;

      for (let r = r0; r < r1 && r < hi; r++) {
        for (let c = c0; c < c1 && c < hi; c++) {
          const idx = r * hi + c;
          totalCount++;
          if (useBgMask && isBg[idx]) continue;
          const o = idx * 3;
          // Slightly emphasize red/green channels for sharper skin/eye/lip separation
          const lum = 0.32 * data[o] + 0.56 * data[o + 1] + 0.12 * data[o + 2];
          sumLum += lum;
          fgCount++;
        }
      }

      if (useBgMask && fgCount < totalCount * 0.4) {
        rawLum[gr][gc] = -1;
      } else {
        const avg = fgCount > 0 ? sumLum / fgCount : 0;
        rawLum[gr][gc] = avg;
        fgValues.push(avg);
      }
    }
  }

  // Gentle 3x3 unsharp mask on the 40x40 foreground grid so eyes, nose, and lips pop crisply
  const sharpLum = rawLum.map((row) => [...row]);
  for (let r = 1; r < size - 1; r++) {
    for (let c = 1; c < size - 1; c++) {
      const center = rawLum[r][c];
      if (center < 0) continue;
      let sum = 0;
      let cnt = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const v = rawLum[r + dr][c + dc];
          if (v >= 0) {
            sum += v;
            cnt++;
          }
        }
      }
      if (cnt >= 4) {
        const avgNeighbor = sum / cnt;
        sharpLum[r][c] = Math.max(0, Math.min(255, center + (center - avgNeighbor) * 0.55));
      }
    }
  }

  // Percentile-based stretch (2%..98%) + balanced gamma so face tones span multiple shades
  fgValues.sort((a, b) => a - b);
  const pLow = fgValues[Math.floor(fgValues.length * 0.02)] ?? 0;
  const pHigh = fgValues[Math.floor(fgValues.length * 0.98)] ?? 255;
  const range = Math.max(1, pHigh - pLow);

  const grid = Array.from({ length: size }, () => Array(size).fill(0));
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const v = sharpLum[r][c];
      if (v < 0) {
        grid[r][c] = 0;
      } else {
        const clamped = Math.max(0, Math.min(1, (v - pLow) / range));
        // Slight midtone lift so facial features (eyes/nose/mouth) use the full 7-shade gamut
        const curved = Math.pow(clamped, 0.9);
        const darkness = 1 - curved;
        grid[r][c] = Math.max(1, Math.min(7, 1 + Math.floor(darkness * 6.999)));
      }
    }
  }

  return grid;
}
