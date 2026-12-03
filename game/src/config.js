// Every tuning number and colour in one place. The playfield is a fixed 1280x720 logical area;
// the renderer scales it to the window, so no rule below depends on the screen size.

export const FIELD = { width: 1280, height: 720 };

/** The simulation's fixed step, in seconds: 60 updates a second whatever the display's rate. */
export const STEP = 1 / 60;

export const GRID = { cols: 6, rows: 6, x: 96, y: 118, cell: 84, gap: 6 };

export const ROUND_SECONDS = 90;
export const MIN_WORD = 3;
export const MAX_WORD = 8;
export const SHUFFLES_PER_GAME = 3;

/** Chain combo: word points are multiplied by this for a chain of that length (capped). */
export const COMBO = [1, 1, 1.5, 2, 2.5, 3];
export const HOT_MULTIPLIER = 2;
/** How many tiles glow hot at once. */
export const HOT_TILES = 3;

/** Scrabble-style letter values. */
export const LETTER_VALUE = {
  A: 1, B: 3, C: 3, D: 2, E: 1, F: 4, G: 2, H: 4, I: 1, J: 8, K: 5, L: 1,
  M: 3, N: 1, O: 1, P: 3, Q: 10, R: 1, S: 1, T: 1, U: 1, V: 4, W: 4, X: 8,
  Y: 4, Z: 10,
};

/** How often each letter is drawn, as weights (a bag of 100 draws). */
export const LETTER_BAG =
  'EEEEEEEEEEEE' + 'AAAAAAAAA' + 'IIIIIIIII' + 'OOOOOOOO' + 'NNNNNN' + 'RRRRRR' +
  'TTTTTT' + 'LLLL' + 'SSSS' + 'UUUU' + 'DDDD' + 'GGG' + 'BB' + 'CC' + 'MM' +
  'PP' + 'FF' + 'HH' + 'VV' + 'WW' + 'YY' + 'K' + 'J' + 'X' + 'Q' + 'Z';

export const PALETTE = {
  backdrop: '#14101f',
  panel: '#221b33',
  panelEdge: '#3a2f57',
  tile: '#2e2547',
  tileEdge: '#4a3d6e',
  tileHot: '#ff9f43',
  tileHotEdge: '#ffb866',
  tilePath: '#7c5cff',
  tilePathEdge: '#a78bff',
  tilePop: '#3ddc84',
  text: '#f4f1ff',
  muted: '#a99fc7',
  accent: '#ffd166',
  accent2: '#7c5cff',
  good: '#3ddc84',
  bad: '#ff5d73',
  chain: '#ff9f43',
};

export const FONT = 'system-ui, -apple-system, "Segoe UI", sans-serif';

/** Where the best score is kept between visits (this browser only). */
export const BEST_KEY = 'chainspell.best';
