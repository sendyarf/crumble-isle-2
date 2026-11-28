// Boot and the one loop: build the renderer, game, HUD and input, then run fixed 1/60 s steps and
// paint. The title orbits the island behind its card; play is first person; the endings freeze the
// last frame under their panels.
//
// ?seed=N fixes the island. ?shot=start|play|end (&seed=N, &view=build) stages a screenshot scene,
// paints a few frames and sets window.__shotReady.
import { BEST_KEY, ISLAND_CENTER_X, ISLAND_CENTER_Z, STEP } from './config.js';
import { AudioEngine } from './audio.js';
import { Effects } from './effects.js';
import { Game, MODE_LOST, MODE_PAUSED, MODE_PLAY, MODE_TITLE, MODE_WON } from './game.js';
import { Hud } from './hud.js';
import { Input } from './input.js';
import { Renderer } from './renderer.js';
import { Ui } from './ui.js';
import { stageShot } from './shots.js';

const params = new URLSearchParams(window.location.search);
const shotName = params.get('shot');
const seedParam = Number.parseInt(params.get('seed') ?? '', 10);
const seed = Number.isInteger(seedParam) ? seedParam : Math.floor(Math.random() * 1000000);

const canvas = document.getElementById('game');
const renderer = new Renderer(canvas);
const effects = new Effects(renderer.scene, renderer.atlasTexture);
const audio = new AudioEngine();
const game = new Game(seed, { effects, audio });
const hud = new Hud(renderer.atlasCanvas);
const input = new Input(canvas);

const ui = new Ui({
  start: () => startRound(false),
  resume: () => resumeRound(),
  restart: () => startRound(true),
  mute: () => toggleMute(),
});

let best = readBest();
ui.setBest(best);
hud.pickHandler = (index) => setSlot(index);
game.gameMessage = (text) => hud.showToast(text);
game.onHurt = () => hud.flashHurt();
game.onEnd = (won) => {
  hud.setMode(game.mode);
  if (won) {
    const score = game.run.score || 0;
    if (score > best) {
      best = score;
      ui.setBest(best);
      try {
        window.localStorage.setItem(BEST_KEY, String(best));
      } catch {
        // Private mode: the best score lasts this visit.
      }
    }
  }
  ui.setMode(won ? MODE_WON : MODE_LOST, game);
  input.releaseLock();
};

input.onUnlock = () => {
  if (game.mode === MODE_PLAY) pauseRound();
};

function readBest() {
  try {
    return Number.parseInt(window.localStorage.getItem(BEST_KEY) ?? '0', 10) || 0;
  } catch {
    return 0;
  }
}

function setSlot(index) {
  const count = 6;
  game.run.slot = ((index % count) + count) % count;
  audio.ui();
}

function toggleMute() {
  audio.ensure();
  const muted = audio.toggleMute();
  hud.showToast(muted ? 'Sound muted' : 'Sound on');
  if (!muted) audio.ui();
}

function startRound(newIsle) {
  audio.ensure();
  if (newIsle) game.reset(Math.floor(Math.random() * 1000000));
  renderer.rebuildChunks(game.world, Infinity);
  effects.clear();
  game.setMode(MODE_PLAY);
  game.player.yaw = 0;
  game.player.pitch = -0.08;
  input.yaw = 0;
  input.pitch = -0.08;
  input.mineHeld = false;
  input.placeHeld = false;
  game.run.mining = null;
  game.run.fellThisFrame = false;
  ui.setMode(MODE_PLAY, game);
  hud.setMode(MODE_PLAY);
  input.requestLock();
}

function pauseRound() {
  if (game.mode !== MODE_PLAY) return;
  game.setMode(MODE_PAUSED);
  hud.setMode(MODE_PAUSED);
  ui.setMode(MODE_PAUSED, game);
  input.releaseLock();
}

function resumeRound() {
  if (game.mode !== MODE_PAUSED) return;
  game.setMode(MODE_PLAY);
  hud.setMode(MODE_PLAY);
  ui.setMode(MODE_PLAY, game);
  input.requestLock();
}

function orbitCamera(now) {
  const t = now * 0.00009;
  const distance = 92;
  const height = 42;
  renderer.setCinematicCamera(
    { x: ISLAND_CENTER_X + Math.cos(t) * distance, y: height, z: ISLAND_CENTER_Z + Math.sin(t) * distance },
    { x: ISLAND_CENTER_X, y: 20, z: ISLAND_CENTER_Z },
  );
}

let accumulator = 0;
let last = performance.now();

function frame(now) {
  requestAnimationFrame(frame);
  const dt = Math.min((now - last) / 1000, 0.2);
  last = now;

  const actions = input.takeActions();
  if (actions.mute) toggleMute();
  if (actions.pause) {
    if (game.mode === MODE_PLAY) pauseRound();
    else if (game.mode === MODE_PAUSED) resumeRound();
  }
  if (actions.restart && game.mode !== MODE_PLAY) startRound(true);
  if (actions.confirm) {
    if (game.mode === MODE_TITLE) startRound(false);
    else if (game.mode === MODE_PAUSED) resumeRound();
    else if (game.mode === MODE_WON || game.mode === MODE_LOST) startRound(true);
  }

  for (const slot of input.takeSlotPicks()) setSlot(slot);
  const wheel = input.takeWheel();
  if (wheel !== 0 && game.mode === MODE_PLAY) setSlot(game.run.slot + wheel);

  if (game.mode === MODE_PLAY) {
    accumulator += dt;
    let steps = 0;
    while (accumulator >= STEP && steps < 8) {
      game.update(STEP, input);
      accumulator -= STEP;
      steps += 1;
    }
    renderer.rebuildChunks(game.world, 3);
    const shake = game.run.shake;
    const shakeX = shake > 0 ? Math.sin(game.run.shakeTime * 47) * shake : 0;
    const shakeY = shake > 0 ? Math.cos(game.run.shakeTime * 61) * shake * 0.7 : 0;
    if (game.shot && game.shot.mode === 'cinematic') {
      renderer.setCinematicCamera(game.shot.position, game.shot.target);
    } else {
      renderer.applyCamera(game.player, shakeX, shakeY);
    }
    const target = game.run.aim;
    renderer.showHighlight(game.mode === MODE_PLAY ? target : null);
    const mining = game.run.mining;
    if (mining && mining.progress > 0.03 && target) {
      renderer.showCrack(mining.x, mining.y, mining.z, mining.normal, mining.progress);
    } else {
      renderer.hideCrack();
    }
  } else {
    accumulator = 0;
    if (game.mode === MODE_TITLE) orbitCamera(now);
    else if (game.shot && game.shot.mode === 'cinematic') renderer.setCinematicCamera(game.shot.position, game.shot.target);
    renderer.showHighlight(null);
    renderer.hideCrack();
  }

  hud.update(game, dt);
  renderer.draw();
}

window.addEventListener('resize', () => renderer.resize());
canvas.addEventListener('click', () => {
  if (game.mode === MODE_PLAY) input.requestLock();
  else if (game.mode === MODE_TITLE) startRound(false);
});
document.addEventListener('visibilitychange', () => {
  if (document.hidden && game.mode === MODE_PLAY) pauseRound();
});

if (shotName) {
  stageShot(shotName, { game, renderer, hud, ui, effects, params });
  let painted = 0;
  const paint = () => {
    requestAnimationFrame(paint);
    const target = game.run.aim;
    renderer.showHighlight(game.mode === MODE_PLAY ? target : null);
    const mining = game.run.mining;
    if (mining && mining.progress > 0.03 && target) renderer.showCrack(mining.x, mining.y, mining.z, mining.normal, mining.progress);
    hud.update(game, 1 / 60);
    if (game.shot && game.shot.mode === 'cinematic') renderer.setCinematicCamera(game.shot.position, game.shot.target);
    else renderer.applyCamera(game.player, 0, 0);
    renderer.draw();
    painted += 1;
    if (painted === 3) window.__shotReady = true;
  };
  requestAnimationFrame(paint);
} else {
  ui.setMode(MODE_TITLE, game);
  hud.setMode(MODE_TITLE);
  requestAnimationFrame(frame);
}
