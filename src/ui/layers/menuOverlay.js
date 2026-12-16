import { GAME_CONFIG } from '../../core/config.js';
import { GAME_MODES } from '../../core/state.js';
import { drawAudioMuteBadge, getMenuAudioHudLayout } from './audio.js';
import { drawIndustrialPanel, drawRoundedRectPath, truncateTextToWidth } from './primitives.js';

export const MENU_SCREENS = Object.freeze({
  TITLE: 'title',
  LEVEL_SELECT: 'level_select',
  CONTROLS: 'controls'
});

export const MENU_LEVEL_STATUS = Object.freeze({
  LOCKED: 'locked',
  UNLOCKED: 'unlocked',
  COMPLETED: 'completed'
});

export const MENU_BUTTON_IDS = Object.freeze({
  START_CAMPAIGN: 'start-campaign',
  CONTINUE_CAMPAIGN: 'continue-campaign',
  LEVEL_SELECT: 'level-select',
  CONTROLS: 'controls',
  BACK: 'back'
});

export const MENU_CONTROL_ENTRIES = Object.freeze([
  Object.freeze({ keys: 'WASD / Arrow Keys', action: 'Move' }),
  Object.freeze({ keys: 'E', action: 'Interact' }),
  Object.freeze({ keys: 'Hold Space', action: 'Charge Flywheel' }),
  Object.freeze({ keys: 'Mouse Click', action: 'Operate Gates' }),
  Object.freeze({ keys: 'ESC / P', action: 'Pause' }),
  Object.freeze({ keys: 'R', action: 'Restart Chamber' }),
  Object.freeze({ keys: 'M', action: 'Mute / Unmute Audio' })
]);

export function levelButtonId(levelNumber) {
  return `level-${levelNumber}`;
}

function buildCampaignProgressModel({ levels = [], progressionSnapshot = null, totalLevels = GAME_CONFIG.totalLevels } = {}) {
  const unlockedLevel = Number.isInteger(progressionSnapshot?.unlockedLevel)
    ? progressionSnapshot.unlockedLevel
    : 1;
  const completedSet = new Set(
    Array.isArray(progressionSnapshot?.completedLevels) ? progressionSnapshot.completedLevels : []
  );
  const resolvedTotal = Number.isInteger(progressionSnapshot?.totalLevels)
    ? progressionSnapshot.totalLevels
    : totalLevels;
  const campaignCompleted = Boolean(
    progressionSnapshot?.campaignCompleted ?? completedSet.size >= resolvedTotal
  );
  const hasSavedProgress = completedSet.size > 0 || unlockedLevel > 1;
  const canContinue = hasSavedProgress && !campaignCompleted;
  const continueLevel = Math.max(1, Math.min(resolvedTotal, unlockedLevel));

  const sortedLevels = [...levels]
    .filter((entry) => entry && Number.isInteger(entry.number))
    .sort((a, b) => a.number - b.number)
    .slice(0, resolvedTotal)
    .map((lvl) => {
      const completed = completedSet.has(lvl.number);
      const unlocked = lvl.number <= unlockedLevel;
      const status = completed
        ? MENU_LEVEL_STATUS.COMPLETED
        : unlocked
          ? MENU_LEVEL_STATUS.UNLOCKED
          : MENU_LEVEL_STATUS.LOCKED;

      return Object.freeze({
        number: lvl.number,
        id: lvl.id,
        name: lvl.name ?? `Chamber ${lvl.number}`,
        subtitle: lvl.subtitle ?? '',
        status,
        unlocked,
        completed
      });
    });

  return Object.freeze({
    levels: Object.freeze(sortedLevels),
    unlockedLevel,
    completedCount: completedSet.size,
    totalLevels: resolvedTotal,
    campaignCompleted,
    hasSavedProgress,
    canContinue,
    continueLevel
  });
}

/**
 * Computes deterministic screen-space geometry for Title, Level Select, and Controls screens
 * within the logical 960x540 Canvas viewport.
 */
export function getMenuOverlayLayout({
  screen = MENU_SCREENS.TITLE,
  levels = [],
  progression = null,
  canvasWidth = GAME_CONFIG.canvasWidth,
  canvasHeight = GAME_CONFIG.canvasHeight
} = {}) {
  const progress = buildCampaignProgressModel({ levels, progressionSnapshot: progression });

  if (screen === MENU_SCREENS.LEVEL_SELECT) {
    const width = 680;
    const height = 468;
    const x = Math.round((canvasWidth - width) * 0.5);
    const y = Math.round((canvasHeight - height) * 0.5);

    const cardWidth = 616;
    const cardHeight = 56;
    const cardX = Math.round(x + (width - cardWidth) * 0.5);
    const startY = y + 92;
    const gap = 8;

    const buttons = [];
    for (let i = 0; i < progress.levels.length; i += 1) {
      const entry = progress.levels[i];
      buttons.push(
        Object.freeze({
          id: levelButtonId(entry.number),
          action: 'select-level',
          levelNumber: entry.number,
          label: entry.name,
          subtitle: entry.subtitle,
          status: entry.status,
          disabled: !entry.unlocked,
          x: cardX,
          y: startY + i * (cardHeight + gap),
          width: cardWidth,
          height: cardHeight
        })
      );
    }

    const backWidth = 200;
    const backHeight = 36;
    buttons.push(
      Object.freeze({
        id: MENU_BUTTON_IDS.BACK,
        action: 'back',
        label: 'BACK',
        shortcut: 'ESC',
        disabled: false,
        x: Math.round(x + (width - backWidth) * 0.5),
        y: y + height - 52,
        width: backWidth,
        height: backHeight
      })
    );

    return Object.freeze({
      screen: MENU_SCREENS.LEVEL_SELECT,
      canvasWidth,
      canvasHeight,
      panel: Object.freeze({ x, y, width, height }),
      headingY: y + 32,
      subHeadingY: y + 58,
      dividerY: y + 74,
      progress,
      buttons: Object.freeze(buttons)
    });
  }

  if (screen === MENU_SCREENS.CONTROLS) {
    const width = 580;
    const height = 424;
    const x = Math.round((canvasWidth - width) * 0.5);
    const y = Math.round((canvasHeight - height) * 0.5);

    const backWidth = 200;
    const backHeight = 36;
    const buttons = Object.freeze([
      Object.freeze({
        id: MENU_BUTTON_IDS.BACK,
        action: 'back',
        label: 'BACK',
        shortcut: 'ESC',
        disabled: false,
        x: Math.round(x + (width - backWidth) * 0.5),
        y: y + height - 54,
        width: backWidth,
        height: backHeight
      })
    ]);

    return Object.freeze({
      screen: MENU_SCREENS.CONTROLS,
      canvasWidth,
      canvasHeight,
      panel: Object.freeze({ x, y, width, height }),
      headingY: y + 34,
      subHeadingY: y + 58,
      dividerY: y + 76,
      rowsStartY: y + 110,
      rowHeight: 34,
      progress,
      buttons
    });
  }

  // TITLE screen
  const width = 496;
  const height = 424;
  const x = Math.round((canvasWidth - width) * 0.5);
  const y = Math.round((canvasHeight - height) * 0.5);

  const specs = [
    {
      id: MENU_BUTTON_IDS.START_CAMPAIGN,
      action: 'start-campaign',
      label: 'START CAMPAIGN',
      hint: 'CHAMBER 1',
      disabled: false
    }
  ];
  if (progress.canContinue) {
    specs.push({
      id: MENU_BUTTON_IDS.CONTINUE_CAMPAIGN,
      action: 'continue-campaign',
      label: 'CONTINUE CAMPAIGN',
      hint: `CHAMBER ${progress.continueLevel}`,
      disabled: false
    });
  }
  specs.push(
    {
      id: MENU_BUTTON_IDS.LEVEL_SELECT,
      action: 'level-select',
      label: 'LEVEL SELECT',
      hint: `${progress.completedCount}/${progress.totalLevels} SOLVED`,
      disabled: false
    },
    {
      id: MENU_BUTTON_IDS.CONTROLS,
      action: 'controls',
      label: 'CONTROLS',
      hint: 'KEYS & MOUSE',
      disabled: false
    }
  );

  const btnWidth = 320;
  const btnHeight = 42;
  const btnGap = 12;
  const totalBtnsHeight = specs.length * btnHeight + (specs.length - 1) * btnGap;
  const areaTop = y + 162;
  const areaHeight = height - 204;
  const firstBtnY = Math.round(areaTop + Math.max(0, (areaHeight - totalBtnsHeight) * 0.5));
  const btnX = Math.round(x + (width - btnWidth) * 0.5);

  const buttons = specs.map((spec, idx) =>
    Object.freeze({
      ...spec,
      x: btnX,
      y: firstBtnY + idx * (btnHeight + btnGap),
      width: btnWidth,
      height: btnHeight
    })
  );

  return Object.freeze({
    screen: MENU_SCREENS.TITLE,
    canvasWidth,
    canvasHeight,
    panel: Object.freeze({ x, y, width, height }),
    titleY: y + 54,
    subtitleY: y + 86,
    dividerY: y + 112,
    progressY: y + 134,
    footerY: y + height - 22,
    progress,
    buttons: Object.freeze(buttons)
  });
}

/**
 * Hit-tests screen-space pointer coordinates against buttons in a menu layout.
 */
export function hitTestMenuOverlayButton(x, y, layoutOrOptions = {}) {
  if (typeof x !== 'number' || !Number.isFinite(x) || typeof y !== 'number' || !Number.isFinite(y)) {
    return null;
  }

  const layout =
    layoutOrOptions && Array.isArray(layoutOrOptions.buttons)
      ? layoutOrOptions
      : getMenuOverlayLayout(layoutOrOptions);

  for (let i = 0; i < layout.buttons.length; i += 1) {
    const btn = layout.buttons[i];
    if (x >= btn.x && x <= btn.x + btn.width && y >= btn.y && y <= btn.y + btn.height) {
      return btn;
    }
  }
  return null;
}

/**
 * Coordinates campaign menu navigation, keyboard/pointer selection, screen transitions,
 * and level launching via the existing ProgressionSystem and LevelLoader.
 */
export function createMenuController({
  levels = [],
  progression = null,
  levelLoader: initialLevelLoader = null,
  state: providedState = null,
  events: providedEvents = null,
  config = GAME_CONFIG
} = {}) {
  let activeLevels = Array.isArray(levels) ? [...levels] : [];
  let screen = MENU_SCREENS.TITLE;
  let hoveredButtonId = null;
  let selectedButtonId = MENU_BUTTON_IDS.START_CAMPAIGN;
  let levelLoader = initialLevelLoader;
  let lastPointerX = null;
  let lastPointerY = null;
  let lastContext = null;

  function resolveState(ctxOverride = lastContext) {
    return providedState ?? ctxOverride?.state ?? null;
  }

  function resolveEvents(ctxOverride = lastContext) {
    return providedEvents ?? ctxOverride?.events ?? null;
  }

  function resolveProgressionSnapshot(targetState = resolveState()) {
    if (progression && typeof progression.getSnapshot === 'function') {
      return progression.getSnapshot();
    }
    const prog = targetState?.getSnapshot?.()?.progression;
    if (prog) {
      return {
        ...prog,
        campaignCompleted: prog.completedLevels.length >= prog.totalLevels
      };
    }
    return null;
  }

  function getLayout(ctxOverride = lastContext) {
    const targetState = resolveState(ctxOverride);
    const progSnap = resolveProgressionSnapshot(targetState);
    const canvasW = config?.canvasWidth ?? GAME_CONFIG.canvasWidth;
    const canvasH = config?.canvasHeight ?? GAME_CONFIG.canvasHeight;
    return getMenuOverlayLayout({
      screen,
      levels: activeLevels,
      progression: progSnap,
      canvasWidth: canvasW,
      canvasHeight: canvasH
    });
  }

  function getSelectableButtons(layout) {
    return layout.buttons.filter((btn) => !btn.disabled);
  }

  function ensureValidSelection(layout) {
    const selectable = getSelectableButtons(layout);
    if (selectable.length === 0) {
      selectedButtonId = null;
      return selectable;
    }
    if (!selectable.some((btn) => btn.id === selectedButtonId)) {
      selectedButtonId = selectable[0].id;
    }
    return selectable;
  }

  function getSnapshot(ctxOverride = lastContext) {
    const targetState = resolveState(ctxOverride);
    const layout = getLayout(ctxOverride);
    ensureValidSelection(layout);

    return Object.freeze({
      active: targetState?.getMode?.() === GAME_MODES.MENU,
      screen,
      hoveredButtonId,
      selectedButtonId,
      canContinue: layout.progress.canContinue,
      continueLevel: layout.progress.continueLevel,
      hasSavedProgress: layout.progress.hasSavedProgress,
      completedCount: layout.progress.completedCount,
      totalLevels: layout.progress.totalLevels,
      unlockedLevel: layout.progress.unlockedLevel,
      campaignCompleted: layout.progress.campaignCompleted,
      levels: layout.progress.levels,
      buttons: layout.buttons
    });
  }

  function syncSlice(ctxOverride = lastContext) {
    const targetState = resolveState(ctxOverride);
    targetState?.setSystemSlice?.('menu', getSnapshot(ctxOverride));
  }

  function openScreen(nextScreen, ctxOverride = lastContext) {
    const valid = Object.values(MENU_SCREENS);
    if (!valid.includes(nextScreen)) {
      throw new RangeError(`Unknown menu screen: "${nextScreen}".`);
    }
    const previousScreen = screen;
    screen = nextScreen;
    hoveredButtonId = null;
    const layout = getLayout(ctxOverride);
    const selectable = getSelectableButtons(layout);
    selectedButtonId = selectable[0]?.id ?? null;
    syncSlice(ctxOverride);

    if (previousScreen !== nextScreen) {
      resolveEvents(ctxOverride)?.emit('menu:screenChanged', {
        previousScreen,
        screen: nextScreen
      });
    }
    return getSnapshot(ctxOverride);
  }

  function moveSelection(delta, ctxOverride = lastContext) {
    const layout = getLayout(ctxOverride);
    const selectable = ensureValidSelection(layout);
    if (selectable.length === 0) {
      return null;
    }
    const currentIdx = Math.max(
      0,
      selectable.findIndex((btn) => btn.id === selectedButtonId)
    );
    const nextIdx = (currentIdx + delta + selectable.length) % selectable.length;
    const previousButtonId = selectedButtonId;
    selectedButtonId = selectable[nextIdx].id;
    syncSlice(ctxOverride);
    if (previousButtonId !== selectedButtonId) {
      resolveEvents(ctxOverride)?.emit('menu:selectionChanged', {
        screen,
        previousButtonId,
        buttonId: selectedButtonId
      });
    }
    return selectedButtonId;
  }

  function launchLevel(levelNumber, ctxOverride = lastContext) {
    if (!levelLoader || typeof levelLoader.loadLevel !== 'function') {
      throw new Error('Cannot launch campaign level: levelLoader is unavailable.');
    }
    const progSnap = resolveProgressionSnapshot(resolveState(ctxOverride));
    if (progSnap && levelNumber > progSnap.unlockedLevel) {
      resolveEvents(ctxOverride)?.emit('menu:selectionRejected', {
        screen,
        buttonId: levelButtonId(levelNumber),
        levelNumber,
        reason: 'locked'
      });
      return Object.freeze({ launched: false, reason: 'locked', levelNumber });
    }
    if (progression && !progression.canSelectLevel(levelNumber)) {
      resolveEvents(ctxOverride)?.emit('menu:selectionRejected', {
        screen,
        buttonId: levelButtonId(levelNumber),
        levelNumber,
        reason: 'locked'
      });
      return Object.freeze({ launched: false, reason: 'locked', levelNumber });
    }

    hoveredButtonId = null;
    screen = MENU_SCREENS.TITLE;
    const loaded = levelLoader.loadLevel(levelNumber, {
      enforceProgression: true,
      start: true,
      startLoop: true
    });
    syncSlice(ctxOverride);
    return Object.freeze({ launched: true, levelNumber: loaded.number, level: loaded });
  }

  function activateButton(buttonId, ctxOverride = lastContext) {
    const layout = getLayout(ctxOverride);
    const btn = layout.buttons.find((entry) => entry.id === buttonId);
    if (!btn || btn.disabled) {
      resolveEvents(ctxOverride)?.emit('menu:selectionRejected', {
        screen,
        buttonId: btn?.id ?? buttonId,
        levelNumber: btn?.levelNumber ?? null,
        reason: btn ? 'disabled' : 'not-found'
      });
      return Object.freeze({ activated: false, reason: btn ? 'disabled' : 'not-found', buttonId });
    }

    if (btn.action === 'start-campaign') {
      resolveEvents(ctxOverride)?.emit('menu:buttonActivated', {
        screen,
        buttonId: btn.id,
        action: btn.action,
        levelNumber: 1
      });
      return launchLevel(1, ctxOverride);
    }
    if (btn.action === 'continue-campaign') {
      if (!layout.progress.canContinue) {
        resolveEvents(ctxOverride)?.emit('menu:selectionRejected', {
          screen,
          buttonId: btn.id,
          levelNumber: null,
          reason: 'unavailable'
        });
        return Object.freeze({ activated: false, reason: 'unavailable', buttonId });
      }
      resolveEvents(ctxOverride)?.emit('menu:buttonActivated', {
        screen,
        buttonId: btn.id,
        action: btn.action,
        levelNumber: layout.progress.continueLevel
      });
      return launchLevel(layout.progress.continueLevel, ctxOverride);
    }
    if (btn.action === 'level-select') {
      resolveEvents(ctxOverride)?.emit('menu:buttonActivated', {
        screen,
        buttonId: btn.id,
        action: btn.action,
        levelNumber: null
      });
      openScreen(MENU_SCREENS.LEVEL_SELECT, ctxOverride);
      return Object.freeze({ activated: true, screen: MENU_SCREENS.LEVEL_SELECT });
    }
    if (btn.action === 'controls') {
      resolveEvents(ctxOverride)?.emit('menu:buttonActivated', {
        screen,
        buttonId: btn.id,
        action: btn.action,
        levelNumber: null
      });
      openScreen(MENU_SCREENS.CONTROLS, ctxOverride);
      return Object.freeze({ activated: true, screen: MENU_SCREENS.CONTROLS });
    }
    if (btn.action === 'back') {
      resolveEvents(ctxOverride)?.emit('menu:buttonActivated', {
        screen,
        buttonId: btn.id,
        action: btn.action,
        levelNumber: null
      });
      openScreen(MENU_SCREENS.TITLE, ctxOverride);
      return Object.freeze({ activated: true, screen: MENU_SCREENS.TITLE });
    }
    if (btn.action === 'select-level') {
      const outcome = launchLevel(btn.levelNumber, ctxOverride);
      if (outcome.launched) {
        resolveEvents(ctxOverride)?.emit('menu:buttonActivated', {
          screen,
          buttonId: btn.id,
          action: btn.action,
          levelNumber: btn.levelNumber
        });
      }
      return outcome;
    }

    return Object.freeze({ activated: false, reason: 'unknown-action', buttonId });
  }

  function activateSelected(ctxOverride = lastContext) {
    const layout = getLayout(ctxOverride);
    ensureValidSelection(layout);
    if (!selectedButtonId) {
      return Object.freeze({ activated: false, reason: 'no-selection' });
    }
    return activateButton(selectedButtonId, ctxOverride);
  }

  function handleMenuInput(ctx) {
    lastContext = ctx ?? null;
    const input = ctx?.input;
    const layout = getLayout(ctx);
    ensureValidSelection(layout);

    if (input) {
      // 1. Keyboard navigation
      if (input.wasKeyPressed?.('Escape') && screen !== MENU_SCREENS.TITLE) {
        openScreen(MENU_SCREENS.TITLE, ctx);
        return 'menu-back';
      }
      let keyboardMoved = false;
      if (input.wasKeyPressed?.('ArrowUp') || input.wasKeyPressed?.('KeyW')) {
        hoveredButtonId = null;
        moveSelection(-1, ctx);
        keyboardMoved = true;
      } else if (input.wasKeyPressed?.('ArrowDown') || input.wasKeyPressed?.('KeyS')) {
        hoveredButtonId = null;
        moveSelection(1, ctx);
        keyboardMoved = true;
      }

      if (input.wasKeyPressed?.('Enter') || input.wasKeyPressed?.('Space')) {
        const outcome = activateSelected(ctx);
        if (outcome?.launched) {
          return 'menu-launched';
        }
        return 'menu-activated';
      }

      // 2. Pointer hover & click (only update hover/selection when pointer actually moves or clicks)
      const pointer = input.getPointer?.();
      const pointerInside = Boolean(pointer?.inside);
      const pointerPressed = Boolean(input.wasPointerPressed?.(0));
      const pointerMoved =
        pointerInside && (pointer.x !== lastPointerX || pointer.y !== lastPointerY);
      lastPointerX = pointerInside ? pointer.x : null;
      lastPointerY = pointerInside ? pointer.y : null;

      const hit = pointerInside ? hitTestMenuOverlayButton(pointer.x, pointer.y, layout) : null;
      if (!pointerInside) {
        hoveredButtonId = null;
      } else if (!keyboardMoved && (pointerMoved || pointerPressed)) {
        hoveredButtonId = hit ? hit.id : null;
        if (hit && !hit.disabled) {
          selectedButtonId = hit.id;
        }
      }

      if (pointerPressed && hit) {
        if (hit.disabled) {
          resolveEvents(ctx)?.emit('menu:selectionRejected', {
            screen,
            buttonId: hit.id,
            levelNumber: hit.levelNumber ?? null,
            reason: 'locked'
          });
          return 'menu-rejected';
        }
        const outcome = activateButton(hit.id, ctx);
        if (outcome?.launched) {
          return 'menu-launched';
        }
        return 'menu-activated';
      }
    }

    syncSlice(ctx);
    return 'menu-active';
  }

  function reset(ctxOverride = lastContext) {
    hoveredButtonId = null;
    lastPointerX = null;
    lastPointerY = null;
    screen = MENU_SCREENS.TITLE;
    const layout = getLayout(ctxOverride);
    const selectable = getSelectableButtons(layout);
    selectedButtonId = selectable[0]?.id ?? null;
    syncSlice(ctxOverride);
  }

  return Object.freeze({
    openScreen,
    openTitle: (ctxOverride) => openScreen(MENU_SCREENS.TITLE, ctxOverride),
    openLevelSelect: (ctxOverride) => openScreen(MENU_SCREENS.LEVEL_SELECT, ctxOverride),
    openControls: (ctxOverride) => openScreen(MENU_SCREENS.CONTROLS, ctxOverride),
    selectNext: (ctxOverride) => moveSelection(1, ctxOverride),
    selectPrevious: (ctxOverride) => moveSelection(-1, ctxOverride),
    activateSelected,
    activateButton,
    handleMenuInput,
    setLevelLoader: (nextLoader) => {
      levelLoader = nextLoader;
    },
    setLevels: (nextLevels) => {
      activeLevels = Array.isArray(nextLevels) ? [...nextLevels] : [];
    },
    getLayout,
    getSnapshot,
    syncSlice,
    reset
  });
}

function drawGearEmblem(ctx, cx, cy, outerR, teeth, rotation, strokeColor, fillColor) {
  ctx.save?.();
  ctx.beginPath();
  const steps = teeth * 2;
  for (let i = 0; i < steps; i += 1) {
    const a0 = rotation + (i / steps) * Math.PI * 2;
    const a1 = rotation + ((i + 0.65) / steps) * Math.PI * 2;
    const r = i % 2 === 0 ? outerR : outerR - 8;
    const px = cx + Math.cos(a0) * r;
    const py = cy + Math.sin(a0) * r;
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
    ctx.lineTo(cx + Math.cos(a1) * r, cy + Math.sin(a1) * r);
  }
  ctx.closePath();
  ctx.fillStyle = fillColor;
  ctx.fill();
  ctx.strokeStyle = strokeColor;
  ctx.lineWidth = 1.3;
  ctx.stroke();

  ctx.beginPath();
  ctx.arc(cx, cy, Math.max(8, outerR * 0.42), 0, Math.PI * 2);
  ctx.strokeStyle = strokeColor;
  ctx.stroke();
  ctx.restore?.();
}

function drawBackdropAtmosphere(ctx, canvasW, canvasH, elapsedSeconds, palette) {
  ctx.fillStyle = 'rgba(6, 9, 14, 0.88)';
  ctx.fillRect(0, 0, canvasW, canvasH);

  const radial = ctx.createRadialGradient(
    canvasW * 0.5,
    canvasH * 0.46,
    canvasW * 0.08,
    canvasW * 0.5,
    canvasH * 0.5,
    canvasW * 0.72
  );
  radial.addColorStop(0, 'rgba(44, 230, 255, 0.08)');
  radial.addColorStop(0.45, 'rgba(18, 28, 38, 0.35)');
  radial.addColorStop(1, 'rgba(4, 6, 10, 0.92)');
  ctx.fillStyle = radial;
  ctx.fillRect(0, 0, canvasW, canvasH);

  // Subtle decorative gears framing the background
  const rot = (elapsedSeconds ?? 0) * 0.14;
  ctx.globalAlpha = 0.24;
  drawGearEmblem(ctx, 134, 132, 62, 12, rot, palette.metal.brassDim, 'rgba(20, 26, 34, 0.4)');
  drawGearEmblem(ctx, 826, 408, 72, 14, -rot * 0.8, palette.metal.brassDim, 'rgba(20, 26, 34, 0.4)');
  drawGearEmblem(ctx, 810, 128, 42, 10, rot * 1.1, palette.water.mid, 'rgba(14, 38, 52, 0.35)');
  drawGearEmblem(ctx, 148, 412, 46, 10, -rot * 1.2, palette.water.mid, 'rgba(14, 38, 52, 0.35)');
  ctx.globalAlpha = 1;
}

function drawCornerBolts(ctx, panel, color) {
  const offset = 12;
  const coords = [
    [panel.x + offset, panel.y + offset],
    [panel.x + panel.width - offset, panel.y + offset],
    [panel.x + offset, panel.y + panel.height - offset],
    [panel.x + panel.width - offset, panel.y + panel.height - offset]
  ];
  ctx.fillStyle = color;
  for (let i = 0; i < coords.length; i += 1) {
    ctx.beginPath();
    ctx.arc(coords[i][0], coords[i][1], 2.4, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawAccentDivider(ctx, x1, x2, y, palette) {
  ctx.strokeStyle = palette.ui.frameBorder;
  ctx.lineWidth = 1;
  ctx.beginPath();
  ctx.moveTo(x1, y);
  ctx.lineTo(x2, y);
  ctx.stroke();

  const mid = (x1 + x2) * 0.5;
  ctx.strokeStyle = palette.water.cyanGlow;
  ctx.globalAlpha = 0.72;
  ctx.lineWidth = 1.8;
  ctx.beginPath();
  ctx.moveTo(mid - 48, y);
  ctx.lineTo(mid + 48, y);
  ctx.stroke();
  ctx.globalAlpha = 1;
}

function drawActionButton(ctx, btn, { highlighted, palette }) {
  const fontFamily = palette.ui.fontFamily;
  drawIndustrialPanel(ctx, {
    x: btn.x,
    y: btn.y,
    width: btn.width,
    height: btn.height,
    radius: 5,
    fillColor: highlighted ? 'rgba(16, 42, 58, 0.96)' : 'rgba(17, 24, 33, 0.95)',
    borderColor: highlighted ? palette.water.cyanGlow : palette.metal.brass,
    borderWidth: highlighted ? 1.8 : 1.3,
    innerColor: highlighted ? palette.ui.panelInnerCyan : palette.ui.panelInnerBrass,
    innerInset: 2
  });

  if (highlighted) {
    ctx.fillStyle = palette.water.cyanGlow;
    ctx.beginPath();
    ctx.arc(btn.x + 14, btn.y + btn.height * 0.5, 2.7, 0, Math.PI * 2);
    ctx.fill();
  }

  if (typeof ctx.fillText === 'function') {
    const centerY = btn.y + btn.height * 0.5;
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'left';
    ctx.font = `700 12.5px ${fontFamily}`;
    ctx.fillStyle = highlighted ? '#effcff' : palette.ui.parchment;
    ctx.fillText(btn.label, btn.x + 26, centerY);

    const rightLabel = btn.hint ?? btn.shortcut ?? '';
    if (rightLabel) {
      ctx.textAlign = 'right';
      ctx.font = `600 10px ${fontFamily}`;
      ctx.fillStyle = highlighted ? palette.water.cyanGlow : palette.metal.brassBright;
      ctx.fillText(rightLabel, btn.x + btn.width - 14, centerY);
    }
  }
}

function drawLevelRowCard(ctx, btn, { highlighted, palette }) {
  const fontFamily = palette.ui.fontFamily;
  const isLocked = btn.status === MENU_LEVEL_STATUS.LOCKED || btn.disabled;
  const isCompleted = btn.status === MENU_LEVEL_STATUS.COMPLETED;

  const borderColor = isLocked
    ? palette.ui.lockedStroke
    : highlighted
      ? palette.water.cyanGlow
      : isCompleted
        ? palette.water.mid
        : palette.metal.brass;

  drawIndustrialPanel(ctx, {
    x: btn.x,
    y: btn.y,
    width: btn.width,
    height: btn.height,
    radius: 5,
    fillColor: isLocked
      ? 'rgba(12, 16, 22, 0.78)'
      : highlighted
        ? 'rgba(16, 40, 56, 0.95)'
        : 'rgba(17, 24, 33, 0.94)',
    borderColor,
    borderWidth: highlighted && !isLocked ? 1.8 : 1.3,
    innerColor: isLocked
      ? 'rgba(46, 56, 69, 0.25)'
      : highlighted
        ? palette.ui.panelInnerCyan
        : palette.ui.panelInnerBrass,
    innerInset: 2
  });

  // Number badge box
  const badgeX = btn.x + 12;
  const badgeY = btn.y + 10;
  const badgeW = 36;
  const badgeH = btn.height - 20;
  drawRoundedRectPath(ctx, badgeX, badgeY, badgeW, badgeH, 4);
  ctx.fillStyle = isLocked ? '#10151d' : isCompleted ? 'rgba(23, 107, 140, 0.35)' : 'rgba(110, 81, 40, 0.28)';
  ctx.fill();
  ctx.strokeStyle = isLocked ? palette.ui.lockedStroke : isCompleted ? palette.water.cyanGlow : palette.metal.brass;
  ctx.lineWidth = 1;
  ctx.stroke();

  if (typeof ctx.fillText === 'function') {
    ctx.textBaseline = 'middle';
    ctx.textAlign = 'center';
    ctx.font = `700 13px ${fontFamily}`;
    ctx.fillStyle = isLocked ? palette.ui.muted : isCompleted ? palette.water.cyanGlow : palette.metal.brassBright;
    ctx.fillText(`0${btn.levelNumber}`, badgeX + badgeW * 0.5, badgeY + badgeH * 0.5);

    const textX = badgeX + badgeW + 14;
    const statusWidth = 136;
    const maxTitleW = Math.max(120, btn.width - (textX - btn.x) - statusWidth - 18);

    ctx.textAlign = 'left';
    ctx.font = `700 13px ${fontFamily}`;
    ctx.fillStyle = isLocked ? palette.ui.muted : highlighted ? '#effcff' : palette.ui.parchment;
    const safeTitle = truncateTextToWidth(ctx, btn.label, maxTitleW, { approxCharWidth: 6.8 });
    ctx.fillText(safeTitle, textX, btn.y + 20);

    ctx.font = `500 10.5px ${fontFamily}`;
    ctx.fillStyle = isLocked ? '#606a78' : palette.metal.brassBright;
    const safeSub = truncateTextToWidth(ctx, btn.subtitle || `Chamber ${btn.levelNumber}`, maxTitleW, {
      approxCharWidth: 5.6
    });
    ctx.fillText(safeSub, textX, btn.y + 38);

    // Status pill text
    const statusText = isLocked ? 'LOCKED' : isCompleted ? 'COMPLETED • REPLAY' : 'UNLOCKED';
    ctx.textAlign = 'right';
    ctx.font = `700 10.5px ${fontFamily}`;
    ctx.fillStyle = isLocked
      ? palette.ui.muted
      : isCompleted
        ? palette.water.cyanGlow
        : palette.metal.brassBright;
    ctx.fillText(statusText, btn.x + btn.width - 16, btn.y + btn.height * 0.5);
  }
}

/**
 * Screen-space Dark Industrial Fantasy Campaign Menu Overlay rendered on the `ui` pass
 * strictly when `state.mode === GAME_MODES.MENU`.
 */
export function createMenuOverlayLayer() {
  return function drawMenuOverlay({ ctx, state, palette, config, elapsedSeconds }) {
    if (state?.mode !== GAME_MODES.MENU) {
      return;
    }

    const menu = state?.systems?.menu;
    if (!menu) {
      return;
    }

    const canvasW = config?.canvasWidth ?? GAME_CONFIG.canvasWidth;
    const canvasH = config?.canvasHeight ?? GAME_CONFIG.canvasHeight;
    const layout = getMenuOverlayLayout({
      screen: menu.screen ?? MENU_SCREENS.TITLE,
      levels: menu.levels ?? [],
      progression: state?.progression ?? {
        unlockedLevel: menu.unlockedLevel ?? 1,
        totalLevels: menu.totalLevels ?? GAME_CONFIG.totalLevels,
        completedLevels: (menu.levels ?? []).filter((l) => l.completed).map((l) => l.number)
      },
      canvasWidth: canvasW,
      canvasHeight: canvasH
    });
    const { panel, buttons, progress } = layout;
    const activeHighlightId = menu.hoveredButtonId ?? menu.selectedButtonId ?? null;
    const fontFamily = palette.ui.fontFamily;

    drawBackdropAtmosphere(ctx, canvasW, canvasH, elapsedSeconds, palette);

    drawIndustrialPanel(ctx, {
      x: panel.x,
      y: panel.y,
      width: panel.width,
      height: panel.height,
      radius: 8,
      fillColor: 'rgba(10, 14, 21, 0.96)',
      borderColor: palette.metal.brass,
      borderWidth: 1.9,
      innerColor: palette.ui.panelInnerBrass,
      innerInset: 3.5
    });
    drawCornerBolts(ctx, panel, palette.metal.brassDim);

    if (layout.screen === MENU_SCREENS.TITLE) {
      if (typeof ctx.fillText === 'function') {
        const cx = panel.x + panel.width * 0.5;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';

        ctx.font = '700 26px "Georgia", "Times New Roman", serif';
        ctx.fillStyle = palette.metal.brassBright;
        ctx.fillText('DYNAMO CLEPSYDRA', cx, layout.titleY);

        ctx.font = `700 11px ${fontFamily}`;
        ctx.fillStyle = palette.water.cyanGlow;
        ctx.fillText('THE HEART OF THE MACHINE', cx, layout.subtitleY);
      }

      drawAccentDivider(ctx, panel.x + 36, panel.x + panel.width - 36, layout.dividerY, palette);

      if (typeof ctx.fillText === 'function') {
        const cx = panel.x + panel.width * 0.5;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `600 10.5px ${fontFamily}`;
        ctx.fillStyle = progress.campaignCompleted
          ? palette.water.cyanGlow
          : progress.hasSavedProgress
            ? palette.ui.solvedLabel
            : palette.ui.muted;
        const progressLine = progress.campaignCompleted
          ? `CAMPAIGN COMPLETE  •  ${progress.completedCount} / ${progress.totalLevels} CHAMBERS SOLVED`
          : progress.hasSavedProgress
            ? `SAVED PROGRESS  •  ${progress.completedCount} / ${progress.totalLevels} CHAMBERS SOLVED`
            : 'FIVE HYDROELECTRIC CHAMBERS AWAIT';
        ctx.fillText(progressLine, cx, layout.progressY);
      }

      for (let i = 0; i < buttons.length; i += 1) {
        const btn = buttons[i];
        drawActionButton(ctx, btn, {
          highlighted: btn.id === activeHighlightId,
          palette
        });
      }

      if (typeof ctx.fillText === 'function') {
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `500 10px ${fontFamily}`;
        ctx.fillStyle = palette.ui.muted;
        ctx.fillText('UP / DOWN SELECT   •   ENTER OR CLICK TO CONFIRM', panel.x + panel.width * 0.5, layout.footerY);
      }
    } else if (layout.screen === MENU_SCREENS.LEVEL_SELECT) {
      if (typeof ctx.fillText === 'function') {
        const cx = panel.x + panel.width * 0.5;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `700 18px ${fontFamily}`;
        ctx.fillStyle = palette.ui.parchment;
        ctx.fillText('LEVEL SELECTION', cx, layout.headingY);

        ctx.font = `700 11px ${fontFamily}`;
        ctx.fillStyle = progress.campaignCompleted ? palette.water.cyanGlow : palette.metal.brassBright;
        ctx.fillText(
          `${progress.completedCount} / ${progress.totalLevels} LEVELS COMPLETED`,
          cx,
          layout.subHeadingY
        );
      }

      drawAccentDivider(ctx, panel.x + 32, panel.x + panel.width - 32, layout.dividerY, palette);

      for (let i = 0; i < buttons.length; i += 1) {
        const btn = buttons[i];
        if (btn.action === 'select-level') {
          drawLevelRowCard(ctx, btn, {
            highlighted: !btn.disabled && btn.id === activeHighlightId,
            palette
          });
        } else {
          drawActionButton(ctx, btn, {
            highlighted: btn.id === activeHighlightId,
            palette
          });
        }
      }
    } else {
      // CONTROLS screen
      if (typeof ctx.fillText === 'function') {
        const cx = panel.x + panel.width * 0.5;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.font = `700 18px ${fontFamily}`;
        ctx.fillStyle = palette.ui.parchment;
        ctx.fillText('CONTROLS', cx, layout.headingY);

        ctx.font = `600 10.5px ${fontFamily}`;
        ctx.fillStyle = palette.water.cyanGlow;
        ctx.fillText('CLEPSYDRA CHAMBER OPERATIONS', cx, layout.subHeadingY);
      }

      drawAccentDivider(ctx, panel.x + 36, panel.x + panel.width - 36, layout.dividerY, palette);

      if (typeof ctx.fillText === 'function') {
        const leftX = panel.x + 56;
        const rightX = panel.x + panel.width - 56;
        for (let i = 0; i < MENU_CONTROL_ENTRIES.length; i += 1) {
          const entry = MENU_CONTROL_ENTRIES[i];
          const rowY = layout.rowsStartY + i * layout.rowHeight;

          ctx.strokeStyle = 'rgba(46, 56, 69, 0.35)';
          ctx.lineWidth = 1;
          ctx.beginPath();
          ctx.moveTo(leftX, rowY + layout.rowHeight * 0.45);
          ctx.lineTo(rightX, rowY + layout.rowHeight * 0.45);
          ctx.stroke();

          ctx.textBaseline = 'middle';
          ctx.textAlign = 'left';
          ctx.font = `700 12px ${fontFamily}`;
          ctx.fillStyle = palette.metal.brassBright;
          ctx.fillText(entry.keys, leftX, rowY);

          ctx.textAlign = 'right';
          ctx.font = `500 12px ${fontFamily}`;
          ctx.fillStyle = palette.ui.parchment;
          ctx.fillText(entry.action, rightX, rowY);
        }
      }

      for (let i = 0; i < buttons.length; i += 1) {
        const btn = buttons[i];
        drawActionButton(ctx, btn, {
          highlighted: btn.id === activeHighlightId,
          palette
        });
      }
    }

    const audio = state?.systems?.audio;
    if (audio?.enabled) {
      drawAudioMuteBadge({
        ctx,
        audio,
        layout: getMenuAudioHudLayout(config),
        palette
      });
    }
  };
}
