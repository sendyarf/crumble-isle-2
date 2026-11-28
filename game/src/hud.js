// The in-play HUD: lives, gems against the goal, the clock, the island-integrity meter, the hotbar
// with each block's own icon and count, the crosshair and its mining ring. It only reads game state.
import { GEM_GOAL, HOTBAR, START_LIVES } from './config.js';
import { ITEM_BLOCK } from './blocks.js';
import { makeBlockIcon } from './textureatlas.js';

function el(tag, className, text) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

function formatClock(seconds) {
  const total = Math.max(0, Math.ceil(seconds));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export class Hud {
  constructor(atlasCanvas) {
    this.root = document.getElementById('hud');
    this.livesBox = document.getElementById('lives');
    this.gemsText = document.getElementById('gems-text');
    this.gemBar = document.getElementById('gem-bar');
    this.clock = document.getElementById('clock');
    this.isleBar = document.getElementById('isle-bar');
    this.isleText = document.getElementById('isle-text');
    this.anchorText = document.getElementById('anchor-text');
    this.hotbar = document.getElementById('hotbar');
    this.slotName = document.getElementById('slot-name');
    this.mineRing = document.getElementById('mine-ring');
    this.toast = document.getElementById('toast');
    this.hint = document.getElementById('look-hint');
    this.hurt = document.getElementById('hurt');
    this.slots = [];
    this.toastTimer = 0;
    this.hurtTimer = 0;

    this.lives = [];
    for (let i = 0; i < START_LIVES; i += 1) {
      const life = el('span', 'life');
      this.livesBox.appendChild(life);
      this.lives.push(life);
    }

    HOTBAR.forEach((item, index) => {
      const slot = el('div', 'slot');
      const icon = makeBlockIcon(atlasCanvas, ITEM_BLOCK[item], 54);
      icon.className = 'slot-icon';
      const count = el('span', 'slot-count', '0');
      const key = el('span', 'slot-key', String(index + 1));
      slot.append(icon, count, key);
      slot.addEventListener('click', () => {
        this.pickHandler?.(index);
      });
      this.hotbar.appendChild(slot);
      this.slots.push({ node: slot, count });
    });
  }

  setMode(mode) {
    this.root.classList.toggle('visible', mode === 'play' || mode === 'paused');
    document.getElementById('crosshair').classList.toggle('visible', mode === 'play');
  }

  showToast(text) {
    this.toast.textContent = text;
    this.toast.classList.add('show');
    this.toastTimer = 2.4;
  }

  flashHurt() {
    this.hurt.classList.add('on');
    this.hurtTimer = 0.5;
  }

  update(game, dt) {
    const { run } = game;
    for (let i = 0; i < this.lives.length; i += 1) this.lives[i].classList.toggle('dead', i >= run.lives);
    this.gemsText.textContent = `${run.gems} / ${GEM_GOAL}`;
    this.gemBar.style.width = `${Math.min(100, (run.gems / GEM_GOAL) * 100)}%`;
    const clock = formatClock(run.timeLeft);
    this.clock.textContent = clock;
    this.clock.classList.toggle('low', run.timeLeft <= 30);
    this.clock.classList.toggle('critical', run.timeLeft <= 10);
    const integrity = Math.round(game.crumble.integrity * 100);
    this.isleBar.style.width = `${integrity}%`;
    this.isleBar.classList.toggle('low', integrity <= 55);
    this.isleBar.classList.toggle('critical', integrity <= 30);
    this.isleText.textContent = `${integrity}%`;
    this.anchorText.textContent = `anchors ${game.crumble.anchors.length}`;
    for (let i = 0; i < this.slots.length; i += 1) {
      const item = HOTBAR[i];
      const slot = this.slots[i];
      slot.node.classList.toggle('selected', i === run.slot);
      slot.count.textContent = run.inventory[item] ?? 0;
      slot.node.classList.toggle('empty', (run.inventory[item] ?? 0) <= 0);
    }
    this.slotName.textContent = game.hotbarName();
    const mining = run.mining;
    const progress = mining ? mining.progress : 0;
    this.mineRing.style.background = progress > 0
      ? `conic-gradient(#ffd479 ${progress * 360}deg, rgba(255,255,255,0.16) 0deg)`
      : 'transparent';
    this.hint.classList.toggle('show', game.mode === 'play' && !game.inputLocked);

    if (this.toastTimer > 0) {
      this.toastTimer -= dt;
      if (this.toastTimer <= 0) this.toast.classList.remove('show');
    }
    if (this.hurtTimer > 0) {
      this.hurtTimer -= dt;
      if (this.hurtTimer <= 0) this.hurt.classList.remove('on');
    }
  }
}

