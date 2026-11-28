// Crumble Isle's hand-in: copies the static game and its screenshots to the output directory and
// writes dossier.json with make.fun's own library, under the caps the scorer applies. The game is
// game/ only (no build step, no network request); run it locally with `node serve.ts`.
//
//   mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
import { cpSync, existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildDossier } from './vendor/makefun-game.ts';

const here = fileURLToPath(new URL('.', import.meta.url));
const outDir = process.env.MAKEFUN_OUTPUT_DIR ?? '/output';
const screenshotsDir = join(here, 'screenshots');

mkdirSync(outDir, { recursive: true });
cpSync(join(here, 'game'), join(outDir, 'game'), { recursive: true });
mkdirSync(join(outDir, 'screenshots'), { recursive: true });
if (existsSync(screenshotsDir)) cpSync(screenshotsDir, join(outDir, 'screenshots'), { recursive: true });

// The scorer's caps: 160 KiB of source text in the dossier, up to 4 screenshots of 256 KiB each,
// 993 files and 48 MiB of game/, and paths under game/ no longer than 1000 bytes.
const dossier = buildDossier(outDir, {
  text_max_bytes: 163840,
  screenshots: { max: 4, max_bytes: 262144 },
  game_max_files: 993,
  game_max_bytes: 50331648,
  game_path_max_bytes: 1000,
});
writeFileSync(join(outDir, 'dossier.json'), dossier);
console.log(`wrote ${join(outDir, 'dossier.json')} (${(dossier.length / 1024).toFixed(1)} KiB)`);
