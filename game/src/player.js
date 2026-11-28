// The player's body in the block world: a small AABB that walks, jumps and falls, resolves its
// collisions one axis at a time, and reports when it steps, lands, or drops past the island into the
// void. Camera and crosshair live in the renderer and HUD.
import {
  GRAVITY, JUMP_SPEED, PLAYER_EYE, PLAYER_HALF_WIDTH, PLAYER_HEIGHT, RUN_SPEED, VOID_Y, WALK_SPEED,
} from './config.js';

const EPS = 1e-4;

export class Player {
  constructor(spawn) {
    this.halfWidth = PLAYER_HALF_WIDTH;
    this.height = PLAYER_HEIGHT;
    this.eye = PLAYER_EYE;
    this.yaw = 0;
    this.pitch = 0;
    this.spawn = { ...spawn };
    this.respawn(spawn);
  }

  respawn(spawn) {
    this.spawn = { ...spawn };
    this.x = spawn.x;
    this.y = spawn.y;
    this.z = spawn.z;
    this.vy = 0;
    this.onGround = true;
    this.walked = 0;
    this.bob = 0;
    this.viewBob = 0;
    this.falling = false;
  }

  /** Is the body's box free of solid blocks at this position? */
  boxFree(world, x, y, z) {
    const minX = Math.floor(x - this.halfWidth + EPS);
    const maxX = Math.floor(x + this.halfWidth - EPS);
    const minY = Math.floor(y + EPS);
    const maxY = Math.floor(y + this.height - EPS);
    const minZ = Math.floor(z - this.halfWidth + EPS);
    const maxZ = Math.floor(z + this.halfWidth - EPS);
    for (let bx = minX; bx <= maxX; bx += 1) {
      for (let by = minY; by <= maxY; by += 1) {
        for (let bz = minZ; bz <= maxZ; bz += 1) {
          if (world.isSolid(bx, by, bz)) return false;
        }
      }
    }
    return true;
  }

  /** True when the box overlaps a block: used before placing one into your own feet. */
  intersectsBlock(x, y, z) {
    const minX = x - this.halfWidth;
    const maxX = x + this.halfWidth;
    const minZ = z - this.halfWidth;
    const maxZ = z + this.halfWidth;
    return maxX > x && minX < x + 1 && maxZ > z && minZ < z + 1 && this.y + this.height > y && this.y < y + 1;
  }

  moveAxis(world, axis, amount) {
    if (amount === 0) return false;
    const old = this[axis];
    this[axis] += amount;
    if (this.boxFree(world, this.x, this.y, this.z)) return false;
    // Walk the move back in small steps to sit flush against the block.
    const step = Math.sign(amount) * 0.03;
    this[axis] = old;
    let moved = 0;
    while (Math.abs(moved) < Math.abs(amount)) {
      const next = moved + step;
      if (Math.abs(next) > Math.abs(amount)) break;
      this[axis] = old + next;
      if (!this.boxFree(world, this.x, this.y, this.z)) {
        this[axis] = old + moved;
        break;
      }
      moved = next;
    }
    return true;
  }

  /**
   * Advance the body. `controls` is wasd/jump/sprint; returns events the game reacts to (step,
   * landing, and falling out of the world).
   */
  update(dt, world, controls) {
    const events = { stepped: false, landed: false, crashed: false, fell: false };
    const speed = controls.sprint ? RUN_SPEED : WALK_SPEED;
    const sin = Math.sin(this.yaw);
    const cos = Math.cos(this.yaw);
    let forwardX = 0;
    let forwardZ = 0;
    if (controls.forward !== 0 || controls.strafe !== 0) {
      // Yaw 0 looks down -Z.
      forwardX = -sin * controls.forward + cos * controls.strafe;
      forwardZ = -cos * controls.forward - sin * controls.strafe;
      const length = Math.hypot(forwardX, forwardZ) || 1;
      forwardX = (forwardX / length) * speed * dt;
      forwardZ = (forwardZ / length) * speed * dt;
      this.walked += Math.hypot(forwardX, forwardZ);
      if (this.onGround && this.walked > 1.9) {
        this.walked = 0;
        events.stepped = true;
      }
      this.bob += dt * (controls.sprint ? 11 : 8.5);
    } else {
      this.bob *= Math.max(0, 1 - dt * 6);
    }

    this.moveAxis(world, 'x', forwardX);
    this.moveAxis(world, 'z', forwardZ);

    const wasFalling = this.vy < -6;
    this.vy -= GRAVITY * dt;
    if (this.vy < -38) this.vy = -38;
    const hit = this.moveAxis(world, 'y', this.vy * dt);
    if (hit) {
      if (this.vy < 0) {
        if (wasFalling) {
          events.landed = true;
          events.crashed = this.vy < -18;
        }
        this.onGround = true;
      }
      this.vy = 0;
    } else {
      this.onGround = false;
    }

    if (controls.jump && this.onGround) {
      this.vy = JUMP_SPEED;
      this.onGround = false;
    }

    this.viewBob = this.onGround ? Math.sin(this.bob) * 0.045 : 0;
    if (this.y < VOID_Y) events.fell = true;
    return events;
  }
}
