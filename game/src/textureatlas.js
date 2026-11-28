// Every texel in the game is painted here, on canvases, from the palette in config.js: nine block
// faces, a four-stage crack strip and the little cube icons the hotbar wears. Nothing is loaded
// from a file or a network, so the art is the game's own.
import { BLOCKS, TILE } from './blocks.js';

export const TILE_PIXELS = 32;
export const ATLAS_TILES = 8;
export const ATLAS_PIXELS = TILE_PIXELS * ATLAS_TILES;

/** A tiny deterministic PRNG so a seed's textures look the same every visit. */
export function makeRandom(seed) {
  let a = seed >>> 0;
  return function next() {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function hexToRgb(hex) {
  const n = Number.parseInt(hex.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function rgbToHex(r, g, b) {
  const c = (v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${c(r)}${c(g)}${c(b)}`;
}

/** Lighten (amount > 0) or darken a colour by a fraction of its distance to white/black. */
export function tint(hex, amount) {
  const [r, g, b] = hexToRgb(hex);
  if (amount >= 0) return rgbToHex(r + (255 - r) * amount, g + (255 - g) * amount, b + (255 - b) * amount);
  return rgbToHex(r * (1 + amount), g * (1 + amount), b * (1 + amount));
}

function dot(ctx, x, y, color, size = 1) {
  ctx.fillStyle = color;
  ctx.fillRect(x, y, size, size);
}

/** Fill a tile with a base colour and per-pixel grain, the way a hand-painted block face reads. */
function grained(ctx, ox, oy, base, rand, grain = 0.1) {
  for (let y = 0; y < TILE_PIXELS; y += 1) {
    for (let x = 0; x < TILE_PIXELS; x += 1) {
      const n = (rand() - 0.5) * 2 * grain;
      dot(ctx, ox + x, oy + y, tint(base, n));
    }
  }
}

/** Scatter a few clusters of a colour, the blotchy look stone and leaves want. */
function blotches(ctx, ox, oy, color, rand, count, minSize, maxSize) {
  for (let i = 0; i < count; i += 1) {
    const w = minSize + Math.floor(rand() * (maxSize - minSize + 1));
    const h = minSize + Math.floor(rand() * (maxSize - minSize + 1));
    const x = Math.floor(rand() * (TILE_PIXELS - w));
    const y = Math.floor(rand() * (TILE_PIXELS - h));
    ctx.fillStyle = color;
    ctx.globalAlpha = 0.55 + rand() * 0.4;
    ctx.fillRect(ox + x, oy + y, w, h);
    ctx.globalAlpha = 1;
  }
}

function paintGrassTop(ctx, ox, oy, rand) {
  grained(ctx, ox, oy, '#5da63b', rand, 0.14);
  blotches(ctx, ox, oy, '#4a8b2e', rand, 16, 1, 3);
  blotches(ctx, ox, oy, '#7cc44c', rand, 14, 1, 2);
  for (let i = 0; i < 26; i += 1) dot(ctx, ox + Math.floor(rand() * 32), oy + Math.floor(rand() * 32), rand() > 0.5 ? '#9adb60' : '#3c7724');
  // A few taller tufts so the top face does not read as noise.
  for (let i = 0; i < 5; i += 1) {
    const x = Math.floor(rand() * 30) + 1;
    const y = Math.floor(rand() * 28) + 2;
    dot(ctx, ox + x, oy + y, '#a7e06a');
    dot(ctx, ox + x, oy + y + 1, '#8ccb52');
  }
}

function paintGrassSide(ctx, ox, oy, rand) {
  grained(ctx, ox, oy, '#7b5334', rand, 0.12);
  blotches(ctx, ox, oy, '#62402a', rand, 10, 1, 2);
  blotches(ctx, ox, oy, '#956844', rand, 8, 1, 2);
  for (let x = 0; x < TILE_PIXELS; x += 1) {
    const fringe = 6 + Math.floor(rand() * 4);
    for (let y = 0; y < fringe; y += 1) {
      const shade = y < 2 ? '#6fb745' : y < 4 ? '#5aa238' : '#4b8b2e';
      dot(ctx, ox + x, oy + y, shade);
    }
    dot(ctx, ox + x, oy + fringe, '#4b8b2e');
    dot(ctx, ox + x, oy + fringe + 1, '#6b4529');
  }
  for (let i = 0; i < 14; i += 1) dot(ctx, ox + Math.floor(rand() * 32), oy + 8 + Math.floor(rand() * 24), '#8f6844');
}

function paintDirt(ctx, ox, oy, rand) {
  grained(ctx, ox, oy, '#7a5334', rand, 0.13);
  blotches(ctx, ox, oy, '#5f3f27', rand, 14, 1, 3);
  blotches(ctx, ox, oy, '#96704a', rand, 10, 1, 2);
  for (let i = 0; i < 9; i += 1) {
    const x = Math.floor(rand() * 30);
    const y = Math.floor(rand() * 30);
    ctx.fillStyle = '#a98a63';
    ctx.fillRect(ox + x, oy + y, 2, 1);
    dot(ctx, ox + x, oy + y + 1, '#4d3220');
  }
}

function paintStone(ctx, ox, oy, rand) {
  grained(ctx, ox, oy, '#8b919b', rand, 0.09);
  blotches(ctx, ox, oy, '#767c87', rand, 12, 2, 5);
  blotches(ctx, ox, oy, '#a2a8b2', rand, 9, 1, 3);
  // A crack or two, so the face has a direction.
  let x = 4 + Math.floor(rand() * 10);
  let y = 2 + Math.floor(rand() * 8);
  for (let i = 0; i < 18; i += 1) {
    dot(ctx, ox + Math.max(0, Math.min(31, x)), oy + Math.max(0, Math.min(31, y)), '#5c636e');
    x += rand() > 0.45 ? 1 : 0;
    y += 1;
    if (y > 31) break;
  }
  for (let i = 0; i < 4; i += 1) dot(ctx, ox + 6 + Math.floor(rand() * 20), oy + 6 + Math.floor(rand() * 20), '#b3b9c2');
}

function paintSand(ctx, ox, oy, rand) {
  grained(ctx, ox, oy, '#ddca92', rand, 0.08);
  for (let i = 0; i < 90; i += 1) {
    const x = Math.floor(rand() * 32);
    const y = Math.floor(rand() * 32);
    dot(ctx, ox + x, oy + y, rand() > 0.5 ? '#c3ad74' : '#f0e3b6');
  }
  for (let i = 0; i < 4; i += 1) {
    const x = Math.floor(rand() * 26) + 2;
    const y = Math.floor(rand() * 26) + 2;
    ctx.fillStyle = '#e8dab0';
    ctx.fillRect(ox + x, oy + y, 3, 1);
    dot(ctx, ox + x + 1, oy + y - 1, '#cdb884');
  }
}

function paintWoodSide(ctx, ox, oy, rand) {
  grained(ctx, ox, oy, '#6d4a2b', rand, 0.1);
  for (let x = 0; x < TILE_PIXELS; x += 1) {
    const stripe = Math.floor(x / 4) % 3;
    const shade = stripe === 0 ? '#5a3a20' : stripe === 1 ? '#7d5834' : '#68452a';
    for (let y = 0; y < TILE_PIXELS; y += 1) {
      if (rand() > 0.22) dot(ctx, ox + x, oy + y, tint(shade, (rand() - 0.5) * 0.14));
    }
  }
  // Two knots, off-centre so the bark never tiles obviously.
  for (const [kx, ky] of [[9, 11], [22, 24]]) {
    ctx.fillStyle = '#3f2817';
    ctx.fillRect(ox + kx, oy + ky, 4, 6);
    ctx.fillStyle = '#8a6440';
    ctx.fillRect(ox + kx + 1, oy + ky + 1, 2, 4);
  }
}

function paintWoodTop(ctx, ox, oy, rand) {
  grained(ctx, ox, oy, '#9c7442', rand, 0.07);
  const cx = 16;
  const cy = 16;
  for (let y = 0; y < TILE_PIXELS; y += 1) {
    for (let x = 0; x < TILE_PIXELS; x += 1) {
      const d = Math.hypot(x - cx + 0.5, y - cy + 0.5);
      const ring = Math.floor(d) % 4;
      if (ring === 0) dot(ctx, ox + x, oy + y, tint('#805a30', (rand() - 0.5) * 0.1));
      else if (ring === 1) dot(ctx, ox + x, oy + y, tint('#ae8550', (rand() - 0.5) * 0.1));
    }
  }
  ctx.fillStyle = '#4a321c';
  ctx.fillRect(ox + 15, oy + 15, 2, 2);
}

function paintLeaves(ctx, ox, oy, rand) {
  grained(ctx, ox, oy, '#2c6231', rand, 0.14);
  blotches(ctx, ox, oy, '#1b4420', rand, 16, 1, 3);
  blotches(ctx, ox, oy, '#3f8a42', rand, 16, 1, 3);
  for (let i = 0; i < 30; i += 1) {
    const x = Math.floor(rand() * 32);
    const y = Math.floor(rand() * 32);
    dot(ctx, ox + x, oy + y, rand() > 0.45 ? '#52a04b' : '#163a1b');
  }
  // Dark gaps read as depth between leaves.
  for (let i = 0; i < 7; i += 1) {
    const x = Math.floor(rand() * 27) + 2;
    const y = Math.floor(rand() * 27) + 2;
    ctx.fillStyle = '#0e2a14';
    ctx.fillRect(ox + x, oy + y, 3, 2);
  }
}

function paintGemOre(ctx, ox, oy, rand) {
  paintStone(ctx, ox, oy, rand);
  // Four crystal pockets, each a bright core with a pale glint and dark socket.
  const pockets = [
    [7, 8, 5], [21, 6, 4], [10, 22, 5], [22, 21, 4], [15, 15, 3],
  ];
  for (const [px, py, size] of pockets) {
    ctx.fillStyle = '#1d3a44';
    ctx.fillRect(ox + px - 1, oy + py - 1, size + 2, size + 2);
    ctx.fillStyle = '#38c6cc';
    ctx.fillRect(ox + px, oy + py, size, size);
    ctx.fillStyle = '#7ff2ef';
    ctx.fillRect(ox + px + 1, oy + py + 1, Math.max(1, size - 2), Math.max(1, size - 3));
    ctx.fillStyle = '#e9ffff';
    ctx.fillRect(ox + px + 1, oy + py + 1, 2, 1);
    ctx.fillStyle = '#1a7c88';
    ctx.fillRect(ox + px + size - 2, oy + py + size - 2, 2, 2);
  }
}

function paintAnchor(ctx, ox, oy, rand, top) {
  grained(ctx, ox, oy, '#2b374a', rand, 0.08);
  blotches(ctx, ox, oy, '#38465c', rand, 10, 2, 4);
  // Riveted metal frame.
  ctx.strokeStyle = '#8c9db4';
  ctx.lineWidth = 2;
  ctx.strokeRect(ox + 3, oy + 3, TILE_PIXELS - 6, TILE_PIXELS - 6);
  ctx.strokeStyle = '#1a2331';
  ctx.strokeRect(ox + 1, oy + 1, TILE_PIXELS - 2, TILE_PIXELS - 2);
  for (const [rx, ry] of [[5, 5], [26, 5], [5, 26], [26, 26]]) {
    ctx.fillStyle = '#a8b8cc';
    ctx.fillRect(ox + rx, oy + ry, 2, 2);
    ctx.fillStyle = '#5f7089';
    ctx.fillRect(ox + rx, oy + ry + 2, 2, 1);
  }
  if (top) {
    // A rune ring with a cross of light.
    ctx.fillStyle = '#f6c46b';
    ctx.fillRect(ox + 10, oy + 14, 12, 4);
    ctx.fillRect(ox + 14, oy + 10, 4, 12);
    ctx.fillStyle = '#fff0c2';
    ctx.fillRect(ox + 15, oy + 15, 2, 2);
    ctx.strokeStyle = '#f6c46b';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(ox + 16, oy + 16, 9, 0, Math.PI * 2);
    ctx.stroke();
    ctx.strokeStyle = '#8a5f22';
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.arc(ox + 16, oy + 16, 11, 0, Math.PI * 2);
    ctx.stroke();
  } else {
    // The side carries a lit slit and a pair of gold bands.
    ctx.fillStyle = '#f6c46b';
    ctx.fillRect(ox + 8, oy + 13, 16, 3);
    ctx.fillRect(ox + 8, oy + 20, 16, 2);
    ctx.fillStyle = '#fff0c2';
    ctx.fillRect(ox + 14, oy + 13, 4, 3);
    ctx.fillStyle = '#8a5f22';
    ctx.fillRect(ox + 8, oy + 16, 16, 1);
  }
  for (let i = 0; i < 8; i += 1) dot(ctx, ox + 4 + Math.floor(rand() * 24), oy + 4 + Math.floor(rand() * 24), 'rgba(255,215,140,0.5)');
}

function paintDeeprock(ctx, ox, oy, rand) {
  grained(ctx, ox, oy, '#3c4458', rand, 0.1);
  blotches(ctx, ox, oy, '#2c3345', rand, 12, 2, 5);
  blotches(ctx, ox, oy, '#515a72', rand, 8, 1, 3);
  for (let i = 0; i < 10; i += 1) {
    dot(ctx, ox + Math.floor(rand() * 32), oy + Math.floor(rand() * 32), rand() > 0.6 ? '#8f7fc4' : '#646e88');
  }
}

/** Paint all twelve block tiles into one atlas canvas. */
export function buildAtlasCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = ATLAS_PIXELS;
  canvas.height = ATLAS_PIXELS;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const rand = makeRandom(0xc0ffee);
  const at = (tile) => [(tile % ATLAS_TILES) * TILE_PIXELS, Math.floor(tile / ATLAS_TILES) * TILE_PIXELS];

  const painters = {
    [TILE.GRASS_TOP]: paintGrassTop,
    [TILE.GRASS_SIDE]: paintGrassSide,
    [TILE.DIRT]: paintDirt,
    [TILE.STONE]: paintStone,
    [TILE.SAND]: paintSand,
    [TILE.WOOD_SIDE]: paintWoodSide,
    [TILE.WOOD_TOP]: paintWoodTop,
    [TILE.LEAVES]: paintLeaves,
    [TILE.GEM_ORE]: paintGemOre,
    [TILE.DEEPROCK]: paintDeeprock,
  };
  for (const [tile, painter] of Object.entries(painters)) {
    const [ox, oy] = at(Number(tile));
    painter(ctx, ox, oy, rand);
  }
  const [ax, ay] = at(TILE.ANCHOR_SIDE);
  paintAnchor(ctx, ax, ay, rand, false);
  const [tx, ty] = at(TILE.ANCHOR_TOP);
  paintAnchor(ctx, tx, ty, rand, true);
  const [gx, gy] = at(TILE.GEM_ORE_TOP);
  paintGemOre(ctx, gx, gy, rand);
  return canvas;
}

/** Four crack stages in one 128x32 strip: darkening fractures drawn over the block face. */
export function buildCrackCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = TILE_PIXELS * 4;
  canvas.height = TILE_PIXELS;
  const ctx = canvas.getContext('2d');
  const rand = makeRandom(0x5eed);
  for (let stage = 0; stage < 4; stage += 1) {
    const ox = stage * TILE_PIXELS;
    ctx.strokeStyle = `rgba(12,14,20,${0.55 + stage * 0.14})`;
    ctx.lineWidth = stage === 3 ? 2 : 1;
    const rays = 1 + stage * 2;
    for (let i = 0; i < rays; i += 1) {
      let x = 16 + (rand() - 0.5) * 6;
      let y = 16 + (rand() - 0.5) * 6;
      const angle = rand() * Math.PI * 2;
      ctx.beginPath();
      ctx.moveTo(ox + x, y);
      const steps = 3 + stage * 2;
      for (let s = 0; s < steps; s += 1) {
        x += Math.cos(angle + (rand() - 0.5) * 1.2) * (3 + rand() * 3);
        y += Math.sin(angle + (rand() - 0.5) * 1.2) * (3 + rand() * 3);
        ctx.lineTo(ox + Math.max(1, Math.min(31, x)), Math.max(1, Math.min(31, y)));
      }
      ctx.stroke();
      if (stage >= 2) {
        ctx.fillStyle = 'rgba(8,10,14,0.5)';
        ctx.fillRect(ox + Math.max(1, Math.min(30, x)), Math.max(1, Math.min(30, y)), 2, 2);
      }
    }
  }
  return canvas;
}

/** One tile cropped from the atlas as its own canvas, for HUD chips and the held-block sprite. */
export function tileCanvas(atlas, tile) {
  const canvas = document.createElement('canvas');
  canvas.width = TILE_PIXELS;
  canvas.height = TILE_PIXELS;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(
    atlas,
    (tile % ATLAS_TILES) * TILE_PIXELS,
    Math.floor(tile / ATLAS_TILES) * TILE_PIXELS,
    TILE_PIXELS,
    TILE_PIXELS,
    0,
    0,
    TILE_PIXELS,
    TILE_PIXELS,
  );
  return canvas;
}

/**
 * A small isometric cube icon for a block, drawn from its own top and side tiles: the hotbar and
 * the pause legend both use it, so what you pick looks like what you place.
 */
export function makeBlockIcon(atlas, blockId, size = 48) {
  const block = BLOCKS[blockId];
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  ctx.imageSmoothingEnabled = false;
  const top = tileCanvas(atlas, block.tiles.top);
  const side = tileCanvas(atlas, block.tiles.side);

  const cx = size / 2;
  const topY = size * 0.06;
  const midY = size * 0.46;
  const botY = size * 0.94;
  const half = size * 0.46;

  const face = (image, originX, originY, ux, uy, vx, vy, shade) => {
    ctx.save();
    ctx.beginPath();
    ctx.moveTo(originX, originY);
    ctx.lineTo(originX + ux, originY + uy);
    ctx.lineTo(originX + ux + vx, originY + uy + vy);
    ctx.lineTo(originX + vx, originY + vy);
    ctx.closePath();
    ctx.clip();
    ctx.setTransform(ux / TILE_PIXELS, uy / TILE_PIXELS, vx / TILE_PIXELS, vy / TILE_PIXELS, originX, originY);
    ctx.drawImage(image, 0, 0);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = shade;
    ctx.fill();
    ctx.restore();
  };

  // Left face.
  face(side, cx - half, midY, half, half * 0.5, 0, botY - midY, 'rgba(0,0,0,0.32)');
  // Right face.
  face(side, cx, midY + half * 0.5, half, -half * 0.5, 0, botY - midY, 'rgba(0,0,0,0.14)');
  // Top face.
  face(top, cx, topY, half, half * 0.5, -half, half * 0.5, 'rgba(255,255,255,0.04)');
  return canvas;
}
