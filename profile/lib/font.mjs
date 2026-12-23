import fs from 'node:fs/promises';
import path from 'node:path';
import subsetFont from 'subset-font';

const fontCache = new Map();

async function loadFontBuffer(fontPath) {
  if (!fontCache.has(fontPath)) {
    fontCache.set(fontPath, await fs.readFile(fontPath));
  }
  return fontCache.get(fontPath);
}

/**
 * Builds embedded @font-face CSS for JetBrains Mono (400 and/or 700),
 * subsetted strictly to the unique characters used in a given card.
 */
export async function buildEmbeddedFontCss(fontsDir, { regularChars = '', boldChars = '' }) {
  const rules = [];

  const uniqueReg = [...new Set(regularChars)].join('');
  if (uniqueReg.length > 0) {
    const regBuf = await loadFontBuffer(path.join(fontsDir, 'JetBrainsMono-Regular.ttf'));
    const subReg = await subsetFont(regBuf, uniqueReg, { targetFormat: 'woff2' });
    const b64 = subReg.toString('base64');
    rules.push(
      `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:400;src:url(data:font/woff2;base64,${b64}) format('woff2');}`
    );
  }

  const uniqueBold = [...new Set(boldChars)].join('');
  if (uniqueBold.length > 0) {
    const boldBuf = await loadFontBuffer(path.join(fontsDir, 'JetBrainsMono-Bold.ttf'));
    const subBold = await subsetFont(boldBuf, uniqueBold, { targetFormat: 'woff2' });
    const b64 = subBold.toString('base64');
    rules.push(
      `@font-face{font-family:'JetBrains Mono';font-style:normal;font-weight:700;src:url(data:font/woff2;base64,${b64}) format('woff2');}`
    );
  }

  return rules.join('\n');
}
