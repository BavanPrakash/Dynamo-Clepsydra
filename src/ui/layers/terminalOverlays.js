import { GAME_CONFIG } from '../../core/config.js';
import { GAME_MODES } from '../../core/state.js';
import { drawIndustrialPanel, truncateTextToWidth } from './primitives.js';

export const TERMINAL_BUTTON_IDS = Object.freeze({
  NEXT_CHAMBER: 'next-chamber',
  RESTART: 'restart',
  MAIN_MENU: 'main-menu'
});

const DEFAULT_VICTORY_MESSAGE = 'All chamber conduits balanced and stabilized.';
const DEFAULT_FAILURE_REASON = 'Chamber synchronization failed.';
const CAMPAIGN_VICTORY_HEADING = 'CAMPAIGN COMPLETED';
const CAMPAIGN_VICTORY_SUBTITLE = 'THE HEART OF THE DYNAMO IS STABLE';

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
 * Derives campaign-aware terminal overlay context strictly from read-only state.
 */
export function resolveTerminalOverlayContext(stateOrSnapshot, overrides = {}) {
  const snapshot =
    typeof stateOrSnapshot?.getSnapshot === 'function'
      ? stateOrSnapshot.getSnapshot()
      : stateOrSnapshot;
  const puzzle = snapshot?.systems?.puzzle;
  const prog = snapshot?.systems?.progression ?? snapshot?.progression ?? null;
  const menu = snapshot?.systems?.menu ?? null;
  const overlaySlice = snapshot?.systems?.terminalOverlay ?? null;

  const outcome = puzzle?.failed ? 'failure' : puzzle?.completed ? 'victory' : overrides.outcome ?? null;
  const hasMainMenu = Boolean(
    overrides.hasMainMenu ?? overlaySlice?.hasMainMenu ?? Boolean(menu)
  );
  const menuLevelCount = Array.isArray(menu?.levels) ? menu.levels.length : 0;
  const totalLevels = Number.isInteger(prog?.totalLevels)
    ? prog.totalLevels
    : GAME_CONFIG.totalLevels;
  const currentLevel = Number.isInteger(prog?.currentLevel) ? prog.currentLevel : 1;
  const unlockedLevel = Number.isInteger(prog?.unlockedLevel) ? prog.unlockedLevel : 1;
  const completedLevels = Array.isArray(prog?.completedLevels) ? prog.completedLevels : [];

  const isCampaign = Boolean(
    overrides.isCampaign ??
      overlaySlice?.isCampaign ??
      (hasMainMenu && menuLevelCount > 1 && totalLevels > 1)
  );
  const campaignCompleted = Boolean(
    prog?.campaignCompleted ?? (isCampaign && completedLevels.length >= totalLevels)
  );
  const isCampaignVictory = Boolean(
    outcome === 'victory' && isCampaign && campaignCompleted && currentLevel >= totalLevels
  );
  const hasNextChamber = Boolean(
    outcome === 'victory' && isCampaign && !isCampaignVictory && currentLevel < totalLevels
  );
  const nextLevelUnlocked = Boolean(hasNextChamber && unlockedLevel >= currentLevel + 1);

  return Object.freeze({
    outcome,
    hasMainMenu,
    isCampaign,
    currentLevel,
    totalLevels,
    unlockedLevel,
    completedCount: completedLevels.length,
    campaignCompleted,
    isCampaignVictory,
    hasNextChamber,
    nextLevelUnlocked
  });
}

/**
 * Computes deterministic screen-space geometry for Victory, Campaign Completion,
 * and Failure overlay panels and their action buttons.
 */
export function getTerminalOverlayLayout(
  canvasWidth = GAME_CONFIG.canvasWidth,
  canvasHeight = GAME_CONFIG.canvasHeight,
  options = {}
) {
  const outcome = options.outcome ?? null;
  const hasMainMenu = Boolean(options.hasMainMenu);
  const isCampaign = Boolean(options.isCampaign);
  const isCampaignVictory = Boolean(options.isCampaignVictory);
  const hasNextChamber = Boolean(options.hasNextChamber);
  const nextLevelUnlocked = options.nextLevelUnlocked !== false;
  const currentLevel = Number.isInteger(options.currentLevel) ? options.currentLevel : 1;

  const buttonSpecs = [];

  if (outcome === 'victory' && isCampaignVictory) {
    buttonSpecs.push({
      id: TERMINAL_BUTTON_IDS.RESTART,
      label: 'REPLAY FINAL CHAMBER',
      shortcut: 'R',
      disabled: false
    });
    if (hasMainMenu) {
      buttonSpecs.push({
        id: TERMINAL_BUTTON_IDS.MAIN_MENU,
        label: 'MAIN MENU',
        shortcut: 'TITLE',
        disabled: false
      });
    }
  } else if (outcome === 'victory' && hasNextChamber) {
    buttonSpecs.push({
      id: TERMINAL_BUTTON_IDS.NEXT_CHAMBER,
      label: 'NEXT CHAMBER',
      shortcut: `CH ${currentLevel + 1}`,
      disabled: !nextLevelUnlocked
    });
    buttonSpecs.push({
      id: TERMINAL_BUTTON_IDS.RESTART,
      label: 'REPLAY CHAMBER',
      shortcut: 'R',
      disabled: false
    });
    if (hasMainMenu) {
      buttonSpecs.push({
        id: TERMINAL_BUTTON_IDS.MAIN_MENU,
        label: 'MAIN MENU',
        shortcut: 'TITLE',
        disabled: false
      });
    }
  } else {
    buttonSpecs.push({
      id: TERMINAL_BUTTON_IDS.RESTART,
      label: 'RESTART CHAMBER',
      shortcut: 'R',
      disabled: false
    });
    if (hasMainMenu) {
      buttonSpecs.push({
        id: TERMINAL_BUTTON_IDS.MAIN_MENU,
        label: 'MAIN MENU',
        shortcut: 'TITLE',
        disabled: false
      });
    }
  }

  const isMultiButton = buttonSpecs.length > 1;
  const width = isCampaignVictory ? 468 : hasNextChamber ? 444 : isMultiButton ? 432 : 416;
  const btnWidth = isCampaignVictory ? 286 : 268;
  const btnHeight = 36;
  const btnGap = 9;
  const buttonsBlockHeight =
    buttonSpecs.length * btnHeight + Math.max(0, buttonSpecs.length - 1) * btnGap;

  const topBlockHeight = isCampaignVictory ? 156 : 140;
  const height = isMultiButton ? topBlockHeight + buttonsBlockHeight + 24 : 224;
  const x = Math.round((canvasWidth - width) * 0.5);
  const y = Math.round((canvasHeight - height) * 0.5);

  const btnX = Math.round(x + (width - btnWidth) * 0.5);
  const firstBtnY = isMultiButton ? y + topBlockHeight : y + 144;

  const buttons = buttonSpecs.map((spec, idx) =>
    Object.freeze({
      id: spec.id,
      label: spec.label,
      shortcut: spec.shortcut,
      disabled: Boolean(spec.disabled),
      x: btnX,
      y: firstBtnY + idx * (btnHeight + btnGap),
      width: isMultiButton ? btnWidth : 248,
      height: isMultiButton ? btnHeight : 38
    })
  );

  // Preserve centered standalone 248px width x coords when legacy single button
  const finalButtons =
    !isMultiButton
      ? [
          Object.freeze({
            ...buttons[0],
            x: Math.round(x + (width - 248) * 0.5)
          })
        ]
      : buttons;

  return Object.freeze({
    canvasWidth,
    canvasHeight,
    panel: Object.freeze({ x, y, width, height }),
    headingY: y + 34,
    dividerY: y + 54,
    messageY: y + 84,
    subMessageY: y + 108,
    badgeY: isCampaignVictory ? y + 132 : null,
    maxTextWidth: width - 48,
    isCampaign,
    isCampaignVictory,
    hasNextChamber,
    buttons: Object.freeze(finalButtons)
  });
}

/**
 * Hit-tests screen-space pointer coordinates against terminal overlay action buttons.
 */
export function hitTestTerminalOverlayButton(x, y, config = GAME_CONFIG, options = {}) {
  if (typeof x !== 'number' || !Number.isFinite(x) || typeof y !== 'number' || !Number.isFinite(y)) {
    return null;
  }

  const canvasW = config?.canvasWidth ?? GAME_CONFIG.canvasWidth;
  const canvasH = config?.canvasHeight ?? GAME_CONFIG.canvasHeight;
  const layout =
    options && Array.isArray(options.buttons)
      ? options
      : getTerminalOverlayLayout(canvasW, canvasH, options);

  for (let i = 0; i < layout.buttons.length; i += 1) {
    const btn = layout.buttons[i];
    if (!btn.disabled && x >= btn.x && x <= btn.x + btn.width && y >= btn.y && y <= btn.y + btn.height) {
      return btn.id;
    }
  }
  return null;
}

/**
 * Coordinates screen-space mouse hover and Next Chamber, Replay/Restart, and Main Menu
 * clicks while a terminal Victory or Failure overlay is active.
 */
export function createTerminalOverlayController({ config = GAME_CONFIG } = {}) {
  function syncHoverSlice(state, hoveredButtonId) {
    state?.setSystemSlice?.('terminalOverlay', Object.freeze({ hoveredButtonId }));
  }

  function reset(ctx) {
    syncHoverSlice(ctx?.state, null);
  }

  function handleTerminalInput(ctx, { restart, nextLevel, mainMenu } = {}) {
    const input = ctx?.input;
    const state = ctx?.state;
    const context = resolveTerminalOverlayContext(state, {
      hasMainMenu: typeof mainMenu === 'function' || Boolean(state?.systems?.menu)
    });
    const canvasW = config?.canvasWidth ?? GAME_CONFIG.canvasWidth;
    const canvasH = config?.canvasHeight ?? GAME_CONFIG.canvasHeight;
    const layout = getTerminalOverlayLayout(canvasW, canvasH, context);

    const pointer = input?.getPointer?.();
    const hoveredButtonId = pointer?.inside
      ? hitTestTerminalOverlayButton(pointer.x, pointer.y, config, layout)
      : null;

    syncHoverSlice(state, hoveredButtonId);

    if (input?.wasPointerPressed?.(0) && hoveredButtonId) {
      syncHoverSlice(state, null);
      input.reset();

      if (hoveredButtonId === TERMINAL_BUTTON_IDS.NEXT_CHAMBER) {
        if (context.nextLevelUnlocked && typeof nextLevel === 'function') {
          const moved = nextLevel();
          if (moved !== false) {
            return 'ui-next-level';
          }
        }
        return 'terminal-blocked';
      }

      if (hoveredButtonId === TERMINAL_BUTTON_IDS.RESTART && typeof restart === 'function') {
        restart();
        return 'ui-restarted';
      }

      if (hoveredButtonId === TERMINAL_BUTTON_IDS.MAIN_MENU && typeof mainMenu === 'function') {
        mainMenu();
        return 'ui-main-menu';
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
  {
    canvasW,
    canvasH,
    layout,
    palette,
    outerGlowColor,
    borderColor,
    innerColor,
    accentColor,
    headingText,
    headingColor
  }
) {
  const { panel } = layout;
  const fontFamily = palette.ui.fontFamily;

  ctx.fillStyle = layout.isCampaignVictory ? 'rgba(5, 8, 13, 0.76)' : 'rgba(6, 9, 13, 0.66)';
  ctx.fillRect(0, 0, canvasW, canvasH);

  const vignette = ctx.createRadialGradient(
    canvasW * 0.5,
    canvasH * 0.5,
    canvasW * 0.14,
    canvasW * 0.5,
    canvasH * 0.5,
    canvasW * 0.72
  );
  vignette.addColorStop(0, outerGlowColor);
  vignette.addColorStop(1, 'rgba(3, 5, 8, 0.64)');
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
    borderWidth: layout.isCampaignVictory ? 2.2 : 1.8,
    innerColor,
    innerInset: layout.isCampaignVictory ? 4 : 3
  });

  if (layout.isCampaignVictory) {
    drawIndustrialPanel(ctx, {
      x: panel.x + 7,
      y: panel.y + 7,
      width: panel.width - 14,
      height: panel.height - 14,
      radius: 5,
      fillColor: 'rgba(0, 0, 0, 0)',
      borderColor: 'rgba(44, 230, 255, 0.25)',
      borderWidth: 1,
      innerInset: 0
    });
  }

  const boltOffset = 10;
  const boltCoords = [
    [panel.x + boltOffset, panel.y + boltOffset],
    [panel.x + panel.width - boltOffset, panel.y + boltOffset],
    [panel.x + boltOffset, panel.y + panel.height - boltOffset],
    [panel.x + panel.width - boltOffset, panel.y + panel.height - boltOffset]
  ];
  ctx.fillStyle = layout.isCampaignVictory ? palette.metal.brassBright : palette.metal.brassDim;
  for (let i = 0; i < boltCoords.length; i += 1) {
    ctx.beginPath();
    ctx.arc(boltCoords[i][0], boltCoords[i][1], 2.2, 0, Math.PI * 2);
    ctx.fill();
  }

  if (typeof ctx.fillText === 'function') {
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.font = layout.isCampaignVictory
      ? '700 20px "Georgia", "Times New Roman", serif'
      : `700 18px ${fontFamily}`;
    ctx.fillStyle = headingColor ?? palette.ui.parchment;
    ctx.fillText(headingText, panel.x + panel.width * 0.5, layout.headingY);
  }

  ctx.strokeStyle = palette.ui.frameBorder;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(panel.x + 28, layout.dividerY);
  ctx.lineTo(panel.x + panel.width - 28, layout.dividerY);
  ctx.stroke();

  ctx.strokeStyle = accentColor;
  ctx.globalAlpha = 0.78;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(panel.x + panel.width * 0.5 - 52, layout.dividerY);
  ctx.lineTo(panel.x + panel.width * 0.5 + 52, layout.dividerY);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawTerminalButton(
  ctx,
  { btn, hovered, palette, hoverFill, hoverBorder, hoverInner, hoverAccent }
) {
  const fontFamily = palette.ui.fontFamily;
  const isDisabled = Boolean(btn.disabled);
  const isHovered = hovered && !isDisabled;

  drawIndustrialPanel(ctx, {
    x: btn.x,
    y: btn.y,
    width: btn.width,
    height: btn.height,
    radius: 5,
    fillColor: isDisabled
      ? 'rgba(13, 17, 23, 0.8)'
      : isHovered
        ? hoverFill
        : 'rgba(18, 25, 34, 0.94)',
    borderColor: isDisabled
      ? palette.ui.lockedStroke
      : isHovered
        ? hoverBorder
        : palette.metal.brass,
    borderWidth: isHovered ? 1.8 : 1.4,
    innerColor: isDisabled
      ? 'rgba(46, 56, 69, 0.25)'
      : isHovered
        ? hoverInner
        : palette.ui.panelInnerBrass,
    innerInset: 2
  });

  if (isHovered) {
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
    ctx.fillStyle = isDisabled
      ? palette.ui.muted
      : isHovered
        ? '#f4fcff'
        : palette.ui.parchment;
    ctx.fillText(btn.label, btn.x + 26, textY);

    ctx.textAlign = 'right';
    ctx.font = `600 10px ${fontFamily}`;
    ctx.fillStyle = isDisabled
      ? palette.ui.lockedStroke
      : isHovered
        ? hoverAccent
        : palette.ui.muted;
    ctx.fillText(isDisabled ? 'LOCKED' : btn.shortcut, btn.x + btn.width - 14, textY);
  }
}

/**
 * Screen-space Victory / Campaign Completion Overlay rendered on the `ui` pass
 * immediately when state.systems.puzzle reaches its authoritative completed state.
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

    const context = resolveTerminalOverlayContext(state);
    const canvasW = config?.canvasWidth ?? GAME_CONFIG.canvasWidth;
    const canvasH = config?.canvasHeight ?? GAME_CONFIG.canvasHeight;
    const layout = getTerminalOverlayLayout(canvasW, canvasH, context);
    const { panel, buttons } = layout;
    const hoveredButtonId = state?.systems?.terminalOverlay?.hoveredButtonId ?? null;
    const fontFamily = palette.ui.fontFamily;

    const isCampaignVictory = context.isCampaignVictory;
    drawTerminalShell(ctx, {
      canvasW,
      canvasH,
      layout,
      palette,
      outerGlowColor: isCampaignVictory
        ? 'rgba(44, 230, 255, 0.16)'
        : 'rgba(44, 230, 255, 0.08)',
      borderColor: isCampaignVictory ? palette.water.cyanGlow : palette.metal.brass,
      innerColor: isCampaignVictory ? palette.metal.brass : palette.ui.panelInnerCyan,
      accentColor: palette.water.cyanGlow,
      headingText: isCampaignVictory ? CAMPAIGN_VICTORY_HEADING : 'CHAMBER STABILIZED',
      headingColor: isCampaignVictory ? palette.metal.brassBright : palette.ui.parchment
    });

    if (typeof ctx.fillText === 'function') {
      const centerX = panel.x + panel.width * 0.5;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      if (isCampaignVictory) {
        ctx.font = `700 12px ${fontFamily}`;
        ctx.fillStyle = palette.water.cyanGlow;
        ctx.fillText(CAMPAIGN_VICTORY_SUBTITLE, centerX, layout.messageY);

        ctx.font = `600 11px ${fontFamily}`;
        ctx.fillStyle = palette.ui.solvedLabel;
        ctx.fillText(
          'ALL 5 HYDROELECTRIC CHAMBERS SYNCHRONIZED',
          centerX,
          layout.subMessageY
        );

        ctx.font = `600 10.5px ${fontFamily}`;
        ctx.fillStyle = palette.metal.brassBright;
        ctx.fillText(
          `PROGRESS SAVED: ${context.completedCount} / ${context.totalLevels} COMPLETED`,
          centerX,
          layout.badgeY
        );
      } else {
        ctx.font = `500 12.5px ${fontFamily}`;
        ctx.fillStyle = palette.ui.solvedLabel;
        const safePrimary = truncateTextToWidth(ctx, completionMessage, layout.maxTextWidth, {
          approxCharWidth: 6.4
        });
        ctx.fillText(safePrimary, centerX, layout.messageY);

        const subtitle = puzzle.name
          ? `${puzzle.name} Complete`
          : 'Chamber Calibration Complete';
        ctx.font = `600 11px ${fontFamily}`;
        ctx.fillStyle = palette.ui.muted;
        const safeSub = truncateTextToWidth(ctx, subtitle, layout.maxTextWidth, {
          approxCharWidth: 6.0
        });
        ctx.fillText(safeSub, centerX, layout.subMessageY);
      }
    }

    for (let i = 0; i < buttons.length; i += 1) {
      const btn = buttons[i];
      drawTerminalButton(ctx, {
        btn,
        hovered: hoveredButtonId === btn.id,
        palette,
        hoverFill: 'rgba(16, 40, 56, 0.96)',
        hoverBorder: palette.water.cyanGlow,
        hoverInner: palette.ui.panelInnerCyan,
        hoverAccent: palette.water.cyanGlow
      });
    }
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

    const context = resolveTerminalOverlayContext(state);
    const canvasW = config?.canvasWidth ?? GAME_CONFIG.canvasWidth;
    const canvasH = config?.canvasHeight ?? GAME_CONFIG.canvasHeight;
    const layout = getTerminalOverlayLayout(canvasW, canvasH, context);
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
      headingText: context.isCampaign ? 'CHAMBER FAILED' : 'CHAMBER FAILURE'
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

    for (let i = 0; i < buttons.length; i += 1) {
      const btn = buttons[i];
      drawTerminalButton(ctx, {
        btn,
        hovered: hoveredButtonId === btn.id,
        palette,
        hoverFill: 'rgba(48, 22, 24, 0.96)',
        hoverBorder: palette.ui.failureAccent,
        hoverInner: palette.ui.failureInner,
        hoverAccent: palette.ui.failureAccent
      });
    }
  };
}
