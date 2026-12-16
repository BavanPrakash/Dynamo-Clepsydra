import { GAME_CONFIG } from '../../core/config.js';
import { GAME_MODES } from '../../core/state.js';
import { drawIndustrialPanel, truncateTextToWidth } from './primitives.js';

export const TERMINAL_BUTTON_IDS = Object.freeze({
  RESTART: 'restart'
});

const DEFAULT_VICTORY_MESSAGE = 'All chamber conduits balanced and stabilized.';
const DEFAULT_FAILURE_REASON = 'Chamber synchronization failed.';

/**
 * Returns whether the authoritative puzzle state represents a terminal outcome.
 */
export function isPuzzleTerminalState(state) {
  const puzzle = state?.systems?.puzzle;
  if (!puzzle || !puzzle.hasPuzzle) {
    return false;
  }
  return Boolean(puzzle.completed || puzzle.failed);
}

/**
 * Computes deterministic screen-space geometry for the centered Victory and Failure
 * overlay panels and their Restart Chamber action button.
 */
export function getTerminalOverlayLayout(
  canvasWidth = GAME_CONFIG.canvasWidth,
  canvasHeight = GAME_CONFIG.canvasHeight
) {
  const width = 416;
  const height = 224;
  const x = Math.round((canvasWidth - width) * 0.5);
  const y = Math.round((canvasHeight - height) * 0.5);

  const btnWidth = 248;
  const btnHeight = 38;
  const btnX = Math.round(x + (width - btnWidth) * 0.5);

  const buttons = Object.freeze([
    Object.freeze({
      id: TERMINAL_BUTTON_IDS.RESTART,
      label: 'RESTART CHAMBER',
      shortcut: 'R',
      x: btnX,
      y: y + 144,
      width: btnWidth,
      height: btnHeight
    })
  ]);

  return Object.freeze({
    canvasWidth,
    canvasHeight,
    panel: Object.freeze({ x, y, width, height }),
    headingY: y + 34,
    dividerY: y + 54,
    messageY: y + 84,
    subMessageY: y + 108,
    maxTextWidth: width - 48,
    buttons
  });
}

/**
 * Hit-tests screen-space pointer coordinates against the terminal overlay Restart button.
 */
export function hitTestTerminalOverlayButton(x, y, config = GAME_CONFIG) {
  if (typeof x !== 'number' || !Number.isFinite(x) || typeof y !== 'number' || !Number.isFinite(y)) {
    return null;
  }

  const canvasW = config?.canvasWidth ?? GAME_CONFIG.canvasWidth;
  const canvasH = config?.canvasHeight ?? GAME_CONFIG.canvasHeight;
  const layout = getTerminalOverlayLayout(canvasW, canvasH);
  const btn = layout.buttons[0];

  if (x >= btn.x && x <= btn.x + btn.width && y >= btn.y && y <= btn.y + btn.height) {
    return btn.id;
  }
  return null;
}

/**
 * Coordinates screen-space mouse hover and Restart clicks while a terminal
 * Victory or Failure overlay is active, keeping UI clicks isolated from world input.
 */
export function createTerminalOverlayController({ config = GAME_CONFIG } = {}) {
  function syncHoverSlice(state, hoveredButtonId) {
    state?.setSystemSlice?.('terminalOverlay', Object.freeze({ hoveredButtonId }));
  }

  function reset(ctx) {
    syncHoverSlice(ctx?.state, null);
  }

  function handleTerminalInput(ctx, { restart } = {}) {
    const input = ctx?.input;
    const state = ctx?.state;
    const pointer = input?.getPointer?.();
    const hoveredButtonId = pointer?.inside
      ? hitTestTerminalOverlayButton(pointer.x, pointer.y, config)
      : null;

    syncHoverSlice(state, hoveredButtonId);

    if (input?.wasPointerPressed?.(0) && hoveredButtonId === TERMINAL_BUTTON_IDS.RESTART) {
      syncHoverSlice(state, null);
      input.reset();

      if (typeof restart === 'function') {
        restart();
        return 'ui-restarted';
      }
    }

    return 'terminal-blocked';
  }

  return Object.freeze({
    handleTerminalInput,
    reset
  });
}

function drawTerminalShell(
  ctx,
  { canvasW, canvasH, layout, palette, outerGlowColor, borderColor, innerColor, accentColor, headingText }
) {
  const { panel } = layout;
  const fontFamily = palette.ui.fontFamily;

  ctx.fillStyle = 'rgba(6, 9, 13, 0.66)';
  ctx.fillRect(0, 0, canvasW, canvasH);

  const vignette = ctx.createRadialGradient(
    canvasW * 0.5,
    canvasH * 0.5,
    canvasW * 0.14,
    canvasW * 0.5,
    canvasH * 0.5,
    canvasW * 0.7
  );
  vignette.addColorStop(0, outerGlowColor);
  vignette.addColorStop(1, 'rgba(3, 5, 8, 0.62)');
  ctx.fillStyle = vignette;
  ctx.fillRect(0, 0, canvasW, canvasH);

  drawIndustrialPanel(ctx, {
    x: panel.x,
    y: panel.y,
    width: panel.width,
    height: panel.height,
    radius: 8,
    fillColor: 'rgba(11, 15, 22, 0.96)',
    borderColor,
    borderWidth: 1.8,
    innerColor,
    innerInset: 3
  });

  // Aged brass corner bolts.
  const boltOffset = 10;
  const boltCoords = [
    [panel.x + boltOffset, panel.y + boltOffset],
    [panel.x + panel.width - boltOffset, panel.y + boltOffset],
    [panel.x + boltOffset, panel.y + panel.height - boltOffset],
    [panel.x + panel.width - boltOffset, panel.y + panel.height - boltOffset]
  ];
  ctx.fillStyle = palette.metal.brassDim;
  for (let i = 0; i < boltCoords.length; i += 1) {
    ctx.beginPath();
    ctx.arc(boltCoords[i][0], boltCoords[i][1], 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  if (typeof ctx.fillText === 'function') {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = `700 18px ${fontFamily}`;
    ctx.fillStyle = palette.ui.parchment;
    ctx.fillText(headingText, panel.x + panel.width * 0.5, layout.headingY);
  }

  ctx.strokeStyle = palette.ui.frameBorder;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(panel.x + 28, layout.dividerY);
  ctx.lineTo(panel.x + panel.width - 28, layout.dividerY);
  ctx.stroke();

  ctx.strokeStyle = accentColor;
  ctx.globalAlpha = 0.75;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(panel.x + panel.width * 0.5 - 46, layout.dividerY);
  ctx.lineTo(panel.x + panel.width * 0.5 + 46, layout.dividerY);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawRestartButton(ctx, { btn, hovered, palette, hoverFill, hoverBorder, hoverInner, hoverAccent }) {
  const fontFamily = palette.ui.fontFamily;

  drawIndustrialPanel(ctx, {
    x: btn.x,
    y: btn.y,
    width: btn.width,
    height: btn.height,
    radius: 5,
    fillColor: hovered ? hoverFill : 'rgba(18, 25, 34, 0.94)',
    borderColor: hovered ? hoverBorder : palette.metal.brass,
    borderWidth: hovered ? 1.8 : 1.4,
    innerColor: hovered ? hoverInner : palette.ui.panelInnerBrass,
    innerInset: 2
  });

  if (hovered) {
    ctx.fillStyle = hoverAccent;
    ctx.beginPath();
    ctx.arc(btn.x + 14, btn.y + btn.height * 0.5, 2.6, 0, Math.PI * 2);
    ctx.fill();
  }

  if (typeof ctx.fillText === 'function') {
    const textY = btn.y + btn.height * 0.5;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = `700 12px ${fontFamily}`;
    ctx.fillStyle = hovered ? '#f4fcff' : palette.ui.parchment;
    ctx.fillText(btn.label, btn.x + 26, textY);

    ctx.textAlign = 'right';
    ctx.font = `600 10px ${fontFamily}`;
    ctx.fillStyle = hovered ? hoverAccent : palette.ui.muted;
    ctx.fillText(btn.shortcut, btn.x + btn.width - 14, textY);
  }
}

/**
 * Screen-space Victory Overlay rendered on the `ui` pass immediately when
 * state.systems.puzzle reaches its authoritative completed state.
 */
export function createVictoryOverlayLayer(options = {}) {
  const completionMessage = options.message ?? DEFAULT_VICTORY_MESSAGE;

  return function drawVictoryOverlay({ ctx, state, palette, config }) {
    if (state?.mode === GAME_MODES.MENU) {
      return;
    }

    const puzzle = state?.systems?.puzzle;
    if (!puzzle || !puzzle.hasPuzzle || !puzzle.completed || puzzle.failed) {
      return;
    }

    const canvasW = config?.canvasWidth ?? GAME_CONFIG.canvasWidth;
    const canvasH = config?.canvasHeight ?? GAME_CONFIG.canvasHeight;
    const layout = getTerminalOverlayLayout(canvasW, canvasH);
    const { panel, buttons } = layout;
    const hoveredButtonId = state?.systems?.terminalOverlay?.hoveredButtonId ?? null;
    const fontFamily = palette.ui.fontFamily;

    drawTerminalShell(ctx, {
      canvasW,
      canvasH,
      layout,
      palette,
      outerGlowColor: 'rgba(44, 230, 255, 0.08)',
      borderColor: palette.metal.brass,
      innerColor: palette.ui.panelInnerCyan,
      accentColor: palette.water.cyanGlow,
      headingText: 'CHAMBER STABILIZED'
    });

    if (typeof ctx.fillText === 'function') {
      const centerX = panel.x + panel.width * 0.5;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      ctx.font = `500 12.5px ${fontFamily}`;
      ctx.fillStyle = palette.ui.solvedLabel;
      const safePrimary = truncateTextToWidth(ctx, completionMessage, layout.maxTextWidth, {
        approxCharWidth: 6.4
      });
      ctx.fillText(safePrimary, centerX, layout.messageY);

      const subtitle = puzzle.name ? `${puzzle.name} Complete` : 'Chamber Calibration Complete';
      ctx.font = `600 11px ${fontFamily}`;
      ctx.fillStyle = palette.ui.muted;
      const safeSub = truncateTextToWidth(ctx, subtitle, layout.maxTextWidth, {
        approxCharWidth: 6.0
      });
      ctx.fillText(safeSub, centerX, layout.subMessageY);
    }

    drawRestartButton(ctx, {
      btn: buttons[0],
      hovered: hoveredButtonId === TERMINAL_BUTTON_IDS.RESTART,
      palette,
      hoverFill: 'rgba(16, 40, 56, 0.96)',
      hoverBorder: palette.water.cyanGlow,
      hoverInner: palette.ui.panelInnerCyan,
      hoverAccent: palette.water.cyanGlow
    });
  };
}

/**
 * Screen-space Failure Overlay rendered on the `ui` pass immediately when
 * state.systems.puzzle reaches its authoritative failed state.
 */
export function createFailureOverlayLayer(options = {}) {
  const fallbackReason = options.fallbackReason ?? DEFAULT_FAILURE_REASON;

  return function drawFailureOverlay({ ctx, state, palette, config }) {
    if (state?.mode === GAME_MODES.MENU) {
      return;
    }

    const puzzle = state?.systems?.puzzle;
    if (!puzzle || !puzzle.hasPuzzle || !puzzle.failed) {
      return;
    }

    const canvasW = config?.canvasWidth ?? GAME_CONFIG.canvasWidth;
    const canvasH = config?.canvasHeight ?? GAME_CONFIG.canvasHeight;
    const layout = getTerminalOverlayLayout(canvasW, canvasH);
    const { panel, buttons } = layout;
    const hoveredButtonId = state?.systems?.terminalOverlay?.hoveredButtonId ?? null;
    const fontFamily = palette.ui.fontFamily;

    drawTerminalShell(ctx, {
      canvasW,
      canvasH,
      layout,
      palette,
      outerGlowColor: 'rgba(184, 74, 62, 0.08)',
      borderColor: palette.ui.failureBorder,
      innerColor: palette.ui.failureInner,
      accentColor: palette.ui.failureAccent,
      headingText: 'CHAMBER FAILURE'
    });

    if (typeof ctx.fillText === 'function') {
      const centerX = panel.x + panel.width * 0.5;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const reason =
        typeof puzzle.failureReason === 'string' && puzzle.failureReason.trim().length > 0
          ? puzzle.failureReason.trim()
          : fallbackReason;

      ctx.font = `600 12.5px ${fontFamily}`;
      ctx.fillStyle = palette.ui.failureText;
      const safeReason = truncateTextToWidth(ctx, reason, layout.maxTextWidth, {
        approxCharWidth: 6.4
      });
      ctx.fillText(safeReason, centerX, layout.messageY);

      ctx.font = `500 11px ${fontFamily}`;
      ctx.fillStyle = palette.ui.muted;
      const safeHint = truncateTextToWidth(
        ctx,
        'Reset chamber mechanisms to try again.',
        layout.maxTextWidth,
        { approxCharWidth: 6.0 }
      );
      ctx.fillText(safeHint, centerX, layout.subMessageY);
    }

    drawRestartButton(ctx, {
      btn: buttons[0],
      hovered: hoveredButtonId === TERMINAL_BUTTON_IDS.RESTART,
      palette,
      hoverFill: 'rgba(46, 22, 20, 0.96)',
      hoverBorder: palette.metal.brassBright,
      hoverInner: palette.ui.failureInner,
      hoverAccent: palette.ui.failureText
    });
  };
}
