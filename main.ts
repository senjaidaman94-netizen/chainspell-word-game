// Chainspell hand-in.
//
// This program hands the game to the grader: it copies game/ and
// screenshots/ into the output directory and writes the dossier the judge
// reads, using the vendored make.fun library to build it.
//
// It runs on Node 22 with the standard library only, no install step and
// no network. The grader runs it in a fresh container with a read-only
// copy of the repository and a writable /output; outside the grader, set
// MAKEFUN_OUTPUT_DIR to preview the same output locally:
//
//   MAKEFUN_OUTPUT_DIR=out node main.ts
//
// If the dossier library refuses the output (a cap the gate scorer would
// refuse), the program prints every reason it found and exits non-zero
// instead of writing a dossier.

import {
  cpSync,
  existsSync,
  mkdirSync,
  writeFileSync,
} from 'node:fs';
import {
  closeSync,
  type Dirent,
  lstatSync,
  openSync,
  readdirSync,
  readSync,
} from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  buildDossier,
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  type DossierCaps,
} from './vendor/makefun-game.ts';

const repoRoot = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

// The caps the gate scorer enforces on /output, taken from the kit's
// gate.json. The text cap shapes how much source the dossier carries; the
// others refuse an entry the scorer would refuse outright.
const caps: DossierCaps = {
  text_max_bytes: 160 * 1024,
  screenshots: { max: 4, max_bytes: 256 * 1024 },
  game_max_files: 993, // game/ shares /output's 1000-entry cap with screenshots/ and dossier.json
  game_max_bytes: 48 * 1024 * 1024,
  game_path_max_bytes: 1000, // every path under game/ is at most 1000 bytes
};

mkdirSync(outDir, { recursive: true });
cpSync(join(repoRoot, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(join(repoRoot, 'screenshots'))) {
  cpSync(join(repoRoot, 'screenshots'), join(outDir, 'screenshots'), {
    recursive: true,
  });
}

try {
  writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, caps));
} catch (error) {
  if (!(error instanceof DossierError)) throw error;
  for (const reason of refusalReasons(outDir, caps)) {
    console.error(reason);
  }
  console.error(`main.ts: no dossier.json written: ${error.message}`);
  process.exitCode = 1;
}

// Every reason the dossier library would refuse this output, one line each.
// buildDossier itself stops at the first refusal it meets; listing them all
// here means a local run shows everything to fix in one go. This only reads
// directory listings and the first eight bytes of each screenshot.
function refusalReasons(dir: string, caps: DossierCaps): string[] {
  const reasons: string[] = [];
  const count = (n: number): string => n.toLocaleString('en-US');
  const maxGameFiles = caps.game_max_files ?? Infinity;
  const maxGameBytes = caps.game_max_bytes ?? Infinity;
  const maxPathBytes = caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES;
  const maxShots = Math.min(
    caps.screenshots?.max ?? DOSSIER_MAX_IMAGES,
    DOSSIER_MAX_IMAGES,
  );
  const maxShotBytes = Math.min(
    caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES,
    DOSSIER_MAX_BYTES,
  );

  const readDir = (path: string, shown: string): Dirent[] => {
    try {
      return readdirSync(path, { withFileTypes: true });
    } catch {
      reasons.push(`dossier: ${shown} cannot be read`);
      return [];
    }
  };

  // Walk game/ and measure it: entry count, total bytes, index.html's size.
  const gameRoot = join(dir, 'game');
  let entries = 0;
  let totalBytes = 0;
  let indexBytes: number | null = null;
  let indexIsDir = false;
  const walk = (rel: string): void => {
    const shown = rel === '' ? 'game/' : `game/${rel}/`;
    const children = readDir(rel === '' ? gameRoot : join(gameRoot, rel), shown);
    for (const child of children) {
      const relPath = rel === '' ? child.name : `${rel}/${child.name}`;
      const pathBytes = Buffer.byteLength(relPath);
      if (pathBytes > maxPathBytes) {
        reasons.push(
          `dossier cap: game/${relPath} is a path of ${count(pathBytes)} bytes (max ${count(maxPathBytes)})`,
        );
      }
      entries += 1;
      const info = lstatSync(join(gameRoot, relPath));
      if (info.isDirectory()) {
        if (relPath === 'index.html') indexIsDir = true;
        walk(relPath);
      } else if (info.isFile()) {
        totalBytes += info.size;
        if (relPath === 'index.html') indexBytes = info.size;
      } else {
        reasons.push(
          `dossier: game/${relPath} is a symbolic link or special file (game/ holds plain files and directories only)`,
        );
      }
    }
  };
  if (!existsSync(gameRoot) || !lstatSync(gameRoot).isDirectory()) {
    reasons.push('dossier: game/ is missing or is not a directory');
  } else {
    walk('');
  }
  if (entries > maxGameFiles) {
    reasons.push(
      `dossier cap: game/ has ${count(entries)} files and directories (max ${count(maxGameFiles)})`,
    );
  }
  if (totalBytes > maxGameBytes) {
    reasons.push(
      `dossier cap: game/'s files come to ${count(totalBytes)} bytes (max ${count(maxGameBytes)})`,
    );
  }
  if (indexIsDir) {
    reasons.push('dossier: game/index.html is a directory, not the page');
  } else if (indexBytes === null) {
    reasons.push("dossier: game/index.html is missing (the page a browser opens, at game/'s root)");
  } else if (indexBytes > INDEX_HTML_MAX_BYTES) {
    reasons.push(
      `dossier cap: game/index.html is ${count(indexBytes)} bytes (max ${count(INDEX_HTML_MAX_BYTES)})`,
    );
  }

  // Check screenshots/: plain files, 3 to 4 of them, each a whole PNG or JPEG.
  const shotsRoot = join(dir, 'screenshots');
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  let shotNames: string[] = [];
  try {
    shotNames = readdirSync(shotsRoot, { withFileTypes: true })
      .filter((entry) => entry.isFile() && !entry.name.startsWith('.'))
      .map((entry) => entry.name)
      .sort();
  } catch {
    reasons.push(
      'dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)',
    );
  }
  if (shotNames.length === 0) {
    reasons.push('dossier: screenshots/ holds no image (the first by name is the cover)');
  }
  if (shotNames.length > maxShots) {
    reasons.push(
      `dossier cap: screenshots/ has ${count(shotNames.length)} files (max ${count(maxShots)}): ${shotNames.join(', ')}`,
    );
  }
  for (const name of shotNames) {
    const shotPath = join(shotsRoot, name);
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
      reasons.push(
        `dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`,
      );
    }
    const size = lstatSync(shotPath).size;
    if (size > maxShotBytes) {
      reasons.push(
        `dossier cap: screenshots/${name} is ${count(size)} bytes (max ${count(maxShotBytes)})`,
      );
    }
    const head = Buffer.alloc(8);
    const fd = openSync(shotPath, 'r');
    try {
      readSync(fd, head, 0, 8, 0);
    } finally {
      closeSync(fd);
    }
    const isPng = head.equals(pngMagic);
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!isPng && !isJpeg) {
      reasons.push(
        `dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`,
      );
    }
  }
  return reasons;
}
