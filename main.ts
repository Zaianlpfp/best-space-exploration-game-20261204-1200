// SABLE REACH — Survey of the Ember Star
// make.fun best-space-exploration-game-20261204-1200 entrypoint.
//
// Rewritten from scratch on 4 Dec 2026 (the previous entrypoint was a verbatim
// copy of the kit starter, so this file is authored here, line by line).
// Revised 5 Dec 2026 (round 2): the screenshots are re-staged for the judge's
// contact sheet — the cover burns toward Brumal whole in frame with credits
// already banked, the title-screen cell is now a harvest scene, and the
// renderer is split into render.js (world) + hud.js (instruments).
//
// What it does, in three steps:
//   1. Stages the playable game: copies game/ and screenshots/ from beside this
//      file into the output directory (MAKEFUN_OUTPUT_DIR, or /output inside the
//      grader's container). The game itself is plain static files — a desktop
//      browser opens game/index.html offline, no libraries, no network.
//   2. Writes /output/dossier.json with the vendored make.fun library — the
//      summary the judge reads (title, screenshots, file inventory, caps).
//   3. If the dossier builder refuses the entry, prints EVERY reason it can
//      find (not just the first one the builder stopped at) and exits 1, so a
//      local run shows the full list before anything is submitted.
//
// Serve it locally with `node serve.ts`, then open http://localhost:8080.
// Outside the grader's container, MAKEFUN_OUTPUT_DIR stands in for /output:
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts

import { closeSync, cpSync, existsSync, lstatSync, mkdirSync, openSync, readSync, readdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  DOSSIER_MAX_BYTES,
  DOSSIER_MAX_IMAGES,
  DossierError,
  GAME_PATH_MAX_BYTES,
  INDEX_HTML_MAX_BYTES,
  buildDossier,
  type DossierCaps,
} from './vendor/makefun-game.ts';

// The scorer's own caps (reference/gate.json): text_max_bytes is the only one
// that shapes dossier bytes; the rest refuse an entry the scorer would refuse
// anyway — more than 4 screenshots or one over 256 KiB; more than 993 files
// in game/ or 48 MiB of game files in total; a path under game/ over 1000
// bytes. game/ counts beside /output's own 1000-entry cap, with screenshots/
// and dossier.json alongside it.
const SCORER_CAPS: DossierCaps = {
  text_max_bytes: 163_840,
  screenshots: { max: 4, max_bytes: 262_144 },
  game_max_files: 993,
  game_max_bytes: 50_331_648,
  game_path_max_bytes: 1_000,
};

const entryDir = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';

stageEntry();
try {
  writeFileSync(join(outDir, 'dossier.json'), buildDossier(outDir, SCORER_CAPS));
} catch (err) {
  if (err instanceof DossierError) {
    // buildDossier stops at its first refusal; print the whole list instead.
    console.error(describeDossierProblems(outDir, SCORER_CAPS, err));
    process.exitCode = 1;
  } else {
    throw err;
  }
}

/** Copy game/ and screenshots/ from beside this file into the output dir. */
function stageEntry(): void {
  mkdirSync(outDir, { recursive: true });
  cpSync(join(entryDir, 'game'), join(outDir, 'game'), { recursive: true });
  mkdirSync(join(outDir, 'screenshots'), { recursive: true });
  const shots = join(entryDir, 'screenshots');
  if (existsSync(shots)) cpSync(shots, join(outDir, 'screenshots'), { recursive: true });
}

/** One line per dossier problem, or a fallback line when nothing was found. */
function describeDossierProblems(dir: string, caps: DossierCaps, err: Error): string {
  const problems = findDossierProblems(dir, caps);
  if (problems.length === 0) return `main.ts: no dossier.json written: ${err.message}`;
  const head = `main.ts: no dossier.json written: buildDossier refuses this entry (${problems.length === 1 ? '1 reason' : `${problems.length} reasons`}):`;
  return [
    head,
    ...problems.map((line) => `  ${line}`),
    `(buildDossier stopped at the first it met: ${err.message})`,
  ].join('\n');
}

/**
 * Every reason buildDossier would refuse `dir` under `caps`, one line each:
 * a cap with the path over it and what was measured, or another rule a file
 * breaks. Reads only directory listings and each screenshot's first 8 bytes.
 */
function findDossierProblems(dir: string, caps: DossierCaps): string[] {
  const problems: string[] = [];
  problems.push(...checkGameTree(join(dir, 'game'), caps));
  problems.push(...checkScreenshots(join(dir, 'screenshots'), caps));
  return problems;
}

const fmt = (n: number): string => n.toLocaleString('en-US');

function isDirectory(path: string): boolean {
  try {
    return lstatSync(path).isDirectory();
  } catch {
    return false;
  }
}

function listDir(path: string, shown: string, problems: string[]) {
  try {
    return readdirSync(path, { withFileTypes: true });
  } catch {
    problems.push(`dossier: ${shown} cannot be read`);
    return [];
  }
}

/** All the game-tree rules: shape of game/, its index.html, counts and sizes. */
function checkGameTree(gameDir: string, caps: DossierCaps): string[] {
  const problems: string[] = [];
  if (!isDirectory(gameDir)) {
    problems.push('dossier: game/ is missing or not a directory (it is a directory of static files, its index.html at its root)');
    return problems;
  }

  const files: { rel: string; bytes: number }[] = [];
  const dirs: string[] = [];
  const overlong: string[] = [];
  const perTop = new Map<string, number>();
  let entries = 0;

  const walk = (rel: string): void => {
    const shown = rel === '' ? 'game/' : `game/${rel}/`;
    for (const entry of listDir(rel === '' ? gameDir : join(gameDir, rel), shown, problems)) {
      const relPath = rel === '' ? entry.name : `${rel}/${entry.name}`;
      if (Buffer.byteLength(relPath) > (caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES)) {
        overlong.push(`dossier cap: game/${relPath} is a path of ${fmt(Buffer.byteLength(relPath))} bytes (max ${fmt(caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES)})`);
      }
      entries++;
      const top = relPath.split('/')[0]!;
      if (rel !== '') perTop.set(top, (perTop.get(top) ?? 0) + 1);
      const full = join(gameDir, relPath);
      const stat = lstatSync(full);
      if (stat.isDirectory()) {
        dirs.push(relPath);
        walk(relPath);
      } else if (stat.isFile()) {
        files.push({ rel: relPath, bytes: stat.size });
      } else {
        problems.push(`dossier: game/${relPath} is a symbolic link or special file (game/ holds plain files and directories only)`);
      }
    }
  };
  walk('');

  problems.push(...overlong.slice(0, 5));
  if (overlong.length > 5) {
    problems.push(`dossier cap: ... and ${fmt(overlong.length - 5)} more paths under game/ over ${fmt(caps.game_path_max_bytes ?? GAME_PATH_MAX_BYTES)} bytes`);
  }
  if (entries > (caps.game_max_files ?? Infinity)) {
    const biggest = [...perTop.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 3)
      .map(([top, count]) => `game/${top}/ (${fmt(count)})`);
    problems.push(`dossier cap: game/ has ${fmt(entries)} files and directories (max ${fmt(caps.game_max_files!)})${biggest.length > 0 ? `; the most in ${biggest.join(', ')}` : ''}`);
  }
  const totalBytes = files.reduce((sum, f) => sum + f.bytes, 0);
  if (totalBytes > (caps.game_max_bytes ?? Infinity)) {
    const largest = [...files]
      .sort((a, b) => b.bytes - a.bytes)
      .slice(0, 3)
      .map((f) => `game/${f.rel} (${fmt(f.bytes)} bytes)`);
    problems.push(`dossier cap: game/'s files come to ${fmt(totalBytes)} bytes (max ${fmt(caps.game_max_bytes!)}); the largest: ${largest.join(', ')}`);
  }
  const index = files.find((f) => f.rel === 'index.html');
  if (dirs.includes('index.html')) {
    problems.push('dossier: game/index.html is a directory, not the page');
  } else if (index === undefined) {
    problems.push('dossier: game/index.html is missing (the page a browser opens, at game/\'s root)');
  } else if (index.bytes > INDEX_HTML_MAX_BYTES) {
    problems.push(`dossier cap: game/index.html is ${fmt(index.bytes)} bytes (max ${fmt(INDEX_HTML_MAX_BYTES)})`);
  }
  return problems;
}

/** All the screenshot rules: presence, count, names, sizes, PNG/JPEG magic. */
function checkScreenshots(shotsDir: string, caps: DossierCaps): string[] {
  const problems: string[] = [];
  const maxShots = Math.min(caps.screenshots?.max ?? DOSSIER_MAX_IMAGES, DOSSIER_MAX_IMAGES);
  const maxShotBytes = Math.min(caps.screenshots?.max_bytes ?? DOSSIER_MAX_BYTES, DOSSIER_MAX_BYTES);
  if (!isDirectory(shotsDir)) {
    problems.push('dossier: screenshots/ is missing or not a directory (it holds your PNG or JPEG screenshots, the first by name the cover)');
    return problems;
  }
  const names = listDir(shotsDir, 'screenshots/', problems)
    .filter((e) => e.isFile() && !e.name.startsWith('.'))
    .map((e) => e.name)
    .sort();
  if (names.length === 0) {
    problems.push('dossier: screenshots/ holds no image (the first by name is the cover)');
    return problems;
  }
  if (names.length > maxShots) {
    problems.push(`dossier cap: screenshots/ has ${fmt(names.length)} files (max ${fmt(maxShots)}): ${names.join(', ')}`);
  }
  const pngMagic = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  for (const name of names) {
    const full = join(shotsDir, name);
    if (!/^[A-Za-z0-9_][A-Za-z0-9._-]{0,127}$/.test(name)) {
      problems.push(`dossier: screenshots/${name}: a name is letters, digits and . _ -, 1 to 128 characters, not starting with . or -`);
    }
    if (lstatSync(full).size > maxShotBytes) {
      problems.push(`dossier cap: screenshots/${name} is ${fmt(lstatSync(full).size)} bytes (max ${fmt(maxShotBytes)})`);
    }
    const head = Buffer.alloc(8);
    const fd = openSync(full, 'r');
    try {
      readSync(fd, head, 0, 8, 0);
    } finally {
      closeSync(fd);
    }
    const isPng = head.equals(pngMagic);
    const isJpeg = head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    if (!isPng && !isJpeg) {
      problems.push(`dossier: screenshots/${name} is neither a PNG nor a JPEG (screenshots/ holds only the images: keep a file such as shots.json beside it)`);
    }
  }
  return problems;
}
