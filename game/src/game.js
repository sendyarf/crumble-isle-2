// The round: one island, one player, one crumble front. This wires world generation, mining and
// placing, lives, the clock, the win and lose rules, and the crumble system's callbacks together.
// It draws nothing; main.js asks the renderer and HUD to show what is here.
import {
  GEM_GOAL, HOTBAR, ISLAND_CENTER_X, ISLAND_CENTER_Z, MINE_REACH, ROUND_SECONDS,
  START_INVENTORY, START_LIVES, VOID_Y,
} from './config.js';
import { AIR, ANCHOR, BLOCKS, GEM_ORE, ITEM_BLOCK } from './blocks.js';
import { CrumbleSystem } from './crumble.js';
import { Player } from './player.js';
import { VoxelWorld } from './voxelworld.js';
import { generateIsland } from './worldgen.js';

export const MODE_TITLE = 'title';
export const MODE_PLAY = 'play';
export const MODE_PAUSED = 'paused';
export const MODE_WON = 'won';
export const MODE_LOST = 'lost';

const MAX_SHAKE = 0.09;

export class Game {
  constructor(seed, { effects, audio } = {}) {
    this.effects = effects;
    this.audio = audio;
    this.seed = seed;
    this.mode = MODE_TITLE;
    this.inputLocked = false;
    this.reset(seed);
  }

  reset(seed = this.seed) {
    this.seed = seed;
    const island = generateIsland(seed);
    this.world = new VoxelWorld(island.blocks);
    this.world.dirty.clear();
    for (let cx = 0; cx < this.world.chunksX; cx += 1) {
      for (let cz = 0; cz < this.world.chunksZ; cz += 1) this.world.dirty.add(this.world.chunkKey(cx, cz));
    }
    this.original = island.original;
    this.gemBlocks = island.gemBlocks;
    this.player = new Player(island.spawn);
    this.spawn = island.spawn;
    this.crumble = new CrumbleSystem(this.world, this.original, {
      onEroded: (x, y, z, id, big) => this.onEroded(x, y, z, id, big),
      onCollapse: (x, y, z) => this.onCollapse(x, y, z),
      onSector: (count) => this.onSector(count),
      onRegrew: (x, y, z) => this.effects?.sparkle(x, y, z),
      onShielded: () => {},
    });
    // Anchor ore already in the ground is only a block to mine; it starts shielding nothing. A
    // placed anchor is what holds ground, and only the player's own placements are registered.
    this.run = {
      mode: this.mode,
      lives: START_LIVES,
      gems: 0,
      inventory: { ...START_INVENTORY },
      slot: 0,
      elapsed: 0,
      timeLeft: ROUND_SECONDS,
      blocksMined: 0,
      blocksPlaced: 0,
      mining: null,
      aim: null,
      shake: 0,
      shakeTime: 0,
      loseReason: '',
      score: 0,
      goalReached: false,
    };
    this.soundClock = 0;
    this.effects?.clear();
  }

  hotbarName() {
    const item = HOTBAR[this.run.slot];
    const block = BLOCKS[ITEM_BLOCK[item]];
    return block ? block.name : item;
  }

  start() {
    this.mode = MODE_PLAY;
    this.run.mode = MODE_PLAY;
  }

  setMode(mode) {
    this.mode = mode;
    this.run.mode = mode;
  }

  /** The eye point and facing the crosshair mines along. */
  eyeRay() {
    const { player } = this;
    const cosPitch = Math.cos(player.pitch);
    return {
      origin: { x: player.x, y: player.y + player.eye, z: player.z },
      direction: {
        x: -Math.sin(player.yaw) * cosPitch,
        y: Math.sin(player.pitch),
        z: -Math.cos(player.yaw) * cosPitch,
      },
    };
  }

  aim() {
    const { origin, direction } = this.eyeRay();
    return this.world.raycast(origin, direction, MINE_REACH);
  }

  update(dt, input) {
    if (this.mode !== MODE_PLAY) {
      this.effects?.update(dt);
      return;
    }
    const { run, player } = this;
    run.elapsed += dt;
    run.timeLeft = Math.max(0, ROUND_SECONDS - run.elapsed);

    if (input) {
      player.yaw = input.yaw;
      player.pitch = input.pitch;
    }
    const controls = input ? input.movement() : { forward: 0, strafe: 0, jump: false, sprint: false };
    const events = player.update(dt, this.world, controls);
    if (events.stepped) this.audio?.step();
    if (events.landed) {
      this.audio?.land();
      this.effects?.burst(player.x, player.y + 0.1, player.z, '#b7a98d', { count: 5, speed: 1.4, life: 0.4, gravity: 2 });
    }

    run.aim = this.aim();
    this.updateMining(dt, input && input.mineHeld);
    if (input && input.takePlacePress()) this.tryPlace();

    this.crumble.update(dt, run.elapsed / ROUND_SECONDS);
    this.effects?.syncFalling(this.crumble.falling);
    this.effects?.update(dt);

    if (run.shake > 0) {
      run.shake = Math.max(0, run.shake - dt * 0.35);
      run.shakeTime += dt;
    }

    if (events.fell || player.y < VOID_Y) this.fallIntoVoid();
    else if (this.crumble.integrity <= 0.25) this.endRound(false, 'The crumble front ate the isle to a stump.');
    else if (run.timeLeft <= 0) {
      if (run.gems >= GEM_GOAL) this.endRound(true, '');
      else this.endRound(false, `You held the isle, but only brought up ${run.gems} of ${GEM_GOAL} gems.`);
    }
  }

  updateMining(dt, holding) {
    const { run } = this;
    const hit = run.aim;
    if (!hit) {
      run.mining = null;
      return;
    }
    const id = this.world.get(hit.x, hit.y, hit.z);
    const block = BLOCKS[id];
    if (!block) {
      run.mining = null;
      return;
    }
    if (!run.mining || run.mining.x !== hit.x || run.mining.y !== hit.y || run.mining.z !== hit.z) {
      run.mining = { x: hit.x, y: hit.y, z: hit.z, progress: 0, normal: hit.normal };
    }
    if (!holding) {
      run.mining.progress = Math.max(0, run.mining.progress - dt * 1.6);
      return;
    }
    run.mining.normal = hit.normal;
    run.mining.progress += dt / block.hardness;
    this.audio?.mineTick();
    if (run.mining.progress >= 1) {
      this.breakBlock(hit.x, hit.y, hit.z, id);
      run.mining = null;
    }
  }

  breakBlock(x, y, z, id) {
    const block = BLOCKS[id];
    if (!block) return;
    this.world.set(x, y, z, AIR);
    this.effects?.burstBlock(x, y, z, id, 14, 3.4);
    this.audio?.blockBreak();
    this.run.blocksMined += 1;
    if (id === GEM_ORE) {
      const found = 1 + (Math.random() < 0.4 ? 1 : 0);
      this.run.gems += found;
      this.audio?.gem();
      this.run.shake = Math.max(this.run.shake, 0.03);
      this.gameMessage?.(found > 1 ? `Rich pocket: +${found} gems` : '+1 gem');
      if (this.run.gems >= GEM_GOAL && !this.run.goalReached) {
        this.run.goalReached = true;
        this.gameMessage?.('Goal met — hold the isle until the clock runs out');
      }
    } else if (block.item) {
      this.run.inventory[block.item] = (this.run.inventory[block.item] ?? 0) + 1;
    }
    if (id === ANCHOR) this.crumble.removeAnchorAt(x, y, z);
  }

  tryPlace() {
    const hit = this.run.aim;
    if (!hit) return;
    const x = hit.x + hit.normal.x;
    const y = hit.y + hit.normal.y;
    const z = hit.z + hit.normal.z;
    if (!this.world.inside(x, y, z)) return;
    if (this.world.get(x, y, z) !== AIR) return;
    const item = HOTBAR[this.run.slot];
    const count = this.run.inventory[item] ?? 0;
    if (count <= 0) {
      this.gameMessage?.(`Out of ${BLOCKS[ITEM_BLOCK[item]].name.toLowerCase()} — mine some first`);
      return;
    }
    if (this.player.intersectsBlock(x, y, z)) return;
    const blockId = ITEM_BLOCK[item];
    this.world.set(x, y, z, blockId);
    this.run.inventory[item] = count - 1;
    this.run.blocksPlaced += 1;
    this.audio?.place();
    this.effects?.burst(x + 0.5, y + 0.5, z + 0.5, blockId === ANCHOR ? '#ffcf7a' : BLOCKS[blockId].hue, { count: 5, speed: 1.6, life: 0.4, gravity: 3 });
    if (blockId === ANCHOR) {
      this.crumble.addAnchor(x, y, z);
      this.audio?.anchorPlaced();
      this.gameMessage?.(`Anchor set: ${this.crumble.fieldRadius} blocks of ground held`);
    }
  }

  /** Fall out of the world: a life, a red screen, and a safe drop back onto what is left. */
  fallIntoVoid() {
    const { run } = this;
    if (run.fellThisFrame) return;
    run.fellThisFrame = true;
    run.lives -= 1;
    run.shake = MAX_SHAKE;
    this.audio?.fall();
    this.audio?.hurt();
    this.onHurt?.();
    this.effects?.burst(this.player.x, Math.max(this.player.y, -8), this.player.z, '#9fb4d8', { count: 26, speed: 7, life: 1.1, gravity: -2 });
    if (run.lives <= 0) {
      this.endRound(false, 'Three falls into the void. The isle keeps its secrets.');
      return;
    }
    this.gameMessage?.(`You fell into the void — ${run.lives} ${run.lives === 1 ? 'life' : 'lives'} left`);
    this.respawn();
  }

  respawn() {
    this.run.fellThisFrame = false;
    let x = Math.floor(ISLAND_CENTER_X);
    let z = Math.floor(ISLAND_CENTER_Z);
    let top = this.world.topSolidY(x, z);
    if (top < 0) {
      // The middle is gone: look around the ring for ground the anchors have held.
      for (let r = 0; r < 16 && top < 0; r += 2) {
        for (let i = 0; i < 12 && top < 0; i += 1) {
          const angle = (i / 12) * Math.PI * 2;
          const px = Math.round(ISLAND_CENTER_X + Math.cos(angle) * r);
          const pz = Math.round(ISLAND_CENTER_Z + Math.sin(angle) * r);
          const py = this.world.topSolidY(px, pz);
          if (py > 0) {
            x = px;
            z = pz;
            top = py;
          }
        }
      }
    }
    if (top < 0) {
      this.endRound(false, 'There is no ground left to stand on.');
      return;
    }
    this.player.respawn({ x: x + 0.5, y: top + 1, z: z + 0.5 });
    this.run.mining = null;
  }

  endRound(won, reason) {
    if (this.mode !== MODE_PLAY) return;
    this.setMode(won ? MODE_WON : MODE_LOST);
    this.run.loseReason = reason;
    if (won) this.audio?.win();
    else this.audio?.lose();
    this.onEnd?.(won);
  }

  onEroded(x, y, z, id, big) {
    this.effects?.burstBlock(x, y, z, id, big ? 12 : 7, big ? 4.5 : 2.8);
    this.soundClock += 1;
    if (this.soundClock % 4 === 1) this.audio?.crumble();
  }

  onCollapse(x, y, z) {
    this.effects?.burst(x + 0.5, y + 0.5, z + 0.5, '#a8b0bd', { count: 12, speed: 2.4, life: 1.2, gravity: 2 });
    this.run.shake = Math.max(this.run.shake, 0.02);
  }

  onSector(count) {
    this.run.shake = Math.max(this.run.shake, 0.045);
    this.audio?.collapse();
    this.gameMessage?.(`The ${count > 6 ? 'whole' : ''} edge gave way`.replace('  ', ' '));
  }
}

