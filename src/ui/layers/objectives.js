import { PUZZLE_CONFIG } from '../../core/config.js';
import { GAME_MODES } from '../../core/state.js';
import { drawIndustrialPanel, truncateTextToWidth } from './primitives.js';

/**
 * Screen-space Objective & Puzzle Status HUD layer rendered on the `ui` pass
 * from read-only state.systems.puzzle snapshots.
 */
export function createObjectiveHudLayer(options = {}) {
  return function drawObjectiveHud({ ctx, state, palette, config }) {
    if (state?.mode === GAME_MODES.MENU) {
      return;
    }

    const puzzle = state?.systems?.puzzle;
    if (!puzzle || !puzzle.hasPuzzle) {
      return;
    }

    const visibleObjectives = [];
    for (let i = 0; i < puzzle.objectives.length; i += 1) {
      const obj = puzzle.objectives[i];
      if (obj.hiddenUntilUnlocked && obj.status === 'locked') {
        continue;
      }
      visibleObjectives.push(obj);
    }

    const isCompleted = Boolean(puzzle.completed);
    const isFailed = Boolean(puzzle.failed);

    // Do not render an empty box when all objectives remain hidden unless solved/failed.
    if (visibleObjectives.length === 0 && !isCompleted && !isFailed) {
      return;
    }

    const puzzleCfg = config?.puzzle ?? PUZZLE_CONFIG;
    const width = options.width ?? puzzleCfg.hudWidth ?? PUZZLE_CONFIG.hudWidth;
    const marginRight =
      options.marginRight ?? puzzleCfg.hudMarginRight ?? PUZZLE_CONFIG.hudMarginRight;
    const top = options.top ?? puzzleCfg.hudTop ?? PUZZLE_CONFIG.hudTop;

    const canvasW = config.canvasWidth;
    const x = options.x ?? canvasW - width - marginRight;
    const y = top;
    const rowHeight = 20;
    const headerHeight = 26;
    const padBottom = visibleObjectives.length > 0 ? 8 : 4;
    const height = headerHeight + visibleObjectives.length * rowHeight + padBottom;

    // 1. Dark industrial panel & brass/cyan border.
    drawIndustrialPanel(ctx, {
      x,
      y,
      width,
      height,
      radius: 6,
      fillColor: palette.ui.panelBg,
      borderColor: isCompleted
        ? palette.water.cyanGlow
        : isFailed
          ? palette.ui.warning
          : palette.metal.brass,
      borderWidth: isCompleted ? 1.8 : 1.4,
      innerColor: isCompleted ? palette.ui.panelInnerCyan : palette.ui.panelInnerBrass
    });

    // 2. Header row.
    const padX = 12;
    const headerY = y + 14;
    const fontFamily = palette.ui.fontFamily;
    if (typeof ctx.fillText === 'function') {
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.font = `600 10.5px ${fontFamily}`;
      ctx.fillStyle = palette.ui.parchment;
      ctx.fillText('OBJECTIVES', x + padX, headerY);

      ctx.textAlign = 'right';
      ctx.font = `700 10px ${fontFamily}`;
      if (isCompleted) {
        ctx.fillStyle = palette.water.cyanGlow;
        ctx.fillText('SOLVED', x + width - padX, headerY);
      } else if (isFailed) {
        ctx.fillStyle = palette.ui.warning;
        ctx.fillText('FAILED', x + width - padX, headerY);
      } else {
        ctx.fillStyle = palette.metal.brassBright;
        ctx.fillText(
          `${puzzle.completedRequiredCount}/${puzzle.requiredCount}`,
          x + width - padX,
          headerY
        );
      }
    }

    // 3. Objective checklist rows with width-safe ellipsis truncation.
    const iconX = x + padX + 5;
    const textX = iconX + 12;
    const maxTextWidth = Math.max(0, x + width - padX - textX);

    for (let i = 0; i < visibleObjectives.length; i += 1) {
      const obj = visibleObjectives[i];
      const rowY = y + headerHeight + i * rowHeight + rowHeight * 0.5;
      const objDone = obj.completed;
      const objLocked = obj.status === 'locked';

      ctx.beginPath();
      ctx.arc(iconX, rowY, 4.5, 0, Math.PI * 2);
      if (objDone) {
        ctx.fillStyle = 'rgba(44, 230, 255, 0.22)';
        ctx.fill();
        ctx.strokeStyle = palette.water.cyanGlow;
        ctx.lineWidth = 1.4;
        ctx.stroke();

        ctx.beginPath();
        ctx.moveTo(iconX - 2.3, rowY + 0.2);
        ctx.lineTo(iconX - 0.5, rowY + 2);
        ctx.lineTo(iconX + 2.6, rowY - 2);
        ctx.stroke();
      } else if (objLocked) {
        ctx.strokeStyle = palette.ui.lockedStroke;
        ctx.lineWidth = 1.2;
        ctx.stroke();
      } else {
        ctx.strokeStyle = palette.metal.brassBright;
        ctx.lineWidth = 1.4;
        ctx.stroke();
      }

      if (typeof ctx.fillText === 'function') {
        ctx.textAlign = 'left';
        ctx.textBaseline = 'middle';
        ctx.font = objDone ? `500 11px ${fontFamily}` : `600 11px ${fontFamily}`;
        ctx.fillStyle = objDone
          ? palette.ui.solvedLabel
          : objLocked
            ? palette.ui.muted
            : palette.ui.parchment;

        const label = truncateTextToWidth(ctx, obj.title, maxTextWidth, {
          suffix: obj.required ? '' : ' (Opt)',
          approxCharWidth: 6.2
        });
        ctx.fillText(label, textX, rowY);
      }
    }
  };
}
