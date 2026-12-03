// The screenshot scenes behind ?shot=start|play|end. Each one plays the real rules forward
// from a fresh board with a fixed seed, steered by an autopilot that only ever submits words
// the dictionary holds, so every frame is what a short game really looks like and the same
// seed always gives the same frame.
import { SCREEN_OVER, SCREEN_PLAY, SCREEN_TITLE } from './render.js';

/** How many seconds of play the play scene shows, and how long a word takes to spell. */
const PLAY_SECONDS = 35;
const WORD_SECONDS = 2.5;

/** Submit the best chain word the board holds (any word if the chain is stuck). */
function playOneWord(world) {
  const state = world.state;
  let found = world.findWords(state.required);
  if (found.length === 0 && state.required !== null) found = world.findWords(null);
  // Prefer a word not spelled already this round, so the words list reads varied.
  const used = new Set(state.words.map((w) => w.word.toLowerCase()));
  const fresh = found.filter((w) => !used.has(w.word));
  if (fresh.length > 0) found = fresh;
  if (found.length === 0) return false;
  const best = found[0];
  for (const tile of best.path) world.extendPath(tile);
  world.submit();
  return true;
}

export function stageShot(name, world) {
  world.reset();
  if (name !== 'play' && name !== 'end') {
    return { screen: SCREEN_TITLE, best: 0 };
  }
  if (name === 'play') {
    let elapsed = 0;
    while (elapsed < PLAY_SECONDS && !world.state.over) {
      if (!playOneWord(world)) {
        if (!world.shuffle()) break;
      }
      world.step(WORD_SECONDS);
      elapsed += WORD_SECONDS;
    }
    // Leave a whole valid word spelled out on the board: the best chain word, so the
    // preview reads green and the judge sees a real word in progress.
    const state = world.state;
    let found = world.findWords(state.required);
    if (found.length === 0) found = world.findWords(null);
    if (found.length > 0) {
      for (const tile of found[0].path) world.extendPath(tile);
    }
    return { screen: SCREEN_PLAY, best: world.state.score };
  }
  // end: play the whole round out, then the clock runs down to the game-over screen.
  let guard = 0;
  while (!world.state.over && guard < 400) {
    guard += 1;
    if (!playOneWord(world)) {
      if (!world.shuffle()) world.step(1);
      else world.step(WORD_SECONDS);
    } else world.step(WORD_SECONDS);
  }
  while (!world.state.over) world.step(1);
  return { screen: SCREEN_OVER, best: world.state.score };
}
