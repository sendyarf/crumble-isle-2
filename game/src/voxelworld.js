// The voxel store: a flat byte per cell, chunk dirty flags for the mesher, and the DDA rays the
// player mines and places with. No rendering here, so the crumble system can move blocks fast.
import { CHUNK_SIZE, WORLD_X, WORLD_Y, WORLD_Z } from './config.js';
import { AIR, isSolid } from './blocks.js';

export class VoxelWorld {
  constructor(blocks) {
    this.width = WORLD_X;
    this.height = WORLD_Y;
    this.depth = WORLD_Z;
    this.blocks = blocks;
    this.chunksX = Math.ceil(WORLD_X / CHUNK_SIZE);
    this.chunksZ = Math.ceil(WORLD_Z / CHUNK_SIZE);
    this.dirty = new Set();
    this.solidCount = 0;
    for (let i = 0; i < blocks.length; i += 1) if (blocks[i] !== AIR) this.solidCount += 1;
  }

  index(x, y, z) {
    return x + z * this.width + y * this.width * this.depth;
  }

  inside(x, y, z) {
    return x >= 0 && y >= 0 && z >= 0 && x < this.width && y < this.height && z < this.depth;
  }

  get(x, y, z) {
    if (!this.inside(x, y, z)) return AIR;
    return this.blocks[this.index(x, y, z)];
  }

  isSolid(x, y, z) {
    return isSolid(this.get(x, y, z));
  }

  chunkKey(cx, cz) {
    return cx + cz * this.chunksX;
  }

  markDirty(x, y, z) {
    const cx = Math.floor(x / CHUNK_SIZE);
    const cz = Math.floor(z / CHUNK_SIZE);
    this.dirty.add(this.chunkKey(cx, cz));
    // A face on a chunk border is drawn by the neighbour, so wake the neighbours too.
    const lx = x % CHUNK_SIZE;
    const lz = z % CHUNK_SIZE;
    if (lx === 0 && cx > 0) this.dirty.add(this.chunkKey(cx - 1, cz));
    if (lx === CHUNK_SIZE - 1 && cx < this.chunksX - 1) this.dirty.add(this.chunkKey(cx + 1, cz));
    if (lz === 0 && cz > 0) this.dirty.add(this.chunkKey(cx, cz - 1));
    if (lz === CHUNK_SIZE - 1 && cz < this.chunksZ - 1) this.dirty.add(this.chunkKey(cx, cz + 1));
  }

  set(x, y, z, id) {
    if (!this.inside(x, y, z)) return false;
    const i = this.index(x, y, z);
    const was = this.blocks[i];
    if (was === id) return false;
    this.blocks[i] = id;
    if (was !== AIR && id === AIR) this.solidCount -= 1;
    else if (was === AIR && id !== AIR) this.solidCount += 1;
    this.markDirty(x, y, z);
    return true;
  }

  /** Topmost solid y in a column, or -1 when the column is void. */
  topSolidY(x, z) {
    if (x < 0 || z < 0 || x >= this.width || z >= this.depth) return -1;
    for (let y = this.height - 1; y >= 0; y -= 1) {
      if (this.blocks[this.index(x, y, z)] !== AIR) return y;
    }
    return -1;
  }

  /** Lowest solid y in a column, or -1 when the column is void. */
  bottomSolidY(x, z) {
    if (x < 0 || z < 0 || x >= this.width || z >= this.depth) return -1;
    for (let y = 0; y < this.height; y += 1) {
      if (this.blocks[this.index(x, y, z)] !== AIR) return y;
    }
    return -1;
  }

  /**
   * The first solid block a ray meets, as Minecraft-ish DDA over the grid. Returns the cell, the
   * face normal it was hit from, and the distance.
   */
  raycast(origin, direction, maxDistance) {
    let x = Math.floor(origin.x);
    let y = Math.floor(origin.y);
    let z = Math.floor(origin.z);
    const stepX = Math.sign(direction.x);
    const stepY = Math.sign(direction.y);
    const stepZ = Math.sign(direction.z);
    const deltaX = direction.x === 0 ? Infinity : Math.abs(1 / direction.x);
    const deltaY = direction.y === 0 ? Infinity : Math.abs(1 / direction.y);
    const deltaZ = direction.z === 0 ? Infinity : Math.abs(1 / direction.z);
    const fracX = origin.x - x;
    const fracY = origin.y - y;
    const fracZ = origin.z - z;
    let maxX = stepX > 0 ? (1 - fracX) * deltaX : fracX * deltaX;
    let maxY = stepY > 0 ? (1 - fracY) * deltaY : fracY * deltaY;
    let maxZ = stepZ > 0 ? (1 - fracZ) * deltaZ : fracZ * deltaZ;
    let normal = { x: 0, y: 0, z: 0 };
    let distance = 0;

    // The cell the camera sits in counts, so mining a block you stand against still works.
    if (this.isSolid(x, y, z)) return { x, y, z, normal, distance: 0 };

    for (let guard = 0; guard < 128; guard += 1) {
      if (maxX < maxY && maxX < maxZ) {
        x += stepX;
        distance = maxX;
        maxX += deltaX;
        normal = { x: -stepX, y: 0, z: 0 };
      } else if (maxY < maxZ) {
        y += stepY;
        distance = maxY;
        maxY += deltaY;
        normal = { x: 0, y: -stepY, z: 0 };
      } else {
        z += stepZ;
        distance = maxZ;
        maxZ += deltaZ;
        normal = { x: 0, y: 0, z: -stepZ };
      }
      if (distance > maxDistance) return null;
      if (y < -4 || y > this.height + 4) return null;
      if (this.isSolid(x, y, z)) return { x, y, z, normal, distance };
    }
    return null;
  }
}
