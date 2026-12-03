// Boot and the one loop: input is read every frame, the world advances in fixed 1/60 s steps
// (several in a slow frame, none in a fast one), and the renderer paints what is there. The game
// moves between four screens: title, play, paused and game over.
//
// ?seed=N fixes the dealt board. ?shot=start|play|end (with &seed=N) stages that scene instead
// of running the loop, paints it twice and sets window.__shotReady for a screenshot.
import { BEST_KEY, STEP } from './config.js';
import { createRandom } from './random.js';
import { createWorld, EVENT_INVALID, EVENT_OVER, EVENT_WORD } from './world.js';
import { ACTION_CANCEL, ACTION_CONFIRM, ACTION_PAUSE, ACTION_SHUFFLE, createInput } from './input.js';
import { createRenderer, SCREEN_OVER, SCREEN_PAUSED, SCREEN_PLAY, SCREEN_TITLE } from './render.js';
import { stageShot } from './shots.js';

const MAX_FRAME = 0.25;

const params = new URLSearchParams(window.location.search);
const shot = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 4294967296);

const canvas = document.getElementById('game');
const status = document.getElementById('status');
const world = createWorld(createRandom(seed));
const renderer = createRenderer(canvas);

/** Tiny beeps from the Web Audio API — no sound files, nothing over the network. */
let audio = null;
function beep(freq, ms, type = 'sine', gain = 0.05) {
  try {
    audio ??= new (window.AudioContext ?? window.webkitAudioContext)();
    const osc = audio.createOscillator();
    const amp = audio.createGain();
    osc.type = type;
    osc.frequency.value = freq;
    amp.gain.value = gain;
    osc.connect(amp).connect(audio.destination);
    osc.start();
    osc.stop(audio.currentTime + ms / 1000);
  } catch {
    // Audio can be off: the game plays the same without it.
  }
}

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function saveBest(value) {
  try {
    window.localStorage.setItem(BEST_KEY, String(value));
  } catch {
    // Storage can be off (private windows): the best score then lasts this visit only.
  }
}

function runShot(name) {
  const scene = stageShot(name, world);
  let painted = 0;
  function paint() {
    renderer.draw(world.state, scene.screen, scene.best, world.preview());
    painted += 1;
    if (painted < 2) requestAnimationFrame(paint);
    else window.__shotReady = true;
  }
  requestAnimationFrame(paint);
}

function runGame() {
  const input = createInput(canvas);
  let screen = SCREEN_TITLE;
  let best = readBest();
  let accumulator = 0;
  let last = performance.now();

  function announce(message) {
    status.textContent = message;
  }

  function startGame() {
    world.reset();
    accumulator = 0;
    screen = SCREEN_PLAY;
    input.setActiveButtons(['shuffle', 'pause']);
    beep(660, 90);
    announce('Playing. 90 seconds. Spell a word to start the chain.');
  }

  function endGame() {
    screen = SCREEN_OVER;
    input.setActiveButtons(['primary']);
    if (world.state.score > best) {
      best = world.state.score;
      saveBest(best);
    }
    beep(220, 300, 'triangle', 0.06);
    announce(`Time up. Final score ${world.state.score}. Best ${best}.`);
  }

  function submitPath() {
    const events = world.submit();
    if (events & EVENT_WORD) {
      beep(world.state.chain > 1 ? 880 : 660, 90);
      if (world.state.chain > 1) setTimeout(() => beep(990, 80), 70);
      announce(world.state.message);
    } else if (events & EVENT_INVALID) {
      beep(160, 140, 'sawtooth', 0.04);
      announce(world.state.message);
    }
  }

  input.onTile((tile) => {
    if (screen !== SCREEN_PLAY) return;
    world.extendPath(tile);
  });
  input.onUp(() => {
    if (screen !== SCREEN_PLAY) return;
    submitPath();
  });
  input.onButton((name) => {
    if (name === 'primary' && screen === SCREEN_TITLE) startGame();
    else if (name === 'primary' && screen === SCREEN_OVER) startGame();
    else if (name === 'primary' && screen === SCREEN_PAUSED) {
      screen = SCREEN_PLAY;
      announce('Playing.');
    } else if (name === 'shuffle' && screen === SCREEN_PLAY) {
      if (world.shuffle()) {
        beep(440, 80);
        announce(world.state.message);
      }
    } else if (name === 'pause' && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      input.setActiveButtons(['primary']);
      announce('Paused.');
    }
  });

  function handleActions() {
    const actions = input.takeActions();
    if (actions & ACTION_CONFIRM) {
      if (screen === SCREEN_TITLE || screen === SCREEN_OVER) startGame();
      else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        input.setActiveButtons(['shuffle', 'pause']);
        announce('Playing.');
      } else if (screen === SCREEN_PLAY && world.state.path.length > 0) submitPath();
    }
    if (actions & ACTION_PAUSE) {
      if (screen === SCREEN_PLAY) {
        screen = SCREEN_PAUSED;
        input.setActiveButtons(['primary']);
        announce('Paused.');
      } else if (screen === SCREEN_PAUSED) {
        screen = SCREEN_PLAY;
        input.setActiveButtons(['shuffle', 'pause']);
        announce('Playing.');
      }
    }
    if (actions & ACTION_CANCEL && screen === SCREEN_PLAY) world.cancelPath();
    if (actions & ACTION_SHUFFLE && screen === SCREEN_PLAY) world.shuffle();
  }

  function frame(now) {
    requestAnimationFrame(frame);
    accumulator += Math.min((now - last) / 1000, MAX_FRAME);
    last = now;
    handleActions();
    if (screen === SCREEN_PLAY) {
      while (accumulator >= STEP && screen === SCREEN_PLAY) {
        if (world.step(STEP) & EVENT_OVER) endGame();
        accumulator -= STEP;
      }
    } else {
      accumulator = 0;
    }
    renderer.draw(world.state, screen, best, world.preview());
  }

  document.addEventListener('visibilitychange', () => {
    if (document.hidden && screen === SCREEN_PLAY) {
      screen = SCREEN_PAUSED;
      input.setActiveButtons(['primary']);
      announce('Paused.');
    }
  });

  announce('Chainspell. Press Space or click Play to start.');
  input.setActiveButtons(['primary']);
  requestAnimationFrame(frame);
}

if (shot) runShot(shot);
else runGame();
