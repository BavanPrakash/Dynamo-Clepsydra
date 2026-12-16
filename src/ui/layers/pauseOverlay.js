import { GAME_CONFIG } from '../../core/config.js';
import { GAME_MODES } from '../../core/state.js';
import { drawIndustrialPanel } from './primitives.js';

export const PAUSE_BUTTON_IDS = Object.freeze({
  RESUME: 'resume',
  RESTART: 'restart',
  MAIN_MENU: 'mainMenu'
});

export const PAUSE_CONTROL_HINTS = Object.freeze([
  Object.freeze({ keys: 'WASD / Arrow Keys', action: 'Move' }),
  Object.freeze({ keys: 'E', action: 'Interact' }),
  Object.freeze({ keys: 'Space', action: 'Charge Flywheel' }),
  Object.freeze({ keys: 'ESC / P', action: 'Resume' }),
  Object.freeze({ keys: 'R', action: 'Restart Chamber' })
]);

/**
 * Computes deterministic screen-space geometry for the centered pause panel
 * and its interactive Resume and Restart Chamber buttons.
 */
export function getPauseOverlayLayout(
  canvasWidth = GAME_CONFIG.canvasWidth,
  canvasHeight = GAME_CONFIG.canvasHeight
) {
  const width = 396;
  const height = 348;
  const x = Math.round((canvasWidth - width) * 0.5);
  const y = Math.round((canvasHeight - height) * 0.5);

  const btnWidth = 280;
  const btnHeight = 36;
  const btnX = Math.round(x + (width - btnWidth) * 0.5);

  const buttons = Object.freeze([
    Object.freeze({
      id: PAUSE_BUTTON_IDS.RESUME,
      label: 'RESUME',
      shortcut: 'ESC / P',
      x: btnX,
      y: y + 52,
      width: btnWidth,
      height: btnHeight
    }),
    Object.freeze({
      id: PAUSE_BUTTON_IDS.RESTART,
      label: 'RESTART CHAMBER',
      shortcut: 'R',
      x: btnX,
      y: y + 96,
      width: btnWidth,
      height: btnHeight
    }),
    Object.freeze({
      id: PAUSE_BUTTON_IDS.MAIN_MENU,
      label: 'MAIN MENU',
      shortcut: 'TITLE',
      x: btnX,
      y: y + 140,
      width: btnWidth,
      height: btnHeight
    })
  ]);

  return Object.freeze({
    canvasWidth,
    canvasHeight,
    panel: Object.freeze({ x, y, width, height }),
    headingY: y + 26,
    dividerY1: y + 42,
    buttons,
    dividerY2: y + 190,
    controlsHeaderY: y + 208,
    controlsStartY: y + 230,
    controlRowHeight: 20
  });
}

/**
 * Hit-tests screen-space pointer coordinates against pause overlay action buttons.
 */
export function hitTestPauseOverlayButton(x, y, config = GAME_CONFIG) {
  if (typeof x !== 'number' || !Number.isFinite(x) || typeof y !== 'number' || !Number.isFinite(y)) {
    return null;
  }

  const canvasW = config?.canvasWidth ?? GAME_CONFIG.canvasWidth;
  const canvasH = config?.canvasHeight ?? GAME_CONFIG.canvasHeight;
  const layout = getPauseOverlayLayout(canvasW, canvasH);

  for (let i = 0; i < layout.buttons.length; i += 1) {
    const btn = layout.buttons[i];
    if (x >= btn.x && x <= btn.x + btn.width && y >= btn.y && y <= btn.y + btn.height) {
      return btn.id;
    }
  }
  return null;
}

/**
 * Coordinates screen-space mouse hover and button clicks for the Pause Overlay
 * while paused, isolating UI clicks from world-space gameplay systems.
 */
export function createPauseMenuController({ config = GAME_CONFIG } = {}) {
  function syncHoverSlice(state, hoveredButtonId) {
    state?.setSystemSlice?.('pauseMenu', Object.freeze({ hoveredButtonId }));
  }

  function reset(ctx) {
    syncHoverSlice(ctx?.state, null);
  }

  function handlePausedInput(ctx, { resume, restart, mainMenu } = {}) {
    const input = ctx?.input;
    const state = ctx?.state;
    const pointer = input?.getPointer?.();
    const hoveredButtonId = pointer?.inside
      ? hitTestPauseOverlayButton(pointer.x, pointer.y, config)
      : null;

    syncHoverSlice(state, hoveredButtonId);

    if (input?.wasPointerPressed?.(0) && hoveredButtonId) {
      syncHoverSlice(state, null);
      input.reset();

      if (hoveredButtonId === PAUSE_BUTTON_IDS.RESUME && typeof resume === 'function') {
        resume();
        return 'ui-resumed';
      }
      if (hoveredButtonId === PAUSE_BUTTON_IDS.RESTART && typeof restart === 'function') {
        restart();
        return 'ui-restarted';
      }
      if (hoveredButtonId === PAUSE_BUTTON_IDS.MAIN_MENU && typeof mainMenu === 'function') {
        mainMenu();
        return 'ui-main-menu';
      }
    }

    return null;
  }

  return Object.freeze({
    handlePausedInput,
    reset
  });
}

/**
 * Screen-space Dark Industrial Fantasy Pause Overlay rendered on the `ui` pass
 * immediately whenever state.mode === GAME_MODES.PAUSED.
 */
export function createPauseOverlayLayer() {
  return function drawPauseOverlay({ ctx, state, palette, config }) {
    const puzzle = state?.systems?.puzzle;
    if (state?.mode !== GAME_MODES.PAUSED || puzzle?.completed || puzzle?.failed) {
      return;
    }

    const canvasW = config?.canvasWidth ?? GAME_CONFIG.canvasWidth;
    const canvasH = config?.canvasHeight ?? GAME_CONFIG.canvasHeight;
    const layout = getPauseOverlayLayout(canvasW, canvasH);
    const { panel, buttons } = layout;
    const hoveredButtonId = state?.systems?.pauseMenu?.hoveredButtonId ?? null;
    const fontFamily = palette.ui.fontFamily;

    // 1. Full-canvas translucent charcoal dimmer & subtle dark vignette.
    ctx.fillStyle = 'rgba(6, 9, 13, 0.62)';
    ctx.fillRect(0, 0, canvasW, canvasH);

    const vignette = ctx.createRadialGradient(
      canvasW * 0.5,
      canvasH * 0.5,
      canvasW * 0.16,
      canvasW * 0.5,
      canvasH * 0.5,
      canvasW * 0.68
    );
    vignette.addColorStop(0, 'rgba(6, 9, 13, 0)');
    vignette.addColorStop(1, 'rgba(3, 5, 8, 0.58)');
    ctx.fillStyle = vignette;
    ctx.fillRect(0, 0, canvasW, canvasH);

    // 2. Centered industrial panel.
    drawIndustrialPanel(ctx, {
      x: panel.x,
      y: panel.y,
      width: panel.width,
      height: panel.height,
      radius: 8,
      fillColor: 'rgba(11, 15, 22, 0.96)',
      borderColor: palette.metal.brass,
      borderWidth: 1.8,
      innerColor: palette.ui.panelInnerBrass,
      innerInset: 3
    });

    // Subtle brass corner bolts.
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

    // 3. Prominent PAUSED heading + top cyan/brass accent rule.
    if (typeof ctx.fillText === 'function') {
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 18px ${fontFamily}`;
      ctx.fillStyle = palette.ui.parchment;
      ctx.fillText('PAUSED', panel.x + panel.width * 0.5, layout.headingY);
    }

    ctx.strokeStyle = palette.ui.frameBorder;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(panel.x + 28, layout.dividerY1);
    ctx.lineTo(panel.x + panel.width - 28, layout.dividerY1);
    ctx.stroke();

    ctx.strokeStyle = palette.water.cyanGlow;
    ctx.globalAlpha = 0.6;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.moveTo(panel.x + panel.width * 0.5 - 32, layout.dividerY1);
    ctx.lineTo(panel.x + panel.width * 0.5 + 32, layout.dividerY1);
    ctx.stroke();
    ctx.globalAlpha = 1;

    // 4. Interactive RESUME and RESTART CHAMBER buttons.
    for (let i = 0; i < buttons.length; i += 1) {
      const btn = buttons[i];
      const hovered = btn.id === hoveredButtonId;

      drawIndustrialPanel(ctx, {
        x: btn.x,
        y: btn.y,
        width: btn.width,
        height: btn.height,
        radius: 5,
        fillColor: hovered ? 'rgba(16, 40, 56, 0.96)' : 'rgba(18, 25, 34, 0.94)',
        borderColor: hovered ? palette.water.cyanGlow : palette.metal.brass,
        borderWidth: hovered ? 1.8 : 1.3,
        innerColor: hovered ? palette.ui.panelInnerCyan : 'rgba(156, 90, 60, 0.22)',
        innerInset: 2
      });

      if (hovered) {
        ctx.fillStyle = palette.water.cyanGlow;
        ctx.beginPath();
        ctx.arc(btn.x + 12, btn.y + btn.height * 0.5, 2.5, 0, Math.PI * 2);
        ctx.fill();
      }

      if (typeof ctx.fillText === 'function') {
        const textY = btn.y + btn.height * 0.5;
        ctx.textBaseline = 'middle';
        ctx.textAlign = 'left';
        ctx.font = `700 12px ${fontFamily}`;
        ctx.fillStyle = hovered ? '#e6fcff' : palette.ui.parchment;
        ctx.fillText(btn.label, btn.x + 22, textY);

        ctx.textAlign = 'right';
        ctx.font = `600 10px ${fontFamily}`;
        ctx.fillStyle = hovered ? palette.water.cyanGlow : palette.ui.muted;
        ctx.fillText(btn.shortcut, btn.x + btn.width - 14, textY);
      }
    }

    // 5. Separator & compact control legend.
    ctx.strokeStyle = palette.ui.ironBorder;
    ctx.lineWidth = 1;
    ctx.beginPath();
    ctx.moveTo(panel.x + 28, layout.dividerY2);
    ctx.lineTo(panel.x + panel.width - 28, layout.dividerY2);
    ctx.stroke();

    if (typeof ctx.fillText === 'function') {
      const leftColX = panel.x + 42;
      const rightColX = panel.x + panel.width - 42;

      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.font = `700 10px ${fontFamily}`;
      ctx.fillStyle = palette.metal.brassBright;
      ctx.fillText('CONTROLS', panel.x + panel.width * 0.5, layout.controlsHeaderY);

      for (let i = 0; i < PAUSE_CONTROL_HINTS.length; i += 1) {
        const entry = PAUSE_CONTROL_HINTS[i];
        const rowY = layout.controlsStartY + i * layout.controlRowHeight;

        ctx.textAlign = 'left';
        ctx.font = `600 11px ${fontFamily}`;
        ctx.fillStyle = palette.metal.brassBright;
        ctx.fillText(entry.keys, leftColX, rowY);

        ctx.textAlign = 'right';
        ctx.font = `500 11px ${fontFamily}`;
        ctx.fillStyle = palette.ui.parchment;
        ctx.fillText(entry.action, rightColX, rowY);
      }
    }
  };
}
