import { GAME_CONFIG } from '../../core/config.js';
import { GAME_MODES } from '../../core/state.js';
import { drawIndustrialPanel } from './primitives.js';

function isInsideRect(x, y, rect) {
  if (typeof x !== 'number' || !Number.isFinite(x) || typeof y !== 'number' || !Number.isFinite(y)) {
    return false;
  }
  return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
}

/**
 * Computes screen-space geometry for the compact audio mute/unmute pill
 * positioned between the Flywheel HUD and Objectives HUD without overlap.
 */
export function getAudioHudLayout(config = GAME_CONFIG, options = {}) {
  const width = options.width ?? 92;
  const height = options.height ?? 24;
  const x = options.x ?? 286;
  const y = options.y ?? 14;
  return Object.freeze({ x, y, width, height });
}

/**
 * Computes screen-space geometry for the compact audio mute/unmute pill on MENU screens,
 * anchored in the top-right corner clear of Title, Level Select, and Controls panels.
 */
export function getMenuAudioHudLayout(config = GAME_CONFIG, options = {}) {
  const canvasWidth = config?.canvasWidth ?? GAME_CONFIG.canvasWidth;
  const width = options.width ?? 92;
  const height = options.height ?? 24;
  const x = options.x ?? Math.max(16, canvasWidth - width - 16);
  const y = options.y ?? 14;
  return Object.freeze({ x, y, width, height });
}

/**
 * Hit-tests screen-space coordinates against the gameplay/overlay audio mute pill button.
 */
export function hitTestAudioToggleButton(x, y, config = GAME_CONFIG, options = {}) {
  return isInsideRect(x, y, getAudioHudLayout(config, options));
}

/**
 * Hit-tests screen-space coordinates against the campaign menu audio mute pill button.
 */
export function hitTestMenuAudioToggleButton(x, y, config = GAME_CONFIG, options = {}) {
  return isInsideRect(x, y, getMenuAudioHudLayout(config, options));
}

/**
 * Handles `toggleMute` keyboard shortcuts and audio pill pointer clicks consistently
 * across all game modes without triggering duplicate toggles or underlying click bleed-through.
 */
export function handleAudioToggleInput(ctx, audio, config = GAME_CONFIG) {
  if (!audio || !audio.isEnabled?.()) {
    return null;
  }

  const input = ctx?.input;
  const state = ctx?.state;
  const muteAction = config?.audio?.muteAction ?? GAME_CONFIG.audio.muteAction ?? 'toggleMute';

  if (input?.wasActionPressed?.(muteAction)) {
    audio.toggleMuted?.();
    audio.syncState?.(state);
    return 'audio-toggled-key';
  }

  if (input?.wasPointerPressed?.(0)) {
    const pointer = input.getPointer?.();
    const inMenu = state?.getMode?.() === GAME_MODES.MENU;
    if (inMenu && state?.getSnapshot?.()?.systems?.menu?.confirmResetOpen) {
      return null;
    }
    const hit = pointer?.inside
      ? inMenu
        ? hitTestMenuAudioToggleButton(pointer.x, pointer.y, config)
        : hitTestAudioToggleButton(pointer.x, pointer.y, config)
      : false;
    if (hit) {
      audio.toggleMuted?.();
      audio.syncState?.(state);
      return 'audio-toggled-pointer';
    }
  }

  return null;
}

/**
 * Creates a reusable lifecycle input handler bound to a single audio manager instance.
 */
export function createAudioInputHandler({ audio = null, config = GAME_CONFIG } = {}) {
  return function onAudioInput(ctx) {
    return handleAudioToggleInput(ctx, audio, config);
  };
}

/**
 * Shared Dark Industrial Fantasy mute indicator badge renderer used across gameplay HUDs and menus.
 */
export function drawAudioMuteBadge({ ctx, audio, layout, palette }) {
  if (!audio || !audio.enabled || !layout) {
    return;
  }

  const { x, y, width, height } = layout;
  const isMuted = Boolean(audio.muted);
  const fontFamily = palette.ui.fontFamily;

  drawIndustrialPanel(ctx, {
    x,
    y,
    width,
    height,
    radius: 5,
    fillColor: palette.ui.panelBg,
    borderColor: isMuted ? palette.ui.warning : palette.metal.brass,
    borderWidth: isMuted ? 1.5 : 1.2,
    innerColor: isMuted ? 'rgba(224, 123, 79, 0.22)' : palette.ui.panelInnerBrass
  });

  const dotX = x + 11;
  const midY = y + height * 0.5;
  ctx.fillStyle = isMuted ? palette.ui.warning : palette.water.cyanGlow;
  ctx.globalAlpha = isMuted ? 0.85 : audio.unlocked ? 0.9 : 0.45;
  ctx.beginPath();
  ctx.arc(dotX, midY, 2.6, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;

  if (typeof ctx.fillText === 'function') {
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = `700 9.5px ${fontFamily}`;
    ctx.fillStyle = isMuted ? palette.ui.warningText : palette.ui.parchment;
    ctx.fillText(isMuted ? '[M] MUTED' : '[M] SOUND', x + 19, midY);
  }
}

/**
 * Compact Dark Industrial Fantasy HUD indicator showing `[M] SOUND` or `[M] MUTED`
 * based on authoritative `state.systems.audio` snapshots outside MENU mode.
 */
export function createAudioHudLayer(options = {}) {
  let destroyed = false;

  function destroy() {
    destroyed = true;
  }

  function drawAudioHud({ ctx, state, config, palette }) {
    if (destroyed || state?.mode === GAME_MODES.MENU) {
      return;
    }

    const audio = state?.systems?.audio;
    if (!audio || !audio.enabled) {
      return;
    }

    drawAudioMuteBadge({
      ctx,
      audio,
      layout: getAudioHudLayout(config, options),
      palette
    });
  }

  drawAudioHud.destroy = destroy;

  return drawAudioHud;
}
