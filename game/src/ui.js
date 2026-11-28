// The screens around the game: the title card with how to play and the controls, the pause card,
// and the two endings, each with a button that starts a fresh island. It shows and hides panels and
// hands clicks back to main through one callback.
import { GEM_GOAL, ROUND_SECONDS } from './config.js';

const MODE_PANELS = {
  title: 'panel-title',
  paused: 'panel-paused',
  won: 'panel-won',
  lost: 'panel-lost',
};

function formatClock(seconds) {
  const total = Math.max(0, Math.round(seconds));
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`;
}

export class Ui {
  constructor(handlers) {
    this.handlers = handlers;
    this.panels = Object.fromEntries(Object.values(MODE_PANELS).map((id) => [id, document.getElementById(id)]));
    this.overlay = document.getElementById('overlay');
    this.mode = 'title';
    this.best = 0;

    document.getElementById('btn-start').addEventListener('click', () => handlers.start());
    document.getElementById('btn-resume').addEventListener('click', () => handlers.resume());
    document.getElementById('btn-restart').addEventListener('click', () => handlers.restart());
    document.getElementById('btn-again-win').addEventListener('click', () => handlers.restart());
    document.getElementById('btn-again-lose').addEventListener('click', () => handlers.restart());
    document.getElementById('btn-mute').addEventListener('click', () => handlers.mute());
  }

  setMode(mode, game) {
    this.mode = mode;
    this.overlay.classList.toggle('hidden', mode === 'play');
    this.overlay.dataset.mode = mode;
    for (const [panelMode, id] of Object.entries(MODE_PANELS)) {
      this.panels[id].classList.toggle('active', panelMode === mode);
    }
    document.body.classList.toggle('playing', mode === 'play');
    if (mode === 'won' || mode === 'lost') this.fillEnding(mode, game);
  }

  fillEnding(mode, game) {
    const { run } = game;
    const stats = document.getElementById(mode === 'won' ? 'won-stats' : 'lost-stats');
    const survived = Math.min(ROUND_SECONDS, Math.round(run.elapsed));
    const rows = [];
    if (mode === 'won') rows.push(`<span><b>${run.gems}</b> of ${GEM_GOAL} gems</span>`);
    rows.push(`<span><b>${formatClock(survived)}</b> survived</span>`);
    rows.push(`<span><b>${Math.round(game.crumble.integrity * 100)}%</b> isle left</span>`);
    rows.push(`<span><b>${run.blocksMined}</b> blocks mined, <b>${run.blocksPlaced}</b> placed</span>`);
    stats.innerHTML = rows.join('');
    if (mode === 'won') {
      const score = run.gems * 100 + Math.round(game.crumble.integrity * 900) + run.lives * 250;
      run.score = score;
      document.getElementById('won-score').textContent = String(score);
      document.getElementById('won-best').textContent = this.best > 0 ? `best ${this.best}` : '';
    } else {
      document.getElementById('lost-reason').textContent = run.loseReason;
      document.getElementById('lost-gems').textContent = `${run.gems} / ${GEM_GOAL} gems`;
    }
  }

  setBest(best) {
    this.best = best;
  }
}
