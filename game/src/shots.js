// The screenshot scenes behind ?shot=start|play|end. Each one generates a real island from the seed
// and then plays the rules forward — the crumble front runs, a bay gets eaten, anchors are set and
// hold it, a bridge is built out over the void — so the picture is the game itself, not a mock-up.
import {
  GEM_GOAL, ISLAND_CENTER_X, ISLAND_CENTER_Z, ROUND_SECONDS,
} from './config.js';
import { ANCHOR, DIRT, GEM_ORE, LEAVES, SAND, STONE, WOOD } from './blocks.js';
import { MODE_LOST, MODE_PLAY, MODE_TITLE } from './game.js';

function quietly(game, fn) {
  const audio = game.audio;
  game.audio = null;
  fn();
  game.audio = audio;
}

/** Run the crumble front forward without the player. */
function fastForward(game, seconds, step = 0.1) {
  quietly(game, () => {
    for (let t = 0; t < seconds; t += step) {
      game.run.elapsed += step;
      game.crumble.update(step, Math.min(1, game.run.elapsed / ROUND_SECONDS));
    }
  });
}

/** Take a whole column out to the void, as a long round's crumble front eventually does. */
function severColumn(game, x, z) {
  const bottom = game.world.bottomSolidY(x, z);
  const top = game.world.topSolidY(x, z);
  if (bottom < 0 || top < 0) return;
  for (let y = bottom; y <= top; y += 1) {
    const id = game.world.get(x, y, z);
    if (id === ANCHOR) continue;
    game.world.set(x, y, z, 0);
    if (Math.random() < 0.12) game.crumble.spawnFalling(x, y, z, id);
  }
}

/** Tear a whole arc of the rim out, leaving scalloped cliffs and pillars like a long round does. */
function tearArc(game, bearing, halfSpan, density) {
  quietly(game, () => {
    for (let angle = bearing - halfSpan; angle <= bearing + halfSpan; angle += 0.03) {
      const rim = game.crumble.findRimColumn(angle);
      if (!rim) continue;
      if (Math.random() < density) {
        severColumn(game, rim.x, rim.z);
      } else {
        const bites = 1 + Math.floor(Math.random() * 3);
        for (let i = 0; i < bites; i += 1) {
          const id = game.world.get(rim.x, rim.top - i, rim.z);
          if (id !== 0) {
            game.world.set(rim.x, rim.top - i, rim.z, 0);
            if (Math.random() < 0.5) game.crumble.spawnFalling(rim.x, rim.top - i, rim.z, id);
          }
        }
      }
    }
  });
}

/** Bite a wide bay out of the rim on one bearing, the way a long round leaves it. */
function carveBay(game, bearing, columns) {
  quietly(game, () => {
    for (let i = 0; i < columns; i += 1) {
      const angle = bearing + ((i / columns) - 0.5) * 0.6;
      for (let bite = 0; bite < 2; bite += 1) {
        const rim = game.crumble.findRimColumn(angle + (Math.random() - 0.5) * 0.06);
        if (!rim) continue;
        game.crumble.dropColumn(rim.x, rim.z);
        severColumn(game, rim.x, rim.z);
      }
    }
  });
}

/** Put an anchor block down for real: the crumble system will shield it and regrow around it. */
function setAnchor(game, x, y, z) {
  game.world.set(x, y, z, ANCHOR);
  game.crumble.addAnchor(x, y, z);
}

function rimAt(game, bearing) {
  return game.crumble.findRimColumn(bearing);
}

function place(game, x, y, z, id) {
  game.world.set(x, y, z, id);
}

/** A two-wide stone bridge with a dirt footpath, walked out past the old edge. */
function buildBridge(game, bearing, length) {
  const rim = rimAt(game, bearing);
  if (!rim) return null;
  const cos = Math.cos(bearing);
  const sin = Math.sin(bearing);
  // One sideways step, so the bridge is two blocks wide.
  const sideX = Math.round(-sin);
  const sideZ = Math.round(cos);
  for (let step = 1; step <= length; step += 1) {
    for (let w = 0; w < 2; w += 1) {
      const x = Math.round(ISLAND_CENTER_X + cos * (rim.r + step)) + sideX * w;
      const z = Math.round(ISLAND_CENTER_Z + sin * (rim.r + step)) + sideZ * w;
      place(game, x, rim.top, z, STONE);
      if (step % 3 === 0) place(game, x, rim.top + 1, z, w === 0 ? WOOD : LEAVES);
    }
  }
  const endX = Math.round(ISLAND_CENTER_X + cos * (rim.r + length)) + sideX;
  const endZ = Math.round(ISLAND_CENTER_Z + sin * (rim.r + length)) + sideZ;
  place(game, endX, rim.top + 1, endZ, ANCHOR);
  game.crumble.addAnchor(endX, rim.top + 1, endZ);
  return { x: endX, y: rim.top + 1, z: endZ, top: rim.top };
}

function seedGems(game, count) {
  // Real gem ore in the world, so the HUD's number matches what can be dug.
  let placed = 0;
  for (let i = 0; i < 400 && placed < count; i += 1) {
    const x = 20 + Math.floor(Math.random() * 56);
    const z = 20 + Math.floor(Math.random() * 56);
    const top = game.world.topSolidY(x, z);
    if (top < 12) continue;
    if (game.world.get(x, top, z) === GEM_ORE) continue;
    if (Math.random() < 0.3) {
      game.world.set(x, top - 3, z, GEM_ORE);
      placed += 1;
    }
  }
}

function refresh(game, renderer, effects) {
  renderer.rebuildChunks(game.world, Infinity);
  effects.syncFalling(game.crumble.falling);
}

function spreadHud(game, gems, lives, clock) {
  game.run.gems = gems;
  game.run.lives = lives;
  game.run.elapsed = ROUND_SECONDS - clock;
  game.run.timeLeft = clock;
  game.run.goalReached = gems >= GEM_GOAL;
  game.run.inventory = { dirt: 24, stone: 18, sand: 6, wood: 9, leaves: 12, anchor: 2 };
  game.crumble.rimNow = game.crumble.measureRim();
}

export function stageShot(name, { game, renderer, hud, ui, effects, params }) {
  const view = params.get('view') ?? '';
  game.reset(game.seed);
  game.setMode(MODE_TITLE);
  hud.setMode(MODE_TITLE);
  ui.setMode(MODE_TITLE, game);
  game.run.aim = null;
  game.run.mining = null;

  if (name === 'start' || (name !== 'play' && name !== 'end')) {
    // Title: a slightly chewed island, a held bay, and the camera drifting over the void.
    fastForward(game, 55);
    carveBay(game, 2.4, 8);
    seedGems(game, 6);
    const anchorSpot = rimAt(game, 2.9);
    if (anchorSpot) {
      setAnchor(game, anchorSpot.x, anchorSpot.top + 1, anchorSpot.z);
      for (let i = 0; i < 26; i += 1) game.crumble.regrowFromAnchors();
    }
    buildBridge(game, 2.5, 7);
    spreadHud(game, 4, 3, 118);
    refresh(game, renderer, effects);
    hud.toastTimer = 0;
    hud.toast.classList.remove('show');
    quietly(game, () => {
      for (let i = 0; i < 3; i += 1) {
        const rim = rimAt(game, 1.4 + i * 0.5);
        if (rim) effects.burstBlock(rim.x, rim.top, rim.z, STONE, 14, 3);
      }
    });
    game.shot = {
      mode: 'cinematic',
      position: { x: ISLAND_CENTER_X + 40, y: 34, z: ISLAND_CENTER_Z + 50 },
      target: { x: ISLAND_CENTER_X, y: 19, z: ISLAND_CENTER_Z },
    };
    return;
  }

  if (name === 'end') {
    // The fall that ends the run: no lives, a bay chewed right through the middle, void below.
    fastForward(game, 92);
    carveBay(game, 1.1, 14);
    carveBay(game, 3.9, 10);
    spreadHud(game, 8, 0, 41);
    game.run.timeLeft = 0;
    game.run.blocksMined = 61;
    game.run.blocksPlaced = 34;
    seedGems(game, 8);
    refresh(game, renderer, effects);
    harnessFallCamera(game);
    game.run.loseReason = 'You stepped off the last block of a crumbling rim. The isle keeps its gems.';
    game.setMode(MODE_LOST);
    hud.setMode(MODE_LOST);
    ui.setMode(MODE_LOST, game);
    return;
  }

  // name === 'play'
  game.setMode(MODE_PLAY);
  hud.setMode(MODE_PLAY);
  ui.setMode(MODE_PLAY, game);
  game.inputLocked = false;

  if (view === 'build') {
    stageBuildShot(game, renderer, effects);
  } else {
    stageCrumbleShot(game, renderer, effects);
  }
  spreadHud(game, view === 'build' ? 8 : 7, view === 'build' ? 3 : 2, view === 'build' ? 64 : 58);
  game.inputLocked = true;
  hud.toastTimer = 0;
  hud.toast.classList.remove('show');
}

function stageCrumbleShot(game, renderer, effects) {
  const bearing = 0.85;
  fastForward(game, 92);
  // Tear a long arc out of the camera-side rim: bite after bite, some columns gone entirely.
  tearArc(game, bearing, 0.85, 0.35);
  carveBay(game, bearing + 0.2, 5);
  // Anchors hold the landward shoulders of the bay and pull some of the old edge back out.
  for (const offset of [-0.78, 0.68]) {
    const rim = rimAt(game, bearing + offset);
    if (rim) setAnchor(game, rim.x, rim.top + 1, rim.z);
  }
  quietly(game, () => {
    for (let i = 0; i < 46; i += 1) game.crumble.regrowFromAnchors();
  });
  const bridge = buildBridge(game, bearing + 0.06, 10);
  seedGems(game, 7);
  refresh(game, renderer, effects);

  // Blocks caught mid-fall over the drop, plus dust where the rim just let go.
  quietly(game, () => {
    for (let i = 0; i < 6; i += 1) game.crumble.update(0.09, 0.7);
    // Blocks caught in the air below the torn rim, silhouetted against the void.
    for (let i = 0; i < 12; i += 1) {
      const angle = bearing + (Math.random() - 0.5) * 0.9;
      const radius = 26 + Math.random() * 16;
      const x = Math.round(ISLAND_CENTER_X + Math.cos(angle) * radius);
      const z = Math.round(ISLAND_CENTER_Z + Math.sin(angle) * radius);
      const y = 4 + Math.random() * 15;
      game.crumble.spawnFalling(x, y, z, i % 3 === 0 ? SAND : i % 2 ? STONE : DIRT);
      effects.burstBlock(x, y + 1, z, i % 2 ? STONE : DIRT, 5, 1.2);
    }
    for (let i = 0; i < 8; i += 1) {
      const rim = rimAt(game, bearing + (Math.random() - 0.5) * 1.3);
      if (rim) effects.burstBlock(rim.x, rim.top - 1, rim.z, i % 2 ? STONE : DIRT, 16, 4.2);
    }
    if (bridge) effects.sparkle(bridge.x, bridge.y, bridge.z);
    effects.syncFalling(game.crumble.falling);
  });
  game.run.aim = null;
  game.inputLocked = true;
  game.shot = {
    mode: 'cinematic',
    position: { x: ISLAND_CENTER_X + Math.cos(bearing) * 58, y: 28, z: ISLAND_CENTER_Z + Math.sin(bearing) * 58 },
    target: { x: ISLAND_CENTER_X + Math.cos(bearing) * 12, y: 16, z: ISLAND_CENTER_Z + Math.sin(bearing) * 12 },
  };
}

function stageBuildShot(game, renderer, effects) {
  const bearing = 5.5;
  fastForward(game, 62);
  carveBay(game, bearing + 0.35, 4);
  const rim = rimAt(game, bearing);
  if (!rim) return;
  // A small platform out over the void, with an anchor at its far corner.
  const cos = Math.cos(bearing);
  const sin = Math.sin(bearing);
  for (let step = 0; step <= 7; step += 1) {
    for (let w = -1; w <= 1; w += 1) {
      const x = Math.round(ISLAND_CENTER_X + cos * (rim.r + step)) + Math.round(-sin) * w;
      const z = Math.round(ISLAND_CENTER_Z + sin * (rim.r + step)) + Math.round(cos) * w;
      place(game, x, rim.top, z, Math.abs(w) === 1 ? STONE : DIRT);
    }
  }
  const ax = Math.round(ISLAND_CENTER_X + cos * (rim.r + 7)) + Math.round(-sin);
  const az = Math.round(ISLAND_CENTER_Z + sin * (rim.r + 7)) + Math.round(cos);
  setAnchor(game, ax, rim.top + 1, az);
  quietly(game, () => {
    for (let i = 0; i < 22; i += 1) game.crumble.regrowFromAnchors();
    for (let i = 0; i < 4; i += 1) game.crumble.update(0.1, 0.45);
  });
  seedGems(game, 5);
  refresh(game, renderer, effects);

  // The player stands on the platform's inner edge, looking out along it, mining the next block.
  const standX = Math.round(ISLAND_CENTER_X + cos * (rim.r - 1));
  const standZ = Math.round(ISLAND_CENTER_Z + sin * (rim.r - 1));
  const standTop = game.world.topSolidY(standX, standZ);
  game.player.respawn({ x: standX + 0.5, y: Math.max(rim.top + 1, standTop + 1), z: standZ + 0.5 });
  game.player.yaw = Math.atan2(-cos, -sin) + 0.5;
  game.player.pitch = -0.5;
  game.player.onGround = true;
  game.inputLocked = true;

  const ahead = { x: Math.round(ISLAND_CENTER_X + cos * (rim.r + 4)), z: Math.round(ISLAND_CENTER_Z + sin * (rim.r + 4)) };
  game.run.aim = { x: ahead.x, y: rim.top, z: ahead.z, normal: { x: 0, y: 1, z: 0 }, distance: 3 };
  game.run.mining = { x: ahead.x, y: rim.top, z: ahead.z, normal: { x: 0, y: 1, z: 0 }, progress: 0.88 };
  game.shot = null;
  effects.syncFalling(game.crumble.falling);
  quietly(game, () => {
    effects.burst(ahead.x + 0.5, rim.top + 1.1, ahead.z + 0.5, '#9aa0aa', { count: 10, speed: 1.6, life: 0.7 });
    effects.sparkle(ax, rim.top + 1, az);
  });
}

function harnessFallCamera(game) {
  game.shot = {
    mode: 'cinematic',
    position: { x: ISLAND_CENTER_X + 44, y: 19, z: ISLAND_CENTER_Z + 36 },
    target: { x: ISLAND_CENTER_X + 2, y: 21, z: ISLAND_CENTER_Z + 2 },
  };
}
