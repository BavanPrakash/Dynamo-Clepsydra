import { GAME_CONFIG } from '../core/config.js';
import { GAME_MODES } from '../core/state.js';
import { hitTestAudioToggleButton, hitTestMenuAudioToggleButton } from './layers/audio.js';
import {
  getMenuOverlayLayout,
  getResetCampaignConfirmLayout,
  hitTestMenuOverlayButton,
  hitTestResetCampaignConfirmButton
} from './layers/menuOverlay.js';
import { hitTestPauseOverlayButton } from './layers/pauseOverlay.js';
import {
  getTerminalOverlayLayout,
  hitTestTerminalOverlayButton,
  isPuzzleTerminalState,
  resolveTerminalOverlayContext
} from './layers/terminalOverlays.js';

export const CURSOR_TYPES = Object.freeze({
  DEFAULT: 'default',
  POINTER: 'pointer'
});

const CURSOR_SYNC_EVENTS = Object.freeze([
  'menu:screenChanged',
  'progression:reset',
  'level:loaded',
  'gate:enabledChanged',
  'gate:stateChanged'
]);

function isFiniteCoordinatePair(x, y) {
  return typeof x === 'number' && Number.isFinite(x) && typeof y === 'number' && Number.isFinite(y);
}

function findTopmostGateAtWorldPoint(gates, worldX, worldY) {
  if (!Array.isArray(gates) || !isFiniteCoordinatePair(worldX, worldY)) {
    return null;
  }
  for (let i = gates.length - 1; i >= 0; i -= 1) {
    const gate = gates[i];
    if (!gate || !isFiniteCoordinatePair(gate.x, gate.y)) {
      continue;
    }
    const halfW = (gate.width ?? GAME_CONFIG.gate.defaultWidth) * 0.5;
    const halfH = (gate.height ?? GAME_CONFIG.gate.defaultHeight) * 0.5;
    if (Math.abs(worldX - gate.x) <= halfW && Math.abs(worldY - gate.y) <= halfH) {
      return gate;
    }
  }
  return null;
}

function isGateClickable(gate, playerState, config = GAME_CONFIG) {
  if (!gate || !gate.enabled) {
    return false;
  }

  const requireProximity =
    config?.gate?.requireProximityForClick ?? GAME_CONFIG.gate.requireProximityForClick;
  if (!requireProximity) {
    return true;
  }

  if (!playerState || !isFiniteCoordinatePair(playerState.x, playerState.y)) {
    return true;
  }

  const range =
    typeof gate.range === 'number' && Number.isFinite(gate.range)
      ? gate.range
      : GAME_CONFIG.gate.defaultRange;
  return Math.hypot(gate.x - playerState.x, gate.y - playerState.y) <= range;
}

/**
 * Pure, testable cursor resolver across Menu, Terminal Overlays, Pause, and Gameplay.
 * Evaluates targets strictly from the active screen layer stack without mutating DOM or state.
 */
export function resolveCanvasCursor({
  state = null,
  pointer = null,
  camera = null,
  player = null,
  config = GAME_CONFIG
} = {}) {
  const snapshot = typeof state?.getSnapshot === 'function' ? state.getSnapshot() : state;
  if (!snapshot || !pointer || !pointer.inside || !isFiniteCoordinatePair(pointer.x, pointer.y)) {
    return CURSOR_TYPES.DEFAULT;
  }

  const mode = snapshot.mode;
  const canvasW = config?.canvasWidth ?? GAME_CONFIG.canvasWidth;
  const canvasH = config?.canvasHeight ?? GAME_CONFIG.canvasHeight;
  const audioEnabled = Boolean(snapshot.systems?.audio?.enabled);

  if (mode === GAME_MODES.MENU) {
    const menu = snapshot.systems?.menu;
    if (menu?.confirmResetOpen) {
      const confirmLayout = getResetCampaignConfirmLayout(canvasW, canvasH);
      return hitTestResetCampaignConfirmButton(pointer.x, pointer.y, confirmLayout)
        ? CURSOR_TYPES.POINTER
        : CURSOR_TYPES.DEFAULT;
    }

    if (audioEnabled && hitTestMenuAudioToggleButton(pointer.x, pointer.y, config)) {
      return CURSOR_TYPES.POINTER;
    }

    if (menu) {
      const menuLayout = getMenuOverlayLayout({
        screen: menu.screen,
        levels: menu.levels ?? [],
        progression: snapshot.progression ?? {
          unlockedLevel: menu.unlockedLevel ?? 1,
          totalLevels: menu.totalLevels ?? GAME_CONFIG.totalLevels,
          completedLevels: (menu.levels ?? []).filter((l) => l.completed).map((l) => l.number)
        },
        canvasWidth: canvasW,
        canvasHeight: canvasH
      });
      const hitBtn = hitTestMenuOverlayButton(pointer.x, pointer.y, menuLayout);
      if (hitBtn && !hitBtn.disabled) {
        return CURSOR_TYPES.POINTER;
      }
    }
    return CURSOR_TYPES.DEFAULT;
  }

  if (isPuzzleTerminalState(snapshot) || mode === GAME_MODES.COMPLETE) {
    if (audioEnabled && hitTestAudioToggleButton(pointer.x, pointer.y, config)) {
      return CURSOR_TYPES.POINTER;
    }

    const termContext = resolveTerminalOverlayContext(snapshot);
    const termLayout = getTerminalOverlayLayout(canvasW, canvasH, termContext);
    if (hitTestTerminalOverlayButton(pointer.x, pointer.y, config, termLayout)) {
      return CURSOR_TYPES.POINTER;
    }
    return CURSOR_TYPES.DEFAULT;
  }

  if (mode === GAME_MODES.PAUSED) {
    if (audioEnabled && hitTestAudioToggleButton(pointer.x, pointer.y, config)) {
      return CURSOR_TYPES.POINTER;
    }

    if (hitTestPauseOverlayButton(pointer.x, pointer.y, config)) {
      return CURSOR_TYPES.POINTER;
    }
    return CURSOR_TYPES.DEFAULT;
  }

  if (mode === GAME_MODES.RUNNING) {
    if (audioEnabled && hitTestAudioToggleButton(pointer.x, pointer.y, config)) {
      return CURSOR_TYPES.POINTER;
    }

    const gates = snapshot.systems?.gates?.gates;
    if (Array.isArray(gates) && gates.length > 0) {
      const worldPt =
        camera && typeof camera.screenToWorld === 'function'
          ? camera.screenToWorld(pointer.x, pointer.y)
          : { x: pointer.x, y: pointer.y };
      const hitGate = findTopmostGateAtWorldPoint(gates, worldPt.x, worldPt.y);
      const playerPos =
        typeof player?.getPosition === 'function'
          ? player.getPosition()
          : snapshot.systems?.player;
      if (hitGate && isGateClickable(hitGate, playerPos, config)) {
        return CURSOR_TYPES.POINTER;
      }
    }
    return CURSOR_TYPES.DEFAULT;
  }

  return CURSOR_TYPES.DEFAULT;
}

/**
 * Shared canvas cursor controller keeping `canvas.style.cursor` synchronized cleanly
 * without redundant style writes, flicker between adjacent interactive controls, or extra DOM listeners.
 */
export function createCursorManager({
  canvas = null,
  state = null,
  input = null,
  camera = null,
  player = null,
  events = null,
  config = GAME_CONFIG
} = {}) {
  let currentCursor = CURSOR_TYPES.DEFAULT;
  let unbindEvents = null;
  let destroyed = false;

  function applyCursor(nextCursor) {
    if (
      currentCursor !== nextCursor ||
      (canvas?.style && canvas.style.cursor !== nextCursor)
    ) {
      currentCursor = nextCursor;
      if (canvas?.style) {
        canvas.style.cursor = nextCursor;
      }
    }
    return currentCursor;
  }

  applyCursor(CURSOR_TYPES.DEFAULT);

  function sync() {
    if (destroyed) {
      return applyCursor(CURSOR_TYPES.DEFAULT);
    }
    const nextCursor = resolveCanvasCursor({
      state,
      pointer: input?.getPointer?.() ?? null,
      camera,
      player,
      config
    });
    return applyCursor(nextCursor);
  }

  function reset() {
    return applyCursor(CURSOR_TYPES.DEFAULT);
  }

  if (events && typeof events.on === 'function') {
    const offs = [];
    for (let i = 0; i < CURSOR_SYNC_EVENTS.length; i += 1) {
      offs.push(events.on(CURSOR_SYNC_EVENTS[i], sync));
    }
    unbindEvents = () => {
      for (let i = 0; i < offs.length; i += 1) {
        offs[i]();
      }
    };
  }

  function destroy() {
    destroyed = true;
    if (unbindEvents) {
      unbindEvents();
      unbindEvents = null;
    }
    reset();
  }

  return Object.freeze({
    sync,
    reset,
    destroy,
    getCursor: () => currentCursor
  });
}
