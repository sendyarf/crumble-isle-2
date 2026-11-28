// The Three.js side of the game and nothing else: the dusk sky over the void, one merged mesh per
// volume chunk, the block highlight, and the crack overlay that plays while you mine. Simulation
// never happens here.
import * as THREE from '../vendor/three.module.min.js';
import { CHUNK_SIZE } from './config.js';
import { buildChunkGeometry } from './mesher.js';
import { buildAtlasCanvas, buildCrackCanvas, makeRandom } from './textureatlas.js';

const CRACK_STAGES = 4;

function colorOf(hex) {
  return new THREE.Color(hex);
}

export class Renderer {
  constructor(canvas) {
    this.canvas = canvas;
    this.atlasCanvas = buildAtlasCanvas();
    this.atlasTexture = new THREE.CanvasTexture(this.atlasCanvas);
    this.atlasTexture.magFilter = THREE.NearestFilter;
    this.atlasTexture.minFilter = THREE.NearestFilter;
    this.atlasTexture.generateMipmaps = false;
    this.atlasTexture.colorSpace = THREE.SRGBColorSpace;

    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.75));
    this.renderer.setClearColor(0x0a0d16, 1);

    this.scene = new THREE.Scene();
    this.scene.fog = new THREE.Fog(colorOf('#18213a'), 62, 210);

    this.camera = new THREE.PerspectiveCamera(74, 1, 0.08, 900);
    this.camera.rotation.order = 'YXZ';

    this.material = new THREE.MeshBasicMaterial({ map: this.atlasTexture, vertexColors: true });
    this.chunkMeshes = new Map();
    this.chunkFaces = 0;

    this.buildSky();
    this.buildHighlight();
    this.buildCrack();
    this.resize();
  }

  /** A dusk gradient sphere: near-black void below, a bruise of sunset at the rim, cold sky above. */
  buildSky() {
    const geometry = new THREE.SphereGeometry(520, 32, 20);
    const colors = [];
    const position = geometry.attributes.position;
    // Stops from the nadir up: a dark void, a bruise of light under the island, dusk at the
    // horizon, then cold blue overhead. Smoothed between stops so there is no hard band.
    const stops = [
      { y: -1.0, color: colorOf('#04060a') },
      { y: -0.28, color: colorOf('#120f1c') },
      { y: -0.02, color: colorOf('#7d5a6e') },
      { y: 0.3, color: colorOf('#3b3352') },
      { y: 0.75, color: colorOf('#101c38') },
      { y: 1.0, color: colorOf('#04070f') },
    ];
    const temp = new THREE.Color();
    const ease = (v) => v * v * (3 - 2 * v);
    for (let i = 0; i < position.count; i += 1) {
      const t = position.getY(i) / 520; // -1 at the nadir, 1 at the zenith
      let a = stops[0];
      let b = stops[stops.length - 1];
      for (let s = 0; s < stops.length - 1; s += 1) {
        if (t >= stops[s].y && t <= stops[s + 1].y) {
          a = stops[s];
          b = stops[s + 1];
          break;
        }
      }
      const span = Math.max(1e-5, b.y - a.y);
      temp.copy(a.color).lerp(b.color, ease(Math.max(0, Math.min(1, (t - a.y) / span))));
      colors.push(temp.r, temp.g, temp.b);
    }
    geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
    const material = new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide, fog: false, depthWrite: false });
    this.sky = new THREE.Mesh(geometry, material);
    this.sky.frustumCulled = false;
    this.scene.add(this.sky);

    // A scatter of far stars, mostly above the horizon.
    const rand = makeRandom(0x5712);
    const starPositions = [];
    for (let i = 0; i < 420; i += 1) {
      const theta = rand() * Math.PI * 2;
      const phi = Math.acos(1 - rand() * 1.25);
      const r = 470;
      const y = Math.cos(phi) * r;
      if (y < 8) continue;
      starPositions.push(Math.sin(phi) * Math.cos(theta) * r, y, Math.sin(phi) * Math.sin(theta) * r);
    }
    const starGeometry = new THREE.BufferGeometry();
    starGeometry.setAttribute('position', new THREE.Float32BufferAttribute(starPositions, 3));
    const stars = new THREE.Points(
      starGeometry,
      new THREE.PointsMaterial({ color: 0xcfdcff, size: 1.7, sizeAttenuation: false, transparent: true, opacity: 0.75, fog: false, depthWrite: false }),
    );
    stars.frustumCulled = false;
    this.scene.add(stars);
  }

  buildHighlight() {
    const box = new THREE.BoxGeometry(1.006, 1.006, 1.006);
    const edges = new THREE.EdgesGeometry(box);
    box.dispose();
    this.highlight = new THREE.LineSegments(
      edges,
      new THREE.LineBasicMaterial({ color: 0x0b0f16, transparent: true, opacity: 0.62, fog: false }),
    );
    this.highlight.visible = false;
    this.scene.add(this.highlight);
  }

  buildCrack() {
    const canvas = buildCrackCanvas();
    this.crackMaterials = [];
    for (let stage = 0; stage < CRACK_STAGES; stage += 1) {
      const texture = new THREE.CanvasTexture(canvas);
      texture.magFilter = THREE.NearestFilter;
      texture.minFilter = THREE.NearestFilter;
      texture.generateMipmaps = false;
      texture.wrapS = THREE.ClampToEdgeWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      texture.repeat.set(1 / CRACK_STAGES, 1);
      texture.offset.set(stage / CRACK_STAGES, 0);
      texture.colorSpace = THREE.SRGBColorSpace;
      this.crackMaterials.push(new THREE.MeshBasicMaterial({
        map: texture,
        transparent: true,
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        opacity: 0.95,
      }));
    }
    this.crack = new THREE.Mesh(new THREE.PlaneGeometry(1.01, 1.01), this.crackMaterials[0]);
    this.crack.visible = false;
    this.crack.renderOrder = 2;
    this.scene.add(this.crack);
  }

  /**
   * Put the crack overlay on a block face. `stage` is 0..1; `normal` picks the face it sits on so
   * the player can watch a block come apart under the crosshair.
   */
  showCrack(x, y, z, normal, progress) {
    if (!normal || progress <= 0.02) {
      this.crack.visible = false;
      return;
    }
    const stage = Math.min(CRACK_STAGES - 1, Math.floor(progress * CRACK_STAGES));
    this.crack.material = this.crackMaterials[stage];
    const eps = 0.504;
    this.crack.position.set(x + 0.5 + normal.x * eps, y + 0.5 + normal.y * eps, z + 0.5 + normal.z * eps);
    if (normal.x !== 0) this.crack.rotation.set(0, (normal.x * Math.PI) / 2, 0);
    else if (normal.y !== 0) this.crack.rotation.set((normal.y * Math.PI) / 2, 0, 0);
    else this.crack.rotation.set(0, normal.z > 0 ? 0 : Math.PI, 0);
    this.crack.visible = true;
  }

  hideCrack() {
    this.crack.visible = false;
  }

  showHighlight(hit) {
    if (!hit) {
      this.highlight.visible = false;
      return;
    }
    this.highlight.position.set(hit.x + 0.5, hit.y + 0.5, hit.z + 0.5);
    this.highlight.visible = true;
  }

  /** Replace one chunk's mesh from the world. */
  buildChunk(world, cx, cz) {
    const key = cx + cz * world.chunksX;
    const existing = this.chunkMeshes.get(key);
    if (existing) {
      this.scene.remove(existing);
      existing.geometry.dispose();
      this.chunkMeshes.delete(key);
    }
    const data = buildChunkGeometry(world, cx, cz);
    if (!data) return;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(data.positions, 3));
    geometry.setAttribute('uv', new THREE.BufferAttribute(data.uvs, 2));
    geometry.setAttribute('color', new THREE.BufferAttribute(data.colors, 3));
    geometry.setIndex(new THREE.BufferAttribute(data.indices, 1));
    geometry.computeBoundingSphere();
    const mesh = new THREE.Mesh(geometry, this.material);
    mesh.position.set(cx * CHUNK_SIZE, 0, cz * CHUNK_SIZE);
    mesh.matrixAutoUpdate = false;
    mesh.updateMatrix();
    this.scene.add(mesh);
    this.chunkMeshes.set(key, mesh);
    this.chunkFaces += data.faces;
  }

  /** Rebuild every chunk (world start), or a budgeted slice of the dirty ones while playing. */
  rebuildChunks(world, budget = Infinity) {
    if (world.dirty.size === 0) return;
    let built = 0;
    for (const key of Array.from(world.dirty)) {
      if (built >= budget) break;
      world.dirty.delete(key);
      const cx = key % world.chunksX;
      const cz = Math.floor(key / world.chunksX);
      this.buildChunk(world, cx, cz);
      built += 1;
    }
  }

  applyCamera(player, shakeX = 0, shakeY = 0) {
    this.camera.position.set(player.x, player.y + player.eye + (player.viewBob ?? 0), player.z);
    this.camera.rotation.set(player.pitch + shakeY, player.yaw + shakeX, 0);
  }

  setCinematicCamera(position, lookAt) {
    this.camera.position.set(position.x, position.y, position.z);
    this.lookTarget = this.lookTarget ?? new THREE.Vector3();
    this.lookTarget.set(lookAt.x, lookAt.y, lookAt.z);
    this.camera.lookAt(this.lookTarget);
  }

  resize() {
    const width = window.innerWidth;
    const height = window.innerHeight;
    this.renderer.setSize(width, height, false);
    this.camera.aspect = width / Math.max(1, height);
    this.camera.updateProjectionMatrix();
  }

  draw() {
    this.renderer.render(this.scene, this.camera);
  }
}

