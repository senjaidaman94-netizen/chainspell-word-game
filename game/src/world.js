// The game state and its rules: a 6x6 board of letters, a path the player draws through
// neighbouring tiles, and the chain: every word must start with the last letter of the
// word before it. Keeping the chain raises the combo; breaking it resets it. Hot tiles
// double a word's points. A round lasts ROUND_SECONDS; when the clock runs out the game
// is over and the stats below are the end screen.
import { COMBO, GRID, HOT_MULTIPLIER, HOT_TILES, LETTER_BAG, LETTER_VALUE, MAX_WORD, MIN_WORD, ROUND_SECONDS, SHUFFLES_PER_GAME } from './config.js';
import { buildDictionary } from './words.js';

export const EVENT_NONE = 0;
export const EVENT_WORD = 1 << 0;
export const EVENT_INVALID = 1 << 1;
export const EVENT_CHAIN_BROKE = 1 << 2;
export const EVENT_OVER = 1 << 3;

export const DICT = buildDictionary();

function neighbours(index) {
  const col = index % GRID.cols;
  const row = Math.floor(index / GRID.cols);
  const out = [];
  for (let dr = -1; dr <= 1; dr += 1) {
    for (let dc = -1; dc <= 1; dc += 1) {
      if (dr === 0 && dc === 0) continue;
      const c = col + dc;
      const r = row + dr;
      if (c >= 0 && c < GRID.cols && r >= 0 && r < GRID.rows) out.push(r * GRID.cols + c);
    }
  }
  return out;
}

export function createWorld(random) {
  const state = {
    tiles: [],
    hot: new Set(),
    path: [],
    score: 0,
    best: 0,
    timeLeft: ROUND_SECONDS,
    chain: 0,
    bestChain: 0,
    required: null,
    lastWord: null,
    lastPoints: 0,
    lastHot: false,
    chainBroke: false,
    words: [],
    bestWord: null,
    shuffles: SHUFFLES_PER_GAME,
    message: '',
    messageKind: '',
    messageAt: 0,
    over: false,
    playSeconds: 0,
  };

  function dealTile() {
    return { letter: random.pick(LETTER_BAG), pop: 0, born: state.playSeconds };
  }

  function dealBoard() {
    state.tiles = [];
    for (let i = 0; i < GRID.cols * GRID.rows; i += 1) state.tiles.push(dealTile());
    pickHot();
  }

  function pickHot() {
    state.hot = new Set();
    while (state.hot.size < HOT_TILES) state.hot.add(random.int(GRID.cols * GRID.rows));
  }

  function pathWord() {
    return state.path.map((i) => state.tiles[i].letter).join('').toLowerCase();
  }

  function pathPoints(word) {
    let sum = 0;
    for (const ch of word.toUpperCase()) sum += LETTER_VALUE[ch] ?? 1;
    if (word.length >= 6) sum += 10;
    else if (word.length >= 5) sum += 5;
    else if (word.length >= 4) sum += 2;
    return sum;
  }

  function setMessage(text, kind) {
    state.message = text;
    state.messageKind = kind;
    state.messageAt = state.playSeconds;
  }

  function refill(cleared) {
    // Gravity per column: tiles above a cleared cell fall down, fresh letters drop in on top.
    const byCol = new Map();
    for (const i of cleared) {
      const col = i % GRID.cols;
      if (!byCol.has(col)) byCol.set(col, []);
      byCol.get(col).push(i);
    }
    for (const [col, cells] of byCol) {
      cells.sort((a, b) => b - a);
      for (const cell of cells) {
        let row = Math.floor(cell / GRID.cols);
        while (row > 0) {
          const above = (row - 1) * GRID.cols + col;
          state.tiles[row * GRID.cols + col] = state.tiles[above];
          row -= 1;
        }
        state.tiles[col] = dealTile();
        state.tiles[col].pop = 1;
      }
    }
    pickHot();
  }

  function submitPath() {
    const word = pathWord();
    const path = [...state.path];
    state.path = [];
    if (word.length < MIN_WORD) {
      setMessage(word.length === 0 ? 'Draw a word through neighbouring tiles.' : `"${word.toUpperCase()}" is too short — words need ${MIN_WORD}+ letters.`, 'bad');
      return EVENT_INVALID;
    }
    if (!DICT.set.has(word)) {
      setMessage(`"${word.toUpperCase()}" is not in the word list.`, 'bad');
      return EVENT_INVALID;
    }
    const startsChain = state.required === null || word[0] === state.required;
    const chain = startsChain ? state.chain + 1 : 1;
    const combo = COMBO[Math.min(chain, COMBO.length - 1)];
    const hot = path.some((i) => state.hot.has(i));
    let points = Math.round(pathPoints(word) * combo);
    if (hot) points *= HOT_MULTIPLIER;
    state.score += points;
    state.chain = chain;
    state.bestChain = Math.max(state.bestChain, chain);
    state.required = word[word.length - 1];
    state.lastWord = word.toUpperCase();
    state.lastPoints = points;
    state.lastHot = hot;
    state.chainBroke = !startsChain;
    state.words.push({ word: word.toUpperCase(), points, chain });
    if (state.bestWord === null || points > state.bestWord.points) state.bestWord = { word: word.toUpperCase(), points };
    for (const i of path) state.tiles[i].pop = 2;
    refill(path);
    if (!startsChain) {
      setMessage(`"${word.toUpperCase()}" +${points} — chain broken, combo reset.`, 'warn');
      return EVENT_WORD | EVENT_CHAIN_BROKE;
    }
    setMessage(
      `"${word.toUpperCase()}" +${points}${chain > 1 ? ` — chain x${chain}!` : ''}${hot ? ' HOT TILE x2!' : ''}`,
      'good',
    );
    return EVENT_WORD;
  }

  const world = {
    state,
    reset() {
      state.score = 0;
      state.timeLeft = ROUND_SECONDS;
      state.chain = 0;
      state.bestChain = 0;
      state.required = null;
      state.lastWord = null;
      state.lastPoints = 0;
      state.lastHot = false;
      state.chainBroke = false;
      state.words = [];
      state.bestWord = null;
      state.shuffles = SHUFFLES_PER_GAME;
      state.message = 'Spell a word — drag through neighbouring tiles!';
      state.messageKind = '';
      state.messageAt = 0;
      state.over = false;
      state.playSeconds = 0;
      state.path = [];
      dealBoard();
    },
    /** Advance the clock; `dt` seconds. Returns events (EVENT_OVER when time runs out). */
    step(dt) {
      if (state.over) return EVENT_NONE;
      state.playSeconds += dt;
      state.timeLeft -= dt;
      for (const tile of state.tiles) if (tile.pop > 0) tile.pop = Math.max(0, tile.pop - dt * 3);
      if (state.timeLeft <= 0) {
        state.timeLeft = 0;
        state.over = true;
        return EVENT_OVER;
      }
      return EVENT_NONE;
    },
    /** Add a tile to the path if it neighbours the last one and is not already in it. */
    extendPath(index) {
      if (state.over || index < 0 || index >= state.tiles.length) return false;
      if (state.path.includes(index)) return false;
      if (state.path.length > 0) {
        const last = state.path[state.path.length - 1];
        if (!neighbours(last).includes(index)) return false;
      }
      if (state.path.length >= MAX_WORD) return false;
      state.path.push(index);
      return true;
    },
    backtrack() {
      state.path.pop();
    },
    cancelPath() {
      state.path = [];
    },
    submit() {
      if (state.over || state.path.length === 0) return EVENT_NONE;
      return submitPath();
    },
    shuffle() {
      if (state.over || state.shuffles <= 0) return false;
      state.shuffles -= 1;
      state.path = [];
      dealBoard();
      setMessage(`Board shuffled — ${state.shuffles} shuffle${state.shuffles === 1 ? '' : 's'} left.`, 'warn');
      return true;
    },
    /** The word the path spells now, its base points and whether the dictionary holds it. */
    preview() {
      const word = pathWord();
      const valid = word.length >= MIN_WORD && DICT.set.has(word);
      const chainOk = state.required === null || word.length === 0 || word[0] === state.required;
      return { word: word.toUpperCase(), valid, chainOk, points: valid ? pathPoints(word) : 0 };
    },
    /** Every dictionary word the board holds right now, longest first (the autopilot's view). */
    findWords(requiredFirst) {
      const found = new Map();
      const visit = (index, path, word) => {
        if (word.length >= MIN_WORD && DICT.set.has(word)) {
          const key = word;
          if (!found.has(key)) found.set(key, [...path]);
        }
        if (word.length >= MAX_WORD) return;
        if (!DICT.prefixes.has(word)) return;
        for (const n of neighbours(index)) {
          if (path.includes(n)) continue;
          visit(n, [...path, n], word + state.tiles[n].letter.toLowerCase());
        }
      };
      for (let i = 0; i < state.tiles.length; i += 1) {
        const first = state.tiles[i].letter.toLowerCase();
        if (requiredFirst && first !== requiredFirst) continue;
        visit(i, [i], first);
      }
      return [...found.entries()]
        .map(([word, path]) => ({ word, path, points: pathPoints(word) }))
        .sort((a, b) => b.points - a.points || b.word.length - a.word.length);
    },
  };

  world.reset();
  return world;
}
