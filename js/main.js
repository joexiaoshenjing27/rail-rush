import { SaveManager } from './save.js';
import { InputManager } from './input.js';
import { AudioManager } from './audio.js';
import { UIManager } from './ui.js';
import { Game, GameState } from './game.js';

const save = new SaveManager();
const audio = new AudioManager(save);
const input = new InputManager();
const ui = new UIManager(save, audio);

const canvas = document.getElementById('game-canvas');
const game = new Game({ canvas, save, input, audio, ui });

// Wire UI button callbacks
ui.setActions({
  onPlay: () => game.startRun(),
  onPause: () => game.pause(),
  onResume: () => game.resume(),
  onMenu: () => game.returnToMenu(),
  onRevive: () => game.tryRevive(),
  onSkipRevive: () => game.skipRevive(),
  onToggleMute: () => {
    audio.unlock();
    const muted = audio.toggleMute();
    ui.setMuteIcon(muted);
  },
  onQualityChange: () => game.applyQuality(),
  onCharacterChange: () => game.refreshCharacterModel(),
  onSaveImported: () => {
    game.missions.ensureMissions();
    game.applyQuality();
    game.refreshCharacterModel();
    audio.applySettings();
  },
});

// Wire Keyboard & Touch Input callbacks
input.setHandlers({
  onAnyUserGesture: () => audio.unlock(),
  onToggleMute: () => {
    const muted = audio.toggleMute();
    ui.setMuteIcon(muted);
  },
  onPauseOrBack: () => {
    if (ui.openModalId) {
      ui.closeModal();
      return;
    }
    if (game.state === GameState.RUNNING) {
      game.pause();
    } else if (game.state === GameState.PAUSED) {
      game.resume();
    }
  },
  onQuickRestart: () => {
    if (
      game.state === GameState.RUNNING ||
      game.state === GameState.PAUSED ||
      game.state === GameState.GAMEOVER
    ) {
      game.startRun();
    }
  },
  onConfirm: () => {
    if (ui.openModalId) return;
    if (game.state === GameState.MENU) {
      ui.triggerFocusedMenuButton();
    } else if (game.state === GameState.GAMEOVER) {
      game.startRun();
    } else if (game.state === GameState.REVIVE) {
      if (!game.tryRevive()) {
        game.skipRevive();
      }
    } else if (game.state === GameState.PAUSED) {
      game.resume();
    }
  },
  isMenuNavigationActive: () => game.state === GameState.MENU && !ui.openModalId,
  onMenuMove: (delta) => ui.moveMenuFocus(delta),
  onGameplayAction: (action) => game.handleGameplayAction(action),
  onWindowBlur: () => {
    if (game.state === GameState.RUNNING) {
      game.pause();
    }
  },
});

// Initial view
ui.showMainMenu();

window.addEventListener('resize', () => game.handleResize());

// Main Animation Loop (capped dt <= 0.05s)
let lastTime = performance.now();
let fpsFrames = 0;
let fpsLastCheck = lastTime;

function frame(now) {
  const dt = Math.min(0.05, Math.max(0.001, (now - lastTime) / 1000));
  lastTime = now;

  game.update(dt);

  fpsFrames += 1;
  if (now - fpsLastCheck >= 500) {
    const fps = Math.round((fpsFrames * 1000) / (now - fpsLastCheck));
    ui.updateFPS(fps);
    fpsFrames = 0;
    fpsLastCheck = now;
  }

  requestAnimationFrame(frame);
}

requestAnimationFrame(frame);
