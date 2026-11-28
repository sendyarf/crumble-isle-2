// Turns a 16-column chunk of the voxel grid into one BufferGeometry: only faces that touch air get
// built, each face samples its own tile in the atlas, and every vertex carries a baked shade plus
// ambient occlusion so the island reads as solid without a single light in the scene.
import { CHUNK_SIZE } from './config.js';
import { AIR, BLOCKS } from './blocks.js';

const ATLAS_TILES = 8;
const ATLAS_PIXELS = 256;
const INSET_U = 0.35 / ATLAS_PIXELS;

/** Faces with their winding, the axes their corners span, and how much sky each one catches. */
const FACES = [
  { n: [1, 0, 0], a: [0, 0, 1], b: [0, 1, 0], shade: 0.76, corners: [[1, 0, 1], [1, 0, 0], [1, 1, 0], [1, 1, 1]] },
  { n: [-1, 0, 0], a: [0, 0, 1], b: [0, 1, 0], shade: 0.76, corners: [[0, 0, 0], [0, 0, 1], [0, 1, 1], [0, 1, 0]] },
  { n: [0, 1, 0], a: [1, 0, 0], b: [0, 0, 1], shade: 1.0, corners: [[0, 1, 1], [1, 1, 1], [1, 1, 0], [0, 1, 0]] },
  { n: [0, -1, 0], a: [1, 0, 0], b: [0, 0, 1], shade: 0.44, corners: [[0, 0, 0], [1, 0, 0], [1, 0, 1], [0, 0, 1]] },
  { n: [0, 0, 1], a: [1, 0, 0], b: [0, 1, 0], shade: 0.88, corners: [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]] },
  { n: [0, 0, -1], a: [1, 0, 0], b: [0, 1, 0], shade: 0.88, corners: [[1, 0, 0], [0, 0, 0], [0, 1, 0], [1, 1, 0]] },
];

const UVS = [[0, 0], [1, 0], [1, 1], [0, 1]];

export function tileUv(tile) {
  const col = tile % ATLAS_TILES;
  const row = Math.floor(tile / ATLAS_TILES);
  const u0 = col / ATLAS_TILES + INSET_U;
  const u1 = (col + 1) / ATLAS_TILES - INSET_U;
  // The texture is flipped on upload, so row 0 of the canvas is the top of the face.
  const v1 = 1 - row / ATLAS_TILES - INSET_U;
  const v0 = 1 - (row + 1) / ATLAS_TILES + INSET_U;
  return { u0, u1, v0, v1 };
}

/** Classic three-cell ambient occlusion: a corner is dark when its two neighbours crowd it. */
function occlusion(world, bx, by, bz, face, cx, cy, cz) {
  const [ax, ay, az] = face.a;
  const [bx2, by2, bz2] = face.b;
  const sa = cx ? 1 : -1;
  const sb = cy ? 1 : -1;
  const nx = bx + face.n[0];
  const ny = by + face.n[1];
  const nz = bz + face.n[2];
  const s1 = world.isSolid(nx + ax * sa, ny + ay * sa, nz + az * sa) ? 1 : 0;
  const s2 = world.isSolid(nx + bx2 * sb, ny + by2 * sb, nz + bz2 * sb) ? 1 : 0;
  const corner = world.isSolid(nx + ax * sa + bx2 * sb, ny + ay * sa + by2 * sb, nz + az * sa + bz2 * sb) ? 1 : 0;
  if (s1 && s2) return 0;
  return 3 - (s1 + s2 + corner);
}

/**
 * Build the geometry for chunk (cx, cz). Returns null for an empty chunk. The mesh is expected to
 * sit at (cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE).
 */
export function buildChunkGeometry(world, cx, cz) {
  const positions = [];
  const uvs = [];
  const colors = [];
  const indices = [];
  const x0 = cx * CHUNK_SIZE;
  const z0 = cz * CHUNK_SIZE;

  for (let lz = 0; lz < CHUNK_SIZE; lz += 1) {
    const z = z0 + lz;
    for (let lx = 0; lx < CHUNK_SIZE; lx += 1) {
      const x = x0 + lx;
      for (let y = 0; y < world.height; y += 1) {
        const id = world.blocks[x + z * world.width + y * world.width * world.depth];
        if (id === AIR) continue;
        const block = BLOCKS[id];
        if (!block) continue;
        for (let f = 0; f < FACES.length; f += 1) {
          const face = FACES[f];
          if (world.isSolid(x + face.n[0], y + face.n[1], z + face.n[2])) continue;
          const tile = face.n[1] > 0 ? block.tiles.top : face.n[1] < 0 ? block.tiles.bottom : block.tiles.side;
          const { u0, u1, v0, v1 } = tileUv(tile);
          const base = positions.length / 3;
          for (let v = 0; v < 4; v += 1) {
            const c = face.corners[v];
            // Local to the chunk: the mesh is moved into place by the renderer.
            positions.push(lx + c[0], y + c[1], lz + c[2]);
            const uv = UVS[v];
            uvs.push(u0 + (u1 - u0) * uv[0], v0 + (v1 - v0) * uv[1]);
            const ao = occlusion(world, x, y, z, face, c[0], c[1], c[2]);
            const light = (0.6 + ao * 0.1333) * face.shade;
            colors.push(light, light, light);
          }
          indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
        }
      }
    }
  }

  if (indices.length === 0) return null;
  // Plain arrays out: the renderer owns the Three.js objects, this file only knows geometry.
  return {
    positions: new Float32Array(positions),
    uvs: new Float32Array(uvs),
    colors: new Float32Array(colors),
    indices: new Uint32Array(indices),
    faces: indices.length / 6,
  };
}
