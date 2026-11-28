// The nine block kinds a Crumble Isle column can be made of: id, name, which generated tile each
// face wears, how long it takes to mine, and what the island keeps them for.

export const AIR = 0;
export const GRASS = 1;
export const DIRT = 2;
export const STONE = 3;
export const SAND = 4;
export const WOOD = 5;
export const LEAVES = 6;
export const GEM_ORE = 7;
export const ANCHOR = 8;
export const DEEPROCK = 9;

/** Tile numbers in the generated 8x8 atlas (see textureatlas.js). */
export const TILE = {
  GRASS_TOP: 0,
  GRASS_SIDE: 1,
  DIRT: 2,
  STONE: 3,
  SAND: 4,
  WOOD_SIDE: 5,
  WOOD_TOP: 6,
  LEAVES: 7,
  GEM_ORE: 8,
  ANCHOR_SIDE: 9,
  ANCHOR_TOP: 10,
  DEEPROCK: 11,
  GEM_ORE_TOP: 12,
};

export const BLOCKS = {
  [GRASS]: { name: 'Grass', tiles: { top: TILE.GRASS_TOP, side: TILE.GRASS_SIDE, bottom: TILE.DIRT }, hardness: 0.42, item: 'dirt', hue: '#63a83f' },
  [DIRT]: { name: 'Dirt', tiles: { top: TILE.DIRT, side: TILE.DIRT, bottom: TILE.DIRT }, hardness: 0.38, item: 'dirt', hue: '#7c5334' },
  [STONE]: { name: 'Stone', tiles: { top: TILE.STONE, side: TILE.STONE, bottom: TILE.STONE }, hardness: 0.95, item: 'stone', hue: '#8b9099' },
  [SAND]: { name: 'Sand', tiles: { top: TILE.SAND, side: TILE.SAND, bottom: TILE.SAND }, hardness: 0.34, item: 'sand', hue: '#ddc98c' },
  [WOOD]: { name: 'Driftwood', tiles: { top: TILE.WOOD_TOP, side: TILE.WOOD_SIDE, bottom: TILE.WOOD_TOP }, hardness: 0.7, item: 'wood', hue: '#6d4b2c' },
  [LEAVES]: { name: 'Leaves', tiles: { top: TILE.LEAVES, side: TILE.LEAVES, bottom: TILE.LEAVES }, hardness: 0.26, item: 'leaves', hue: '#2f6a34' },
  [GEM_ORE]: { name: 'Gem ore', tiles: { top: TILE.GEM_ORE, side: TILE.GEM_ORE, bottom: TILE.GEM_ORE }, hardness: 1.25, item: null, hue: '#59d8d8' },
  [ANCHOR]: { name: 'Anchor', tiles: { top: TILE.ANCHOR_TOP, side: TILE.ANCHOR_SIDE, bottom: TILE.ANCHOR_SIDE }, hardness: 1.5, item: 'anchor', hue: '#f2b45a' },
  [DEEPROCK]: { name: 'Deeprock', tiles: { top: TILE.DEEPROCK, side: TILE.DEEPROCK, bottom: TILE.DEEPROCK }, hardness: 1.6, item: 'stone', hue: '#454c63' },
};

export const ITEM_BLOCK = {
  dirt: DIRT,
  stone: STONE,
  sand: SAND,
  wood: WOOD,
  leaves: LEAVES,
  anchor: ANCHOR,
};

/** True when a block stops the player and hides the face behind it. */
export function isSolid(id) {
  return id !== AIR;
}

