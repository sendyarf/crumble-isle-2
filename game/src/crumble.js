// The twist. The island is losing its edge: every tick the crumble front takes blocks off the
// outermost columns and lets them tumble into the void, and the ticks come faster as the clock runs
// down. Anchor blocks placed by the player shield their neighbourhood and slowly knit the original
// edge back outward, which is the only way to hold ground.
import {
  ANCHOR_RADIUS, CRUMBLE_FIRST_INTERVAL, CRUMBLE_LAST_INTERVAL, ISLAND_CENTER_X, ISLAND_CENTER_Z,
  ISLAND_RADIUS, WORLD_Y,
} from './config.js';
import { AIR, ANCHOR } from './blocks.js';

const MAX_FALLING = 64;

export class CrumbleSystem {
  constructor(world, original, callbacks = {}) {
    this.world = world;
    this.original = original;
    this.callbacks = callbacks;
    this.anchors = [];
    this.falling = [];
    this.tickClock = 0;
    this.collapseClock = 0;
    this.regrowClock = 0;
    this.regrowIndex = 0;
    this.initialSolid = world.solidCount;
    this.crumbled = 0;
    this.regrown = 0;
    this.lastCollapse = 0;
    this.fieldRadius = ANCHOR_RADIUS;
    this.rimOriginal = Math.max(1, this.measureRim());
    this.rimNow = this.rimOriginal;
    this.rimClock = 0;
    // A sample of the original surface columns: the isle-integrity meter is the share of them
    // that still stand. Erosion lowers it, anchor regrowth raises it.
    this.surfaceSamples = [];
    for (let z = 0; z < world.depth; z += 1) {
      for (let x = 0; x < world.width; x += 1) {
        if ((x + z * 3) % 4 !== 0) continue;
        const top = world.topSolidY(x, z);
        if (top < 0) continue;
        this.surfaceSamples.push(x + z * world.width + top * world.width * world.depth);
      }
    }
    this.intactSurface = this.surfaceSamples.length;
    this.integrityRatio = 1;
    this.integrityClock = 0;
  }

  /** Share of the sampled original surface blocks still in place, 0..1. */
  measureIntegrity() {
    let intact = 0;
    const blocks = this.world.blocks;
    for (const index of this.surfaceSamples) if (blocks[index] !== AIR) intact += 1;
    this.intactSurface = intact;
    return this.surfaceSamples.length > 0 ? intact / this.surfaceSamples.length : 1;
  }

  /**
   * The island's mean radius, measured by finding where the ground starts on 36 bearings. This is
   * the HUD's isle-integrity meter: erosion lowers it, anchors pushing the edge back out raise it.
   */
  measureRim(bearings = 36) {
    let sum = 0;
    let found = 0;
    for (let i = 0; i < bearings; i += 1) {
      const angle = (i / bearings) * Math.PI * 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      for (let r = ISLAND_RADIUS + 8; r > 2; r -= 0.7) {
        const x = Math.round(ISLAND_CENTER_X + cos * r);
        const z = Math.round(ISLAND_CENTER_Z + sin * r);
        if (x < 1 || z < 1 || x >= this.world.width - 1 || z >= this.world.depth - 1) continue;
        if (this.world.topSolidY(x, z) >= 6) {
          sum += r;
          found += 1;
          break;
        }
      }
    }
    return found > 0 ? sum / found : 0;
  }

  addAnchor(x, y, z) {
    if (!this.anchors.some((a) => a.x === x && a.y === y && a.z === z)) this.anchors.push({ x, y, z });
  }

  removeAnchorAt(x, y, z) {
    this.anchors = this.anchors.filter((a) => !(a.x === x && a.y === y && a.z === z));
  }

  /** True when a block sits inside an anchor's field and cannot be taken by the crumble front. */
  shielded(x, y, z) {
    for (const anchor of this.anchors) {
      const dx = anchor.x - x;
      const dy = anchor.y - y;
      const dz = anchor.z - z;
      if (dx * dx + dy * dy + dz * dz <= this.fieldRadius * this.fieldRadius) return true;
    }
    return false;
  }

  get integrity() {
    return this.integrityRatio;
  }

  interval(progress) {
    const t = Math.pow(Math.max(0, Math.min(1, progress)), 1.15);
    return CRUMBLE_FIRST_INTERVAL + (CRUMBLE_LAST_INTERVAL - CRUMBLE_FIRST_INTERVAL) * t;
  }

  /**
   * Advance the front. `progress` runs 0..1 across the round and is what makes it accelerate.
   */
  update(dt, progress) {
    this.tickClock += dt;
    this.collapseClock += dt;
    const interval = this.interval(progress);
    const perTick = 1 + Math.floor(progress * 2);
    while (this.tickClock >= interval) {
      this.tickClock -= interval;
      for (let i = 0; i < perTick; i += 1) this.erodeOnce(progress);
    }
    // Every so often a whole crescent gives way at once, which is the loud, awful moment.
    const collapseEvery = 13 - progress * 7;
    if (this.collapseClock >= collapseEvery) {
      this.collapseClock = 0;
      this.collapseSector(progress);
    }
    this.updateFalling(dt);
    this.integrityClock += dt;
    if (this.integrityClock >= 0.6) {
      this.integrityClock = 0;
      this.integrityRatio = this.integrityRatio * 0.5 + this.measureIntegrity() * 0.5;
    }
    this.rimClock += dt;
    if (this.rimClock >= 3) {
      this.rimClock = 0;
      this.rimNow = this.measureRim();
    }
    this.regrowClock += dt;
    if (this.regrowClock >= 0.55) {
      this.regrowClock = 0;
      this.regrowFromAnchors();
    }
  }

  /**
   * Find the outermost solid column along a bearing: the rim, wherever it has retreated to.
   */
  findRimColumn(bearing) {
    const jitter = (Math.random() - 0.5) * 0.12;
    const angle = bearing + jitter;
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    for (let r = ISLAND_RADIUS + 8; r > 2; r -= 0.7) {
      const x = Math.round(ISLAND_CENTER_X + cos * r);
      const z = Math.round(ISLAND_CENTER_Z + sin * r);
      if (x < 1 || z < 1 || x >= this.world.width - 1 || z >= this.world.depth - 1) continue;
      const top = this.world.topSolidY(x, z);
      if (top >= 6) return { x, z, top, r };
    }
    return null;
  }

  /** Remove a block as dust, unless an anchor holds it. Returns true if it went. */
  takeBlock(x, y, z) {
    const id = this.world.get(x, y, z);
    if (id === AIR) return false;
    if (id === ANCHOR) return false;
    if (this.shielded(x, y, z)) return false;
    this.world.set(x, y, z, AIR);
    this.crumbled += 1;
    return true;
  }

  /** One bite out of the edge: dust off the top, and sometimes the whole column loses its footing. */
  erodeOnce(progress) {
    const bearing = Math.random() * Math.PI * 2;
    const rim = this.findRimColumn(bearing);
    if (!rim) return;
    const { x, z, top } = rim;
    const bites = 1 + (Math.random() < 0.35 ? 1 : 0);
    for (let i = 0; i < bites; i += 1) {
      const y = top - i;
      const id = this.world.get(x, y, z);
      if (id === AIR) continue;
      if (!this.takeBlock(x, y, z)) {
        this.callbacks.onShielded?.(x, y, z);
        continue;
      }
      this.callbacks.onEroded?.(x, y, z, id, false);
    }

    // The rim is thin at the bottom; once it is undermined, the blocks above go over the side.
    const collapseChance = 0.22 + progress * 0.35;
    if (Math.random() < collapseChance) this.dropColumn(x, z);
  }

  /** Cut the column's footing and turn everything above it into tumbling blocks. */
  dropColumn(x, z) {
    const bottom = this.world.bottomSolidY(x, z);
    const top = this.world.topSolidY(x, z);
    if (bottom < 0 || top < 0 || top - bottom < 1) return;
    const cutY = bottom + (Math.random() < 0.6 ? 1 : 2);
    if (this.shielded(x, cutY, z)) return;
    for (let y = cutY; y <= top; y += 1) {
      const id = this.world.get(x, y, z);
      if (id === AIR) continue;
      if (this.shielded(x, y, z)) continue;
      this.world.set(x, y, z, AIR);
      this.crumbled += 1;
      this.spawnFalling(x, y, z, id);
    }
    this.callbacks.onCollapse?.(x, top, z);
  }

  spawnFalling(x, y, z, type) {
    if (this.falling.length >= MAX_FALLING) return;
    const outward = Math.atan2(z - ISLAND_CENTER_Z, x - ISLAND_CENTER_X);
    this.falling.push({
      x: x + 0.02,
      y,
      z: z + 0.02,
      type,
      vx: Math.cos(outward) * (0.4 + Math.random() * 1.1),
      vz: Math.sin(outward) * (0.4 + Math.random() * 1.1),
      vy: -0.4 - Math.random(),
      spin: (Math.random() - 0.5) * 3,
      tumbleX: Math.random() * Math.PI,
      tumbleZ: Math.random() * Math.PI,
      life: 1,
      landed: false,
    });
  }

  updateFalling(dt) {
    for (let i = this.falling.length - 1; i >= 0; i -= 1) {
      const block = this.falling[i];
      block.vy -= 23 * dt;
      block.x += block.vx * dt;
      block.y += block.vy * dt;
      block.z += block.vz * dt;
      block.tumbleX += block.spin * dt;
      block.tumbleZ += block.spin * 0.7 * dt;

      if (block.y < -16) {
        this.falling.splice(i, 1);
        continue;
      }
      if (block.vy < 0) {
        const cellX = Math.floor(block.x);
        const cellY = Math.floor(block.y);
        const cellZ = Math.floor(block.z);
        if (this.world.isSolid(cellX, cellY, cellZ)) {
          // Land on top of whatever is there and set back into the world as a block.
          const landY = cellY + 1;
          if (!this.world.isSolid(cellX, landY, cellZ) && landY < WORLD_Y) {
            this.world.set(cellX, landY, cellZ, block.type);
            this.callbacks.onLanded?.(cellX, landY, cellZ, block.type);
          }
          this.falling.splice(i, 1);
        }
      }
    }
  }

  /** A sector of the rim goes at once: 4 to 9 columns lose their tops together. */
  collapseSector(progress) {
    const bearing = Math.random() * Math.PI * 2;
    const span = 0.22 + progress * 0.2;
    const columns = 4 + Math.floor(Math.random() * 5);
    let broke = 0;
    for (let i = 0; i < columns; i += 1) {
      const rim = this.findRimColumn(bearing + (Math.random() - 0.5) * span);
      if (!rim) continue;
      const { x, z, top } = rim;
      const id = this.world.get(x, top, z);
      if (id !== AIR && this.takeBlock(x, top, z)) {
        this.callbacks.onEroded?.(x, top, z, id, true);
        broke += 1;
      }
      if (Math.random() < 0.7) this.dropColumn(x, z);
    }
    if (broke > 0) this.callbacks.onSector?.(broke);
  }

  /**
   * Anchors pull the original edge back out: one block per anchor per beat, only where the island
   * used to be and where something solid is close enough to knit onto.
   */
  regrowFromAnchors() {
    if (this.anchors.length === 0) return;
    const anchor = this.anchors[this.regrowIndex % this.anchors.length];
    this.regrowIndex += 1;
    const radius = this.fieldRadius;
    for (let attempt = 0; attempt < 26; attempt += 1) {
      const angle = Math.random() * Math.PI * 2;
      const r = Math.sqrt(Math.random()) * radius;
      const x = Math.round(anchor.x + Math.cos(angle) * r);
      const z = Math.round(anchor.z + Math.sin(angle) * r);
      const y = Math.round(anchor.y + (Math.random() - 0.35) * radius * 0.8);
      if (x < 1 || z < 1 || x >= this.world.width - 1 || z >= this.world.depth - 1 || y < 2 || y >= WORLD_Y - 1) continue;
      if (this.world.get(x, y, z) !== AIR) continue;
      const originalId = this.original[x + z * this.world.width + y * this.world.width * this.world.depth];
      if (originalId === AIR) continue;
      // Only outward faces of the island: the regrowth should repair the edge, not fill caves.
      const exposed = this.world.isSolid(x + 1, y, z) || this.world.isSolid(x - 1, y, z)
        || this.world.isSolid(x, y + 1, z) || this.world.isSolid(x, y - 1, z)
        || this.world.isSolid(x, y, z + 1) || this.world.isSolid(x, y, z - 1);
      if (!exposed) continue;
      this.world.set(x, y, z, originalId);
      this.regrown += 1;
      this.callbacks.onRegrew?.(x, y, z, originalId);
      return;
    }
  }

  clear() {
    this.falling.length = 0;
    this.anchors.length = 0;
  }
}
