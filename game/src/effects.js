// The bits that fly: dust and chips from broken and crumbling blocks, sparks when an anchor pushes
// the edge back out, and the cubes that break loose and tumble into the void. Simulation of where a
// falling block goes lives in crumble.js; this file only draws it.
import * as THREE from '../vendor/three.module.min.js';
import { BLOCKS } from './blocks.js';
import { tileUv } from './mesher.js';

const MAX_PARTICLES = 640;
const MAX_FALLING = 72;

function spriteTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = 32;
  canvas.height = 32;
  const ctx = canvas.getContext('2d');
  const gradient = ctx.createRadialGradient(16, 16, 1, 16, 16, 15);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.5, 'rgba(255,255,255,0.82)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 32, 32);
  return new THREE.CanvasTexture(canvas);
}

function blockBoxGeometry(tiles) {
  const geometry = new THREE.BoxGeometry(0.92, 0.92, 0.92);
  const uv = geometry.attributes.uv;
  const colors = new Float32Array(uv.count * 3);
  const faceTiles = [tiles.side, tiles.side, tiles.top, tiles.bottom, tiles.side, tiles.side];
  const shades = [0.84, 0.84, 1.0, 0.5, 0.94, 0.94];
  for (let f = 0; f < 6; f += 1) {
    const { u0, u1, v0, v1 } = tileUv(faceTiles[f]);
    for (let v = 0; v < 4; v += 1) {
      const i = f * 4 + v;
      uv.setXY(i, uv.getX(i) > 0.5 ? u1 : u0, uv.getY(i) > 0.5 ? v1 : v0);
      colors[i * 3] = shades[f];
      colors[i * 3 + 1] = shades[f];
      colors[i * 3 + 2] = shades[f];
    }
  }
  geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  return geometry;
}

export class Effects {
  constructor(scene, atlasTexture) {
    this.scene = scene;
    this.count = MAX_PARTICLES;
    this.positions = new Float32Array(this.count * 3);
    this.colors = new Float32Array(this.count * 3);
    this.velocities = new Float32Array(this.count * 3);
    this.life = new Float32Array(this.count);
    this.maxLife = new Float32Array(this.count);
    this.baseColor = new Float32Array(this.count * 3);
    this.gravity = new Float32Array(this.count);
    this.cursor = 0;
    this.positions.fill(-999);

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new THREE.BufferAttribute(this.colors, 3));
    this.pointMaterial = new THREE.PointsMaterial({
      size: 0.17,
      vertexColors: true,
      map: spriteTexture(),
      transparent: true,
      depthWrite: false,
      alphaTest: 0.04,
      fog: true,
    });
    this.points = new THREE.Points(geometry, this.pointMaterial);
    this.points.frustumCulled = false;
    scene.add(this.points);

    this.fallingGeometry = new Map();
    this.fallingMaterial = new THREE.MeshBasicMaterial({ map: atlasTexture, vertexColors: true });
    this.falling = [];
    this.fallingGroup = new THREE.Group();
    scene.add(this.fallingGroup);
    this.tempColor = new THREE.Color();
  }

  /** A puff of block-coloured chips. `color` is a css hex, `spread` widens the cone. */
  burst(x, y, z, color, { count = 10, speed = 3.2, spread = 0.5, life = 0.7, gravity = 9, jitter = 0.45 } = {}) {
    const tripled = new THREE.Color(color);
    for (let i = 0; i < count; i += 1) {
      const index = this.cursor;
      this.cursor = (this.cursor + 1) % this.count;
      const p = index * 3;
      this.positions[p] = x + (Math.random() - 0.5) * jitter;
      this.positions[p + 1] = y + (Math.random() - 0.5) * jitter;
      this.positions[p + 2] = z + (Math.random() - 0.5) * jitter;
      const theta = Math.random() * Math.PI * 2;
      const phi = Math.random() * spread;
      const v = speed * (0.4 + Math.random() * 0.8);
      this.velocities[p] = Math.cos(theta) * Math.cos(phi) * v;
      this.velocities[p + 1] = Math.sin(phi) * v + 0.8;
      this.velocities[p + 2] = Math.sin(theta) * Math.cos(phi) * v;
      const shade = 0.72 + Math.random() * 0.45;
      this.baseColor[p] = tripled.r * shade;
      this.baseColor[p + 1] = tripled.g * shade;
      this.baseColor[p + 2] = tripled.b * shade;
      this.colors[p] = this.baseColor[p];
      this.colors[p + 1] = this.baseColor[p + 1];
      this.colors[p + 2] = this.baseColor[p + 2];
      this.life[index] = life * (0.7 + Math.random() * 0.6);
      this.maxLife[index] = this.life[index];
      this.gravity[index] = gravity;
    }
  }

  burstBlock(x, y, z, blockId, count = 12, speed = 3.2) {
    const block = BLOCKS[blockId];
    this.burst(x + 0.5, y + 0.5, z + 0.5, block ? block.hue : '#8b919b', { count, speed });
  }

  /** Sparks that rise and fade: an anchor knitting the edge back together. */
  sparkle(x, y, z) {
    this.burst(x + 0.5, y + 0.6, z + 0.5, '#ffcf7a', { count: 6, speed: 1.1, spread: 1.4, life: 0.9, gravity: -1.6, jitter: 0.7 });
  }

  /** Push the render state of the tumbling cubes from the crumble system's list. */
  syncFalling(blocks) {
    while (this.falling.length < blocks.length && this.falling.length < MAX_FALLING) {
      const mesh = new THREE.Mesh(blockBoxGeometry(BLOCKS[2].tiles), this.fallingMaterial);
      mesh.visible = false;
      this.fallingGroup.add(mesh);
      this.falling.push(mesh);
    }
    for (let i = 0; i < this.falling.length; i += 1) {
      const mesh = this.falling[i];
      const block = blocks[i];
      if (!block) {
        mesh.visible = false;
        continue;
      }
      const key = block.type;
      if (mesh.userData.type !== key) {
        const blockDef = BLOCKS[key];
        if (blockDef) {
          if (!this.fallingGeometry.has(key)) this.fallingGeometry.set(key, blockBoxGeometry(blockDef.tiles));
          mesh.geometry = this.fallingGeometry.get(key);
        }
        mesh.userData.type = key;
      }
      mesh.visible = true;
      mesh.position.set(block.x + 0.5, block.y + 0.5, block.z + 0.5);
      mesh.rotation.set(block.tumbleX, block.spin, block.tumbleZ);
      const shrink = Math.min(1, block.life);
      mesh.scale.setScalar(0.6 + 0.4 * shrink);
    }
  }

  update(dt) {
    const positions = this.positions;
    const colors = this.colors;
    for (let i = 0; i < this.count; i += 1) {
      if (this.life[i] <= 0) continue;
      const p = i * 3;
      this.life[i] -= dt;
      if (this.life[i] <= 0) {
        positions[p] = -999;
        positions[p + 1] = -999;
        continue;
      }
      this.velocities[p + 1] -= this.gravity[i] * dt;
      this.velocities[p] *= 1 - dt * 1.2;
      this.velocities[p + 2] *= 1 - dt * 1.2;
      positions[p] += this.velocities[p] * dt;
      positions[p + 1] += this.velocities[p + 1] * dt;
      positions[p + 2] += this.velocities[p + 2] * dt;
      const fade = Math.max(0, this.life[i] / this.maxLife[i]);
      colors[p] = this.baseColor[p] * fade;
      colors[p + 1] = this.baseColor[p + 1] * fade;
      colors[p + 2] = this.baseColor[p + 2] * fade;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    this.points.geometry.attributes.color.needsUpdate = true;
  }

  clear() {
    this.life.fill(0);
    this.positions.fill(-999);
    this.points.geometry.attributes.position.needsUpdate = true;
    for (const mesh of this.falling) mesh.visible = false;
  }
}
