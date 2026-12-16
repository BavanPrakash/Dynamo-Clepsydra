import { GAME_CONFIG, PUZZLE_CONFIG } from '../../core/config.js';
import { GAME_MODES } from '../../core/state.js';
import { drawIndustrialPanel, truncateTextToWidth } from './primitives.js';

/**
 * Formats authoritative level metadata into the chamber HUD banner label.
 */
export function formatChamberLabel(chamber) {
  if (!chamber || typeof chamber.name !== 'string' || chamber.name.trim().length === 0) {
    return '';
  }
  const upperName = chamber.name.trim().toUpperCase();
  if (Number.isInteger(chamber.number) && chamber.number >= 1) {
    return `CHAMBER ${chamber.number} \u2014 ${upperName}`;
  }
  return upperName;
}

/**
 * Computes screen-space geometry for the compact top-center chamber banner,
 * aligned horizontally between the audio toggle pill and objectives panel.
 */
export function getChamberHudLayout(config = GAME_CONFIG, options = {}) {
  const canvasW = options.canvasWidth ?? config?.canvasWidth ?? GAME_CONFIG.canvasWidth;
  const puzzleCfg = config?.puzzle ?? PUZZLE_CONFIG;
  const objWidth = puzzleCfg.hudWidth ?? PUZZLE_CONFIG.hudWidth;
  const objMarginRight = puzzleCfg.hudMarginRight ?? PUZZLE_CONFIG.hudMarginRight;
  const objLeft = canvasW - objWidth - objMarginRight;

  const x = options.x ?? 392;
  const y = options.y ?? 14;
  const height = options.height ?? 24;
  const maxAvailableWidth = Math.max(160, objLeft - x - 14);
  const width = options.width ?? Math.min(302, maxAvailableWidth);

  return Object.freeze({ x, y, width, height });
}

/**
 * Screen-space Dark Industrial Fantasy Chamber Identity HUD layer rendered on the `ui` pass
 * strictly during active RUNNING gameplay and hidden on menus, pause, victory, and failure screens.
 */
export function createChamberHudLayer(options = {}) {
  let destroyed = false;

  function destroy() {
    destroyed = true;
  }

  function drawChamberHud({ ctx, state, config, palette }) {
    if (destroyed || state?.mode !== GAME_MODES.RUNNING) {
      return;
    }

    const puzzle = state?.systems?.puzzle;
    if (puzzle?.hasPuzzle && (puzzle.completed || puzzle.failed)) {
      return;
    }

    const chamber = state?.systems?.chamber;
    const label = formatChamberLabel(chamber);
    if (!label) {
      return;
    }

    const { x, y, width, height } = getChamberHudLayout(config, options);
    const fontFamily = palette.ui.fontFamily;

    drawIndustrialPanel(ctx, {
      x,
      y,
      width,
      height,
      radius: 5,
      fillColor: palette.ui.panelBg,
      borderColor: palette.ui.frameBorder,
      borderWidth: 1.2,
      innerColor: palette.ui.panelInnerBrass,
      innerInset: 2
    });

    const midY = y + height * 0.5;
    ctx.fillStyle = palette.metal.brass;
    ctx.beginPath();
    ctx.moveTo(x + 12, midY - 3);
    ctx.lineTo(x + 15, midY);
    ctx.lineTo(x + 12, midY + 3);
    ctx.lineTo(x + 9, midY);
    ctx.closePath();
    ctx.fill();

    if (typeof ctx.fillText === 'function') {
      const textX = x + 21;
      const maxTextWidth = Math.max(40, width - 32);
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.font = `600 9.5px ${fontFamily}`;
      ctx.fillStyle = palette.ui.parchment;
      const safeLabel = truncateTextToWidth(ctx, label, maxTextWidth, {
        approxCharWidth: 5.7
      });
      ctx.fillText(safeLabel, textX, midY);
    }
  }

  drawChamberHud.destroy = destroy;

  return drawChamberHud;
}
