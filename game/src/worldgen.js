// The floating island: a wobbled disc of grass, dirt, stone and deeprock hanging in the void, with
// gem pockets and anchor veins buried deep and a few driftwood trees on top. Deterministic from a
// seed so a ?seed=N screenshot always shows the same island.
import {
  ISLAND_CENTER_X, ISLAND_CENTER_Z, ISLAND_RADIUS, WORLD_X, WORLD_Y, WORLD_Z,
} from './config.js';
import {
  AIR, ANCHOR, DEEPROCK, DIRT, GEM_ORE, GRASS, LEAVES, SAND, STONE, WOOD,
} from './blocks.js';

/** Integer hash noise in [0,1), the cheap kind the island's silhouette needs. */
function hashNoise(x, z, seed) {
  let h = Math.imul(x | 0, 374761393) ^ Math.imul(z | 0, 668265263) ^ Math.imul(seed | 0, 1442695041);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

function smooth(t) {
  return t * t * (3 - 2 * t);
}

function valueNoise(x, z, seed) {
  const x0 = Math.floor(x);
  const z0 = Math.floor(z);
  const fx = smooth(x - x0);
  const fz = smooth(z - z0);
  const a = hashNoise(x0, z0, seed);
  const b = hashNoise(x0 + 1, z0, seed);
  const c = hashNoise(x0, z0 + 1, seed);
  const d = hashNoise(x0 + 1, z0 + 1, seed);
  return (a + (b - a) * fx) * (1 - fz) + (c + (d - c) * fx) * fz;
}

/** Two octaves is enough for an island this size and keeps generation instant. */
function fbm(x, z, seed) {
  return valueNoise(x, z, seed) * 0.65 + valueNoise(x * 2.17, z * 2.17, seed + 91) * 0.35;
}

/**
 * Build the starting island. Returns the voxel array plus what the crumble system and HUD need to
 * know about it: the original shape (for anchor regrowth), the gem count and a safe spawn.
 */
export function generateIsland(seed) {
  const blocks = new Uint8Array(WORLD_X * WORLD_Y * WORLD_Z);
  const index = (x, y, z) => x + z * WORLD_X + y * WORLD_X * WORLD_Z;
  const inside = (x, z) => x >= 0 && z >= 0 && x < WORLD_X && z < WORLD_Z;
  const set = (x, y, z, id) => {
    if (!inside(x, z) || y < 0 || y >= WORLD_Y) return;
    blocks[index(x, y, z)] = id;
  };
  const get = (x, y, z) => (inside(x, z) && y >= 0 && y < WORLD_Y ? blocks[index(x, y, z)] : AIR);

  const heights = new Int16Array(WORLD_X * WORLD_Z).fill(-1);
  const bottoms = new Int16Array(WORLD_X * WORLD_Z).fill(-1);

  for (let z = 0; z < WORLD_Z; z += 1) {
    for (let x = 0; x < WORLD_X; x += 1) {
      const dx = x - ISLAND_CENTER_X;
      const dz = z - ISLAND_CENTER_Z;
      const d = Math.hypot(dx, dz);
      const angle = Math.atan2(dz, dx);
      // Wobble the rim by angle so the island is a torn coastline, not a coin.
      const shore = fbm(Math.cos(angle) * 2.6 + 8, Math.sin(angle) * 2.6 + 8, seed + 31) - 0.5;
      const radius = ISLAND_RADIUS + shore * 7 + (fbm(x * 0.06, z * 0.06, seed + 5) - 0.5) * 3;
      if (d > radius) continue;

      const t = 1 - d / radius;
      const crumple = fbm(x * 0.13, z * 0.13, seed + 17);
      // A rolling top with knolls, so the surface is not a set of concentric terraces.
      const knolls = Math.pow(fbm(x * 0.2 + 11, z * 0.2 + 4, seed + 51), 1.6);
      let top = Math.floor(16 + 10 * Math.pow(t, 1.15) + crumple * 4 + knolls * 7);
      if (d > radius - 2.2) top -= 1;
      const thickness = 6 + Math.floor(11 * Math.pow(t, 1.5));
      const bottom = Math.max(3, top - thickness);

      heights[x + z * WORLD_X] = top;
      bottoms[x + z * WORLD_X] = bottom;

      const beach = top <= 17;
      for (let y = bottom; y <= top; y += 1) {
        let id = STONE;
        if (y === top) id = beach ? SAND : GRASS;
        else if (y > top - 3) id = beach ? SAND : DIRT;
        else if (y <= bottom + 1) id = DEEPROCK;
        set(x, y, z, id);
      }
    }
  }

  // Deep gem pockets: 40 small clusters, all of them under stone so they must be dug out.
  let gemsPlaced = 0;
  for (let i = 0; i < 240 && gemsPlaced < 40; i += 1) {
    const angle = hashNoise(i, 3, seed + 71) * Math.PI * 2;
    const dist = 3 + hashNoise(i, 9, seed + 12) * 22;
    const x = Math.floor(ISLAND_CENTER_X + Math.cos(angle) * dist);
    const z = Math.floor(ISLAND_CENTER_Z + Math.sin(angle) * dist);
    const col = x + z * WORLD_X;
    if (!inside(x, z) || heights[col] < 0) continue;
    const top = heights[col];
    const bottom = bottoms[col];
    const y = bottom + 2 + Math.floor(hashNoise(i, 17, seed) * Math.max(1, top - bottom - 5));
    if (get(x, y, z) !== STONE) continue;
    set(x, y, z, GEM_ORE);
    gemsPlaced += 1;
    for (const [ox, oy, oz] of [[1, 0, 0], [0, 1, 0], [0, 0, 1], [-1, 0, 0], [0, -1, 0]]) {
      if (hashNoise(i + ox * 13 + oy * 7, oz + 5, seed + 44) > 0.45 && get(x + ox, y + oy, z + oz) === STONE) set(x + ox, y + oy, z + oz, GEM_ORE);
    }
  }

  // Anchor veins: the only source of the blocks that hold ground together, and they only exist deep.
  let anchorsPlaced = 0;
  for (let i = 0; i < 200 && anchorsPlaced < 12; i += 1) {
    const angle = hashNoise(i, 21, seed + 3) * Math.PI * 2;
    const dist = 4 + hashNoise(i, 27, seed + 8) * 18;
    const x = Math.floor(ISLAND_CENTER_X + Math.cos(angle) * dist);
    const z = Math.floor(ISLAND_CENTER_Z + Math.sin(angle) * dist);
    const col = x + z * WORLD_X;
    if (!inside(x, z) || heights[col] < 0) continue;
    const top = heights[col];
    const bottom = bottoms[col];
    const y = bottom + 2 + Math.floor(hashNoise(i, 5, seed + 19) * Math.max(1, top - bottom - 7));
    if (get(x, y, z) !== STONE) continue;
    set(x, y, z, ANCHOR);
    if (hashNoise(i, 33, seed) > 0.45) set(x + 1, y, z, ANCHOR);
    anchorsPlaced += 1;
  }

  // Driftwood trees on the grass, spaced out so the top reads as a wood, not a forest.
  const trees = [];
  for (let i = 0; i < 400 && trees.length < 16; i += 1) {
    const angle = hashNoise(i, 41, seed + 23) * Math.PI * 2;
    const dist = hashNoise(i, 47, seed + 29) * ISLAND_RADIUS * 0.72;
    const x = Math.floor(ISLAND_CENTER_X + Math.cos(angle) * dist);
    const z = Math.floor(ISLAND_CENTER_Z + Math.sin(angle) * dist);
    if (!inside(x, z)) continue;
    const col = x + z * WORLD_X;
    if (heights[col] < 0 || get(x, heights[col], z) !== GRASS) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.z - z) < 6)) continue;
    const y = heights[col] + 1;
    const trunk = 4 + Math.floor(hashNoise(i, 53, seed) * 3);
    for (let h = 0; h < trunk; h += 1) set(x, y + h, z, WOOD);
    const crown = y + trunk - 1;
    for (let dy = -1; dy <= 2; dy += 1) {
      const radius = dy <= 0 ? 2 : dy === 1 ? 2 : 1;
      for (let dz = -radius; dz <= radius; dz += 1) {
        for (let dx = -radius; dx <= radius; dx += 1) {
          if (Math.abs(dx) === radius && Math.abs(dz) === radius && dy !== 1) continue;
          if (dy === 2 && Math.abs(dx) + Math.abs(dz) > 1) continue;
          if (get(x + dx, crown + dy, z + dz) === AIR) set(x + dx, crown + dy, z + dz, LEAVES);
        }
      }
    }
    set(x, crown + 3, z, LEAVES);
    trees.push({ x, z });
  }

  // A stone spine near the middle, so the island has a landmark to navigate by.
  for (let i = 0; i < 7; i += 1) {
    const x = ISLAND_CENTER_X + Math.round(Math.cos(i * 0.9) * (3 + i * 0.6));
    const z = ISLAND_CENTER_Z + Math.round(Math.sin(i * 0.9) * (3 + i * 0.6));
    const col = x + z * WORLD_X;
    if (heights[col] < 0) continue;
    const base = heights[col] + 1;
    const h = 3 + Math.floor(hashNoise(i, 61, seed) * 4);
    for (let y = 0; y < h; y += 1) set(x, base + y, z, y === h - 1 ? DEEPROCK : STONE);
    heights[col] = base + h - 1;
  }

  let solidCount = 0;
  let gemBlocks = 0;
  for (let i = 0; i < blocks.length; i += 1) {
    if (blocks[i] !== AIR) solidCount += 1;
    if (blocks[i] === GEM_ORE) gemBlocks += 1;
  }

  const original = blocks.slice();
  const spawnX = ISLAND_CENTER_X + 0.5;
  const spawnZ = ISLAND_CENTER_Z + 0.5;
  let spawnY = 0;
  for (let y = WORLD_Y - 1; y >= 0; y -= 1) {
    if (get(ISLAND_CENTER_X, y, ISLAND_CENTER_Z) !== AIR) {
      spawnY = y + 1;
      break;
    }
  }

  return { blocks, original, heights, solidCount, gemBlocks, spawn: { x: spawnX, y: spawnY, z: spawnZ } };
}
