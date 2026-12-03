// Keyboard and mouse: drag through tiles to spell, Enter to submit, Esc to cancel.
// Buttons are hit-tested by name against the regions render.js draws.
import { BUTTONS, tileAt } from './render.js';

export const ACTION_NONE = 0;
export const ACTION_CONFIRM = 1 << 0;
export const ACTION_PAUSE = 1 << 1;
export const ACTION_CANCEL = 1 << 2;
export const ACTION_SHUFFLE = 1 << 3;

function toLogical(canvas, clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const scaleX = canvas.width / rect.width;
  const scaleY = canvas.height / rect.height;
  return { x: (clientX - rect.left) * scaleX, y: (clientY - rect.top) * scaleY };
}

function hitButton(name, x, y) {
  const b = BUTTONS[name];
  return x >= b.x && x <= b.x + b.w && y >= b.y && y <= b.y + b.h;
}

export function createInput(canvas) {
  let actions = 0;
  let dragging = false;
  let lastTile = -1;
  /** Only these buttons are hit-tested: the screen's own buttons, so the big PLAY button
   * (title / paused / game over) never swallows a click meant for SHUFFLE or PAUSE. */
  let activeButtons = Object.keys(BUTTONS);
  const handlers = { tile: null, up: null, button: null };

  canvas.addEventListener('pointerdown', (event) => {
    const { x, y } = toLogical(canvas, event.clientX, event.clientY);
    for (const name of activeButtons) {
      if (hitButton(name, x, y)) {
        handlers.button?.(name);
        return;
      }
    }
    const tile = tileAt(x, y);
    if (tile >= 0) {
      dragging = true;
      lastTile = tile;
      handlers.tile?.(tile);
    }
  });
  canvas.addEventListener('pointermove', (event) => {
    if (!dragging) return;
    const { x, y } = toLogical(canvas, event.clientX, event.clientY);
    const tile = tileAt(x, y);
    if (tile >= 0 && tile !== lastTile) {
      lastTile = tile;
      handlers.tile?.(tile);
    }
  });
  const endDrag = () => {
    if (dragging) {
      dragging = false;
      handlers.up?.();
    }
  };
  canvas.addEventListener('pointerup', endDrag);
  canvas.addEventListener('pointerleave', endDrag);
  window.addEventListener('keydown', (event) => {
    if (event.code === 'Space' || event.code === 'Enter') {
      actions |= ACTION_CONFIRM;
      event.preventDefault();
    } else if (event.code === 'Escape') actions |= ACTION_CANCEL;
    else if (event.code === 'KeyP') actions |= ACTION_PAUSE;
    else if (event.code === 'KeyS') actions |= ACTION_SHUFFLE;
  });

  return {
    onTile(fn) { handlers.tile = fn; },
    onUp(fn) { handlers.up = fn; },
    onButton(fn) { handlers.button = fn; },
    setActiveButtons(names) { activeButtons = names; },
    takeActions() {
      const out = actions;
      actions = ACTION_NONE;
      return out;
    },
  };
}
