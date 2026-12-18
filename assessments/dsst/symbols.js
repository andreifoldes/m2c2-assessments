/**
 * Symbols for the DSST, drawn for this repository as inline SVG (no external
 * artwork). Each set holds 9 shapes; position in the array + 1 is the digit the
 * shape is paired with, unless the key is randomized. The practice and test
 * sets share no shape, so practice does not teach the test key.
 */

const SYMBOL_SIZE = 32;

const stroke = (d, width = 8) =>
  `<path d="${d}" fill="none" stroke="#000" stroke-width="${width}" stroke-linecap="round" stroke-linejoin="round"/>`;
const fill = (d) => `<path d="${d}" fill="#000" fill-rule="evenodd"/>`;
const dot = (x, y, r) => `<circle cx="${x}" cy="${y}" r="${r}"/>`;
const ring = (x, y, r, width = 8) =>
  `<circle cx="${x}" cy="${y}" r="${r}" fill="none" stroke="#000" stroke-width="${width}"/>`;
/** Repeat a fragment `n` times around the centre. */
const around = (n, fragment) =>
  Array.from(
    { length: n },
    (_, i) => `<g transform="rotate(${(360 / n) * i} 50 50)">${fragment}</g>`,
  ).join("");

const TEST_SHAPES = {
  spiral: stroke("M46 50a8 8 0 0 1 16 0a16 16 0 0 1-32 0a24 24 0 0 1 48 0a32 32 0 0 1-64 0a40 40 0 0 1 80 0"),
  burst: around(8, stroke("M50 30V10", 10)),
  pinwheel: around(4, fill("M50 50V8A42 42 0 0 1 86 29Z")),
  hourglass: fill("M14 8H86L14 92H86Z"),
  zigzags: stroke("M8 30L29 12L50 30L71 12L92 30M8 59L29 41L50 59L71 41L92 59M8 88L29 70L50 88L71 70L92 88", 9),
  links: ring(35, 50, 26, 9) + ring(65, 50, 26, 9),
  gem: stroke("M50 8L92 50L50 92L8 50Z") + dot(50, 50, 16),
  flower: around(6, dot(50, 22, 14)) + ring(50, 50, 10, 7),
  hash: stroke("M34 10V90M66 10V90M10 34H90M10 66H90", 10),
};

const PRACTICE_SHAPES = {
  crescent: fill("M64 8A43 43 0 1 0 92 66A36 36 0 1 1 64 8Z"),
  target: ring(50, 50, 38, 9) + dot(50, 50, 18),
  steps: fill("M8 70H92V90H8ZM8 40H66V60H8ZM8 10H40V30H8Z"),
  triangle: stroke("M50 12L92 86H8Z", 9) + dot(50, 62, 10),
  dots: [22, 78].map((x) => [22, 78].map((y) => dot(x, y, 15)).join("")).join("") + dot(50, 50, 9),
  arches: stroke("M10 84V50A40 40 0 0 1 90 50V84M30 84V52A20 20 0 0 1 70 52V84M50 58V84", 9),
  mushroom: fill("M8 52A42 42 0 0 1 92 52ZM38 60H62V92H38Z"),
  chevrons: stroke("M16 14L48 50L16 86M50 14L82 50L50 86", 11),
  checker: fill("M8 8H36V36H8ZM64 8H92V36H64ZM36 36H64V64H36ZM8 64H36V92H8ZM64 64H92V92H64Z"),
};

export const SYMBOL_SETS = {
  practice: Object.keys(PRACTICE_SHAPES),
  test: Object.keys(TEST_SHAPES),
};

/**
 * Image definitions for the m2c2kit game options. m2c2kit does not smooth
 * bitmaps it resizes, so draw them at their on-screen size: `screenScale` is
 * CSS pixels per game unit, and sprites must be scaled by its inverse.
 */
export const symbolImages = (screenScale) =>
  Object.entries({ ...PRACTICE_SHAPES, ...TEST_SHAPES }).map(([imageName, body]) => ({
    imageName,
    width: SYMBOL_SIZE * screenScale,
    height: SYMBOL_SIZE * screenScale,
    svgString: `<svg xmlns="http://www.w3.org/2000/svg" width="100" height="100" viewBox="0 0 100 100">${body}</svg>`,
  }));
