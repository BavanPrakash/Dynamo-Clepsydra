import { GAME_CONFIG } from '../../core/config.js';
import { GAME_MODES } from '../../core/state.js';
import { drawIndustrialPanel } from './primitives.js';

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
 * Hit-tests screen-space coordinates against the audio mute pill button.
 */
export function hitTestAudioToggleButton(x, y, config = GAME_CONFIG, options = {}) {
  if (typeof x !== 'number' || !Number.isFinite(x) || typeof y !== 'number' || !Number.isFinite(y)) {
    return false;
  }
  const rect = getAudioHudLayout(config, options);
  return x >= rect.x && x <= rect.x + rect.width && y >= rect.y && y <= rect.y + rect.height;
}

/**
 * Compact Dark Industrial Fantasy HUD indicator showing `[M] SOUND` or `[M] MUTED`
 * based on authoritative `state.systems.audio` snapshots.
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

    const { x, y, width, height } = getAudioHudLayout(config, options);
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

  drawAudioHud.destroy = destroy;

  return drawAudioHud;
}
