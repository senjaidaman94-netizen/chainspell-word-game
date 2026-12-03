// Paints every screen on one canvas: title (with the rules), play, paused and game over.
// The playfield is a fixed 1280x720 logical area scaled to the window.
import { FIELD, GRID, PALETTE, FONT, ROUND_SECONDS } from './config.js';

export const SCREEN_TITLE = 'title';
export const SCREEN_PLAY = 'play';
export const SCREEN_PAUSED = 'paused';
export const SCREEN_OVER = 'over';

/** Clickable regions, recomputed each draw so input.js can hit-test them by name.
 * `primary` is the one big button in the middle of the title / paused / game-over screens
 * (PLAY, RESUME, PLAY AGAIN); it never overlaps shuffle or pause, which only show in play. */
export const BUTTONS = {
  primary: { x: 440, y: 560, w: 400, h: 72 },
  shuffle: { x: 676, y: 560, w: 256, h: 56 },
  pause: { x: 948, y: 560, w: 256, h: 56 },
};

const RULES = [
  '1  Drag through neighbouring tiles (up, down, sideways, diagonal) to spell a word of 3+ letters.',
  '2  THE CHAIN: every word must start with the last letter of the word before it. Keep the chain going and your combo grows — x1.5, x2, x2.5, x3!',
  '3  HOT TILES glow orange: use one in a word and that word scores double.',
  '4  You have 90 seconds. Words vanish, fresh letters drop in. Shuffle the board up to 3 times.',
];

function rr(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function text(ctx, str, x, y, size, color, weight = 600, align = 'left') {
  ctx.fillStyle = color;
  ctx.font = `${weight} ${size}px ${FONT}`;
  ctx.textAlign = align;
  ctx.textBaseline = 'alphabetic';
  ctx.fillText(str, x, y);
}

function wrapText(ctx, str, x, y, maxWidth, size, color, lineHeight) {
  ctx.fillStyle = color;
  ctx.font = `500 ${size}px ${FONT}`;
  ctx.textAlign = 'left';
  ctx.textBaseline = 'alphabetic';
  const words = str.split(' ');
  let line = '';
  let cy = y;
  for (const word of words) {
    const test = line ? `${line} ${word}` : word;
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, cy);
      line = word;
      cy += lineHeight;
    } else line = test;
  }
  if (line) ctx.fillText(line, x, cy);
  return cy;
}

function tileCenter(index) {
  const col = index % GRID.cols;
  const row = Math.floor(index / GRID.cols);
  return {
    x: GRID.x + col * (GRID.cell + GRID.gap) + GRID.cell / 2,
    y: GRID.y + row * (GRID.cell + GRID.gap) + GRID.cell / 2,
  };
}

export function tileAt(px, py) {
  const col = Math.floor((px - GRID.x) / (GRID.cell + GRID.gap));
  const row = Math.floor((py - GRID.y) / (GRID.cell + GRID.gap));
  if (col < 0 || col >= GRID.cols || row < 0 || row >= GRID.rows) return -1;
  const cx = GRID.x + col * (GRID.cell + GRID.gap);
  const cy = GRID.y + row * (GRID.cell + GRID.gap);
  if (px > cx + GRID.cell || py > cy + GRID.cell) return -1;
  return row * GRID.cols + col;
}

export function createRenderer(canvas) {
  const ctx = canvas.getContext('2d');

  function drawButton(b, label, enabled = true) {
    ctx.fillStyle = enabled ? PALETTE.accent2 : '#3a3350';
    rr(ctx, b.x, b.y, b.w, b.h, 12);
    ctx.fill();
    ctx.fillStyle = enabled ? '#ffffff' : PALETTE.muted;
    ctx.font = `700 26px ${FONT}`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(label, b.x + b.w / 2, b.y + b.h / 2 + 1);
    ctx.textBaseline = 'alphabetic';
  }

  function drawBoard(state, dim = false) {
    // Path connector lines first, under the tiles.
    if (state.path.length > 1) {
      ctx.strokeStyle = PALETTE.tilePath;
      ctx.lineWidth = 10;
      ctx.lineCap = 'round';
      ctx.globalAlpha = dim ? 0.25 : 0.9;
      ctx.beginPath();
      state.path.forEach((index, i) => {
        const c = tileCenter(index);
        if (i === 0) ctx.moveTo(c.x, c.y);
        else ctx.lineTo(c.x, c.y);
      });
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
    for (let i = 0; i < state.tiles.length; i += 1) {
      const tile = state.tiles[i];
      const col = i % GRID.cols;
      const row = Math.floor(i / GRID.cols);
      const x = GRID.x + col * (GRID.cell + GRID.gap);
      const y = GRID.y + row * (GRID.cell + GRID.gap);
      const inPath = state.path.includes(i);
      const hot = state.hot.has(i);
      const scale = 1 + Math.min(0.18, tile.pop * 0.09);
      const w = GRID.cell * scale;
      const h = GRID.cell * scale;
      const cx = x + GRID.cell / 2 - w / 2;
      const cy = y + GRID.cell / 2 - h / 2;
      ctx.globalAlpha = dim ? 0.45 : 1;
      ctx.fillStyle = inPath ? PALETTE.tilePath : hot ? '#4a2c14' : PALETTE.tile;
      rr(ctx, cx, cy, w, h, 14);
      ctx.fill();
      ctx.lineWidth = inPath ? 4 : hot ? 3 : 2;
      ctx.strokeStyle = inPath ? PALETTE.tilePathEdge : hot ? PALETTE.tileHotEdge : PALETTE.tileEdge;
      ctx.stroke();
      if (hot && !inPath) {
        ctx.fillStyle = PALETTE.tileHot;
        ctx.font = '700 13px ' + FONT;
        ctx.textAlign = 'right';
        ctx.fillText('HOT x2', cx + w - 7, cy + 16);
      }
      ctx.fillStyle = '#ffffff';
      ctx.font = `700 ${Math.round(40 * scale)}px ${FONT}`;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(tile.letter, cx + w / 2, cy + h / 2 + 2);
      ctx.textBaseline = 'alphabetic';
      ctx.globalAlpha = 1;
    }
    // Path order numbers.
    state.path.forEach((index, order) => {
      const c = tileCenter(index);
      ctx.fillStyle = '#ffffff';
      ctx.font = '700 13px ' + FONT;
      ctx.textAlign = 'left';
      ctx.fillText(String(order + 1), c.x - GRID.cell / 2 + 8, c.y - GRID.cell / 2 + 18);
    });
  }

  function drawHeader(state, best) {
    text(ctx, 'CHAINSPELL', 48, 52, 34, PALETTE.text, 800);
    text(ctx, 'spell it · chain it · score it', 48, 78, 15, PALETTE.muted, 500);
    const t = Math.max(0, Math.ceil(state.timeLeft));
    const urgent = t <= 15 && !state.over;
    ctx.fillStyle = urgent ? PALETTE.bad : PALETTE.panel;
    rr(ctx, 560, 16, 160, 60, 12);
    ctx.fill();
    text(ctx, `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`, 640, 60, 34, urgent ? '#ffffff' : PALETTE.text, 800, 'center');
    text(ctx, 'TIME', 640, 30, 12, PALETTE.muted, 700, 'center');
    text(ctx, 'SCORE', 1000, 30, 12, PALETTE.muted, 700, 'right');
    text(ctx, String(state.score), 1000, 62, 34, PALETTE.accent, 800, 'right');
    text(ctx, `BEST ${Math.max(best, state.score)}`, 1040, 52, 16, PALETTE.muted, 600);
    // Timer bar.
    const frac = state.timeLeft / ROUND_SECONDS;
    ctx.fillStyle = '#2a2140';
    rr(ctx, 48, 92, 1184, 8, 4);
    ctx.fill();
    ctx.fillStyle = urgent ? PALETTE.bad : PALETTE.accent;
    if (frac > 0) {
      rr(ctx, 48, 92, Math.max(10, 1184 * frac), 8, 4);
      ctx.fill();
    }
  }

  function drawSidePanel(state, preview) {
    const x = 676;
    const w = 528;
    ctx.fillStyle = PALETTE.panel;
    rr(ctx, x, 118, w, 432, 16);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 2;
    ctx.stroke();
    // Required next letter.
    text(ctx, 'NEXT WORD MUST START WITH', x + 24, 152, 14, PALETTE.muted, 700);
    const req = state.required ?? 'ANY';
    ctx.fillStyle = PALETTE.chain;
    rr(ctx, x + 24, 164, 92, 92, 14);
    ctx.fill();
    text(ctx, req, x + 70, 238, 58, '#241505', 800, 'center');
    if (state.required) {
      text(ctx, `after “${state.lastWord}”`, x + 132, 200, 17, PALETTE.text, 600);
      text(ctx, 'any word starting with it keeps the chain', x + 132, 226, 14, PALETTE.muted, 500);
    } else {
      text(ctx, 'First word: any letter goes!', x + 132, 200, 17, PALETTE.text, 600);
      text(ctx, 'then the chain begins', x + 132, 226, 14, PALETTE.muted, 500);
    }
    // Chain combo.
    const combo = state.chain;
    text(ctx, 'CHAIN', x + 24, 292, 14, PALETTE.muted, 700);
    for (let i = 0; i < 5; i += 1) {
      ctx.fillStyle = i < combo ? PALETTE.chain : '#3a2f57';
      ctx.beginPath();
      ctx.arc(x + 40 + i * 34, 312, 11, 0, Math.PI * 2);
      ctx.fill();
    }
    text(ctx, combo > 1 ? `x${combo} combo — points x${[1, 1, 1.5, 2, 2.5, 3][Math.min(combo, 5)]}` : 'chain words to build a combo', x + 220, 318, 15, combo > 1 ? PALETTE.accent : PALETTE.muted, 600);
    // Current word preview.
    text(ctx, 'YOUR WORD', x + 24, 356, 14, PALETTE.muted, 700);
    const word = preview.word;
    const color = word.length === 0 ? PALETTE.muted : preview.valid ? PALETTE.good : preview.chainOk ? PALETTE.text : PALETTE.bad;
    text(ctx, word.length === 0 ? '— draw a word on the board —' : word, x + 24, 396, 40, color, 800);
    if (word.length > 0) {
      const note = !preview.valid
        ? (word.length < 3 ? 'too short' : 'not in the word list')
        : !preview.chainOk ? 'breaks the chain — combo resets' : `worth about ${preview.points} pts`;
      text(ctx, note, x + 24, 424, 15, preview.valid && preview.chainOk ? PALETTE.good : PALETTE.bad, 600);
    }
    // Recent words (the last three fit the panel).
    text(ctx, 'WORDS SO FAR', x + 24, 466, 14, PALETTE.muted, 700);
    const recent = state.words.slice(-3).reverse();
    if (recent.length === 0) text(ctx, 'None yet — your first word starts the chain.', x + 24, 494, 15, PALETTE.muted, 500);
    recent.forEach((entry, i) => {
      text(ctx, `${entry.word}`, x + 24, 494 + i * 22, 16, PALETTE.text, 600);
      text(ctx, `+${entry.points}`, x + 300, 494 + i * 22, 16, PALETTE.accent, 700);
      text(ctx, entry.chain > 1 ? `chain x${entry.chain}` : '', x + 380, 494 + i * 22, 14, PALETTE.muted, 500);
    });
  }

  function drawMessage(state) {
    const color = state.messageKind === 'good' ? PALETTE.good : state.messageKind === 'bad' ? PALETTE.bad : state.messageKind === 'warn' ? PALETTE.chain : PALETTE.text;
    ctx.fillStyle = 'rgba(20, 16, 31, 0.92)';
    rr(ctx, 48, 664, 1184, 40, 10);
    ctx.fill();
    text(ctx, state.message, 68, 691, 18, color, 600);
    text(ctx, 'Enter: submit   ·   Esc: cancel   ·   drag tiles to spell', 1216, 691, 14, PALETTE.muted, 500, 'right');
  }

  function drawTitle(state, best) {
    drawHeader(state, best);
    drawBoard(state, true);
    ctx.fillStyle = 'rgba(16, 11, 28, 0.82)';
    rr(ctx, 240, 120, 800, 520, 20);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, 'CHAINSPELL', 640, 208, 72, PALETTE.text, 800, 'center');
    text(ctx, 'A word game where every word hands you its last letter.', 640, 246, 20, PALETTE.accent, 600, 'center');
    let y = wrapText(ctx, RULES[0], 300, 292, 680, 17, PALETTE.text, 24);
    y = wrapText(ctx, RULES[1], 300, y + 34, 680, 17, PALETTE.text, 24);
    y = wrapText(ctx, RULES[2], 300, y + 34, 680, 17, PALETTE.text, 24);
    wrapText(ctx, RULES[3], 300, y + 34, 680, 17, PALETTE.text, 24);
    drawButton(BUTTONS.primary, best > 0 ? `PLAY  ·  BEST ${best}` : 'PLAY');
    text(ctx, 'Click PLAY or press Space — mouse to drag, Enter to submit, Esc to cancel', 640, 656, 15, PALETTE.muted, 500, 'center');
  }

  function drawOver(state, best) {
    drawHeader(state, best);
    drawBoard(state, true);
    ctx.fillStyle = 'rgba(16, 11, 28, 0.88)';
    rr(ctx, 290, 110, 700, 540, 20);
    ctx.fill();
    ctx.strokeStyle = PALETTE.panelEdge;
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, 'TIME UP!', 640, 190, 56, PALETTE.accent, 800, 'center');
    text(ctx, 'FINAL SCORE', 640, 240, 15, PALETTE.muted, 700, 'center');
    text(ctx, String(state.score), 640, 316, 84, PALETTE.text, 800, 'center');
    if (state.score >= best && state.score > 0) text(ctx, '★ NEW BEST! ★', 640, 352, 20, PALETTE.good, 800, 'center');
    else text(ctx, `Best: ${best}`, 640, 352, 18, PALETTE.muted, 600, 'center');
    const stats = [
      ['Words found', String(state.words.length)],
      ['Best word', state.bestWord ? `${state.bestWord.word}  (+${state.bestWord.points})` : '—'],
      ['Longest chain', `x${Math.max(1, state.bestChain)}`],
    ];
    stats.forEach(([label, value], i) => {
      text(ctx, label, 380, 404 + i * 34, 18, PALETTE.muted, 600);
      text(ctx, value, 900, 404 + i * 34, 18, PALETTE.text, 700, 'right');
    });
    const top = [...state.words].sort((a, b) => b.points - a.points).slice(0, 3);
    if (top.length > 0) {
      text(ctx, 'TOP WORDS', 640, 522, 14, PALETTE.muted, 700, 'center');
      text(ctx, top.map((w) => `${w.word} +${w.points}`).join('   ·   '), 640, 550, 17, PALETTE.accent, 600, 'center');
    }
    drawButton(BUTTONS.primary, 'PLAY AGAIN');
  }

  function drawPaused(state, best) {
    drawHeader(state, best);
    drawBoard(state, true);
    ctx.fillStyle = 'rgba(16, 11, 28, 0.85)';
    rr(ctx, 340, 220, 600, 280, 20);
    ctx.fill();
    text(ctx, 'PAUSED', 640, 310, 52, PALETTE.text, 800, 'center');
    text(ctx, 'The clock is stopped. Take a breath.', 640, 350, 18, PALETTE.muted, 500, 'center');
    drawButton(BUTTONS.primary, 'RESUME');
  }

  return {
    draw(state, screen, best, preview) {
      canvas.width = FIELD.width;
      canvas.height = FIELD.height;
      ctx.fillStyle = PALETTE.backdrop;
      ctx.fillRect(0, 0, FIELD.width, FIELD.height);
      if (screen === SCREEN_TITLE) drawTitle(state, best);
      else if (screen === SCREEN_OVER) drawOver(state, best);
      else if (screen === SCREEN_PAUSED) drawPaused(state, best);
      else {
        drawHeader(state, best);
        drawBoard(state, false);
        drawSidePanel(state, preview);
        drawButton(BUTTONS.shuffle, `SHUFFLE (${state.shuffles})`, state.shuffles > 0);
        drawButton(BUTTONS.pause, 'PAUSE', true);
        drawMessage(state);
      }
    },
  };
}
