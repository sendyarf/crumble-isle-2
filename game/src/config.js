// Everything the game needs to agree on: world size, the round's rules, and the palette the
// generated art is built from. Kept in one place so the crumble system, HUD and worldgen cannot
// drift apart.

export const WORLD_X = 96;
export const WORLD_Y = 60;
export const WORLD_Z = 96;
export const CHUNK_SIZE = 16;

export const ISLAND_CENTER_X = 48;
export const ISLAND_CENTER_Z = 48;
export const ISLAND_RADIUS = 34;

// The round: this many gems survive the timer, this many falls is one life too many.
export const GEM_GOAL = 12;
export const START_LIVES = 3;
export const ROUND_SECONDS = 150;
export const MINE_REACH = 6.2;

// The crumble front: one tick takes the top block off an edge column, and the ticks come faster
// as the clock runs down.
export const CRUMBLE_FIRST_INTERVAL = 0.85;
export const CRUMBLE_LAST_INTERVAL = 0.11;
export const ANCHOR_RADIUS = 7;

export const PLAYER_HEIGHT = 1.78;
export const PLAYER_HALF_WIDTH = 0.31;
export const PLAYER_EYE = 1.6;
export const WALK_SPEED = 4.7;
export const RUN_SPEED = 6.6;
export const JUMP_SPEED = 8.6;
export const GRAVITY = 26;

export const VOID_Y = -14;

export const HOTBAR = ['dirt', 'stone', 'sand', 'wood', 'leaves', 'anchor'];
export const START_INVENTORY = { dirt: 12, stone: 10, sand: 4, wood: 2, leaves: 0, anchor: 2 };

export const STEP = 1 / 60;
export const BEST_KEY = 'crumble-isle-best';
