import { PUZZLE_CONFIG } from '../../core/config.js';

function drawRoundedRectPath(ctx, x, y, width, height, radius) {
  const r = Math.min(radius, width * 0.5, height * 0.5);
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + width - r, y);
  ctx.quadraticCurveTo(x + width, y, x + width, y + r);
  ctx.lineTo(x + width, y + height - r);
  ctx.quadraticCurveTo(x + width, y + height, x + width - r, y + height);
  ctx.lineTo(x + r, y + height);
  ctx.quadraticCurveTo(x, y + height, x, y + height - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}

/**
 * Screen-space Objective & Puzzle Status HUD layer rendered on the `ui` pass
 * from read-only state.systems.puzzle snapshots.
 */
export function createObjectiveHudLayer(options = {}) {
  const width = options.width ?? PUZZLE_CONFIG.hudWidth;
  const marginRight = options.marginRight ?? PUZZLE_CONFIG.hudMarginRight;
  const top = options.top ?? PUZZLE_CONFIG.hudTop;

  return function drawObjectiveHud({ ctx, state, palette, config }) {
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

    const canvasW = config.canvasWidth;
    const x = options.x ?? canvasW - width - marginRight;
    const y = top;
    const rowHeight = 20;
    const headerHeight = 26;
    const padBottom = 8;
    const height = headerHeight + Math.max(1, visibleObjectives.length) * rowHeight + padBottom;

    const isCompleted = Boolean(puzzle.completed);
    const isFailed = Boolean(puzzle.failed);

    // 1. Dark industrial panel & brass/cyan border.
    drawRoundedRectPath(ctx, x, y, width, height, 6);
    ctx.fillStyle = 'rgba(10, 14, 20, 0.88)';
    ctx.fill();

    ctx.strokeStyle = isCompleted
      ? palette.water.cyanGlow
      : isFailed
        ? '#e07b4f'
        : palette.metal.brass;
    ctx.lineWidth = isCompleted ? 1.8 : 1.4;
    ctx.stroke();

    drawRoundedRectPath(ctx, x + 2.5, y + 2.5, width - 5, height - 5, 4);
    ctx.strokeStyle = isCompleted
      ? 'rgba(44, 230, 255, 0.25)'
      : 'rgba(156, 90, 60, 0.35)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // 2. Header row.
    const padX = 12;
    const headerY = y + 14;
    if (typeof ctx.fillText === 'function') {
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.font = '600 10.5px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = palette.ui.parchment;
      ctx.fillText('OBJECTIVES', x + padX, headerY);

      ctx.textAlign = 'right';
      ctx.font = '700 10px "Segoe UI", system-ui, sans-serif';
      if (isCompleted) {
        ctx.fillStyle = palette.water.cyanGlow;
        ctx.fillText('SOLVED', x + width - padX, headerY);
      } else if (isFailed) {
        ctx.fillStyle = '#e07b4f';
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

    // 3. Objective checklist rows.
    for (let i = 0; i < visibleObjectives.length; i += 1) {
      const obj = visibleObjectives[i];
      const rowY = y + headerHeight + i * rowHeight + rowHeight * 0.5;
      const iconX = x + padX + 5;
      const objDone = obj.completed;
      const objLocked = obj.status === 'locked';

      // Status indicator circle / checkmark.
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
        ctx.strokeStyle = '#475364';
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
        ctx.font = objDone
          ? '500 11px "Segoe UI", system-ui, sans-serif'
          : '600 11px "Segoe UI", system-ui, sans-serif';
        ctx.fillStyle = objDone
          ? '#8fe9f7'
          : objLocked
            ? palette.ui.muted
            : palette.ui.parchment;

        const label = obj.required ? obj.title : `${obj.title} (Opt)`;
        ctx.fillText(label, iconX + 12, rowY);
      }
    }
  };
}
