// Embedded open-license fonts (SIL OFL): loaded from bytes with the FontFace
// API, so no network or CSP font-src is involved and every machine renders the
// liveries and UI identically.
import barlow600 from '@fontsource/barlow-condensed/files/barlow-condensed-latin-600-normal.woff2';
import barlow700 from '@fontsource/barlow-condensed/files/barlow-condensed-latin-700-normal.woff2';
import barlow800 from '@fontsource/barlow-condensed/files/barlow-condensed-latin-800-normal.woff2';
import barlow800i from '@fontsource/barlow-condensed/files/barlow-condensed-latin-800-italic.woff2';
import barlow900 from '@fontsource/barlow-condensed/files/barlow-condensed-latin-900-normal.woff2';
import barlow900i from '@fontsource/barlow-condensed/files/barlow-condensed-latin-900-italic.woff2';
import racingSans from '@fontsource/racing-sans-one/files/racing-sans-one-latin-400-normal.woff2';
import archivoBlack from '@fontsource/archivo-black/files/archivo-black-latin-400-normal.woff2';
import russoOne from '@fontsource/russo-one/files/russo-one-latin-400-normal.woff2';
import anton from '@fontsource/anton/files/anton-latin-400-normal.woff2';

const FACES = [
  ['Barlow Condensed', barlow600, { weight: '600' }],
  ['Barlow Condensed', barlow700, { weight: '700' }],
  ['Barlow Condensed', barlow800, { weight: '800' }],
  ['Barlow Condensed', barlow800i, { weight: '800', style: 'italic' }],
  ['Barlow Condensed', barlow900, { weight: '900' }],
  ['Barlow Condensed', barlow900i, { weight: '900', style: 'italic' }],
  ['Racing Sans One', racingSans, {}],
  ['Archivo Black', archivoBlack, {}],
  ['Russo One', russoOne, {}],
  ['Anton', anton, {}],
];

export async function loadFonts() {
  const loads = FACES.map(async ([family, bytes, desc]) => {
    try {
      const face = new FontFace(family, bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength), desc);
      await face.load();
      document.fonts.add(face);
    } catch (e) {
      console.warn('font failed', family, e);
    }
  });
  await Promise.all(loads);
}
