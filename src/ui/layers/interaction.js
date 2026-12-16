import { INTERACTION_CONFIG, PUZZLE_CONFIG } from '../../core/config.js';
import { GAME_MODES } from '../../core/state.js';
import { getAudioHudLayout } from './audio.js';
import { getChamberHudLayout } from './chamberHud.js';
import { getTorqueHudLayout } from './torque.js';
import {
  drawIndustrialPanel,
  drawRoundedRectPath,
  measureTextWidth,
  truncateTextToWidth
} from './primitives.js';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

function rectsOverlap(x, y, width, height, rect) {
  return x < rect.right && x + width > rect.left && y < rect.bottom && y + height > rect.top;
}

function collectHudKeepouts(state, config, canvasW, canvasH) {
  const keepouts = [];
  const gap = 8;

  if (state?.systems?.flywheel) {
    keepouts.push({
      left: Math.max(0, 22 - gap),
      top: Math.max(0, 14 - gap),
      right: 22 + 252 + gap,
      bottom: 14 + 56 + gap
    });
  }

  if (state?.systems?.torque?.enabled) {
    const torqueRect = getTorqueHudLayout(config, { canvasWidth: canvasW, canvasHeight: canvasH });
    keepouts.push({
      left: Math.max(0, torqueRect.x - gap),
      top: Math.max(0, torqueRect.y - gap),
      right: torqueRect.x + torqueRect.width + gap,
      bottom: Math.min(canvasH, torqueRect.y + torqueRect.height + gap)
    });
  }

  if (state?.systems?.audio?.enabled) {
    const audioRect = getAudioHudLayout(config);
    keepouts.push({
      left: Math.max(0, audioRect.x - gap),
      top: Math.max(0, audioRect.y - gap),
      right: audioRect.x + audioRect.width + gap,
      bottom: audioRect.y + audioRect.height + gap
    });
  }

  if (state?.systems?.chamber && (state?.mode === undefined || state?.mode === GAME_MODES.RUNNING)) {
    const chamberRect = getChamberHudLayout(config, { canvasWidth: canvasW });
    keepouts.push({
      left: Math.max(0, chamberRect.x - gap),
      top: Math.max(0, chamberRect.y - gap),
      right: chamberRect.x + chamberRect.width + gap,
      bottom: chamberRect.y + chamberRect.height + gap
    });
  }

  const puzzle = state?.systems?.puzzle;
  if (puzzle?.hasPuzzle) {
    let visibleCount = 0;
    for (let i = 0; i < puzzle.objectives.length; i += 1) {
      const obj = puzzle.objectives[i];
      if (!(obj.hiddenUntilUnlocked && obj.status === 'locked')) {
        visibleCount += 1;
      }
    }
    if (visibleCount > 0 || puzzle.completed || puzzle.failed) {
      const puzzleCfg = config?.puzzle ?? PUZZLE_CONFIG;
      const hudW = puzzleCfg.hudWidth ?? PUZZLE_CONFIG.hudWidth;
      const marginRight = puzzleCfg.hudMarginRight ?? PUZZLE_CONFIG.hudMarginRight;
      const hudTop = puzzleCfg.hudTop ?? PUZZLE_CONFIG.hudTop;
      const hudX = canvasW - hudW - marginRight;
      const hudH = 26 + visibleCount * 20 + (visibleCount > 0 ? 8 : 4);
      keepouts.push({
        left: hudX - gap,
        top: Math.max(0, hudTop - gap),
        right: hudX + hudW + gap,
        bottom: hudTop + hudH + gap
      });
    }
  }

  return keepouts;
}

function resolvePromptPosition(screenPos, cardWidth, cardHeight, canvasW, canvasH, keepouts) {
  const margin = 14;
  const maxX = Math.max(margin, canvasW - cardWidth - margin);
  const maxY = Math.max(margin, canvasH - cardHeight - margin);

  const centeredX = clamp(Math.round(screenPos.x - cardWidth * 0.5), margin, maxX);
  const centeredY = clamp(Math.round(screenPos.y - cardHeight * 0.5), margin, maxY);
  const aboveY = Math.round(screenPos.y - 36 - cardHeight);
  const belowY = Math.round(screenPos.y + 34);
  const leftX = Math.round(screenPos.x - 36 - cardWidth);
  const rightX = Math.round(screenPos.x + 36);

  const candidates = [
    { x: centeredX, y: aboveY, inside: aboveY >= margin && aboveY <= maxY },
    { x: centeredX, y: belowY, inside: belowY >= margin && belowY <= maxY },
    { x: leftX, y: centeredY, inside: leftX >= margin && leftX <= maxX },
    { x: rightX, y: centeredY, inside: rightX >= margin && rightX <= maxX }
  ];

  const clearOfKeepouts = (cx, cy) =>
    keepouts.every((rect) => !rectsOverlap(cx, cy, cardWidth, cardHeight, rect));

  for (let i = 0; i < candidates.length; i += 1) {
    const c = candidates[i];
    if (c.inside && clearOfKeepouts(c.x, c.y)) {
      return { x: c.x, y: c.y };
    }
  }

  // If still overlapping a top HUD region, try placing directly below that HUD keepout.
  for (let i = 0; i < keepouts.length; i += 1) {
    const pushDownY = clamp(keepouts[i].bottom, margin, maxY);
    if (clearOfKeepouts(centeredX, pushDownY)) {
      return { x: centeredX, y: pushDownY };
    }
  }

  const fallback = candidates[0].inside ? candidates[0] : candidates[1];
  return {
    x: clamp(fallback.x, margin, maxX),
    y: clamp(fallback.y, margin, maxY)
  };
}

/**
 * World-space highlight reticle and interaction feedback pulse layer
 * rendered on the `entities` pass from read-only state.systems.interaction.
 */
export function createInteractionHighlightLayer() {
  return function drawInteractionHighlight({ ctx, state, palette, elapsedSeconds }) {
    if (state?.mode === GAME_MODES.MENU) {
      return;
    }

    const interaction = state?.systems?.interaction;
    if (!interaction) {
      return;
    }

    const target = interaction.activeTarget;
    const t = elapsedSeconds ?? 0;

    if (target) {
      const pulse = 0.5 + 0.5 * Math.sin(t * 4.2);
      const radius = 21 + pulse * 2.5;

      // Soft cyan glow halo around the selected target.
      ctx.fillStyle = 'rgba(44, 230, 255, 0.12)';
      ctx.beginPath();
      ctx.arc(target.x, target.y, radius + 5, 0, Math.PI * 2);
      ctx.fill();

      // Subtle dashed/segmented brass-cyan targeting ring.
      ctx.strokeStyle = palette.water.cyanGlow;
      ctx.globalAlpha = 0.55 + pulse * 0.3;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(target.x, target.y, radius, 0, Math.PI * 2);
      ctx.stroke();

      // Four brass directional corner brackets around the selected object.
      ctx.strokeStyle = palette.metal.brassBright;
      ctx.globalAlpha = 0.8;
      ctx.lineWidth = 1.8;
      const b = radius + 4;
      const arm = 5;
      ctx.beginPath();
      ctx.moveTo(target.x - b, target.y - b + arm);
      ctx.lineTo(target.x - b, target.y - b);
      ctx.lineTo(target.x - b + arm, target.y - b);

      ctx.moveTo(target.x + b - arm, target.y - b);
      ctx.lineTo(target.x + b, target.y - b);
      ctx.lineTo(target.x + b, target.y - b + arm);

      ctx.moveTo(target.x - b, target.y + b - arm);
      ctx.lineTo(target.x - b, target.y + b);
      ctx.lineTo(target.x - b + arm, target.y + b);

      ctx.moveTo(target.x + b - arm, target.y + b);
      ctx.lineTo(target.x + b, target.y + b);
      ctx.lineTo(target.x + b, target.y + b - arm);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    const feedback = interaction.feedback;
    if (feedback && feedback.timer > 0 && feedback.duration > 0) {
      const progress = 1 - feedback.timer / feedback.duration;
      const ringRadius = 18 + progress * 26;
      const isRejected = feedback.status === 'rejected';

      ctx.strokeStyle = isRejected ? '#e07b4f' : palette.water.cyanGlow;
      ctx.globalAlpha = Math.max(0, (1 - progress) * 0.9);
      ctx.lineWidth = 2.5 - progress * 1.2;
      ctx.beginPath();
      ctx.arc(feedback.x, feedback.y, ringRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }
  };
}

/**
 * Screen-space contextual interaction prompt overlay rendered on the `ui` pass.
 * Uses Camera2D world-to-screen mapping and smooth fade transitions.
 */
export function createInteractionPromptLayer(options = {}) {
  const transitionSpeed = options.transitionSpeed ?? INTERACTION_CONFIG.promptTransitionSpeed;
  let promptAlpha = 0;
  let lastElapsed = null;
  let cachedTarget = null;

  function drawInteractionPrompt({ ctx, state, camera, palette, config, elapsedSeconds }) {
    if (state?.mode === GAME_MODES.MENU) {
      return;
    }

    const interaction = state?.systems?.interaction;
    if (!interaction) {
      return;
    }

    const activeTarget = interaction.activeTarget;
    const feedback = interaction.feedback;
    const now = elapsedSeconds ?? 0;

    if (activeTarget) {
      cachedTarget = activeTarget;
    }

    if (lastElapsed === null) {
      promptAlpha = activeTarget ? 1 : 0;
    } else {
      const dt = Math.max(0, now - lastElapsed);
      const goal = activeTarget ? 1 : 0;
      const step = Math.min(1, dt * transitionSpeed);
      promptAlpha += (goal - promptAlpha) * step;
      if (goal === 0 && promptAlpha < 0.02) {
        promptAlpha = 0;
        cachedTarget = null;
      }
    }
    lastElapsed = now;

    const displayTarget = activeTarget ?? cachedTarget;
    if (!displayTarget || promptAlpha <= 0.01) {
      return;
    }

    const screenPos = camera.worldToScreen(displayTarget.x, displayTarget.y);
    const canvasW = config.canvasWidth;
    const canvasH = config.canvasHeight;

    const titleText = displayTarget.name;
    const hasActiveFeedback =
      feedback && feedback.timer > 0 && feedback.targetId === displayTarget.id && feedback.message;
    const subText = hasActiveFeedback ? feedback.message : displayTarget.prompt;
    const keyText = displayTarget.keyLabel ?? INTERACTION_CONFIG.keyLabel;
    const isRejected = hasActiveFeedback && feedback.status === 'rejected';

    const badgeSize = 26;
    const padX = 12;
    const gap = 10;
    const fontFamily = palette.ui.fontFamily;
    const maxCardWidth = Math.max(152, canvasW - 28);
    const maxContentWidth = Math.max(60, maxCardWidth - padX * 2 - badgeSize - gap);

    ctx.font = `600 13px ${fontFamily}`;
    const safeTitle = truncateTextToWidth(ctx, titleText, maxContentWidth, { approxCharWidth: 7.5 });
    const titleWidth = measureTextWidth(ctx, safeTitle, 7.5);

    ctx.font = `500 11px ${fontFamily}`;
    const safeSub = truncateTextToWidth(ctx, subText, maxContentWidth, { approxCharWidth: 6.5 });
    const subWidth = measureTextWidth(ctx, safeSub, 6.5);

    const cardWidth = Math.min(
      maxCardWidth,
      Math.max(152, Math.ceil(padX * 2 + badgeSize + gap + Math.max(titleWidth, subWidth)))
    );
    const cardHeight = 44;

    const keepouts = collectHudKeepouts(state, config, canvasW, canvasH);
    const { x: cardX, y: cardY } = resolvePromptPosition(
      screenPos,
      cardWidth,
      cardHeight,
      canvasW,
      canvasH,
      keepouts
    );

    ctx.globalAlpha = promptAlpha;

    // Dark translucent plate with aged brass/copper border and hairline trim.
    drawIndustrialPanel(ctx, {
      x: cardX,
      y: cardY,
      width: cardWidth,
      height: cardHeight,
      radius: 6,
      fillColor: palette.ui.panelBg,
      borderColor: isRejected ? 'rgba(224, 123, 79, 0.85)' : 'rgba(180, 134, 71, 0.78)',
      borderWidth: 1.5,
      innerColor: isRejected ? 'rgba(224, 123, 79, 0.25)' : 'rgba(44, 230, 255, 0.22)',
      innerInset: 2
    });

    // Glowing cyan keyboard key indicator badge.
    const badgeX = cardX + padX;
    const badgeY = cardY + Math.round((cardHeight - badgeSize) * 0.5);
    drawRoundedRectPath(ctx, badgeX, badgeY, badgeSize, badgeSize, 4);
    ctx.fillStyle = isRejected ? 'rgba(64, 30, 22, 0.92)' : 'rgba(14, 42, 58, 0.92)';
    ctx.fill();
    ctx.strokeStyle = isRejected ? palette.ui.warning : palette.water.cyanGlow;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (typeof ctx.fillText === 'function') {
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.font = `700 13px ${fontFamily}`;
      ctx.fillStyle = isRejected ? palette.ui.warningText : palette.water.cyanGlow;
      ctx.fillText(keyText, badgeX + badgeSize * 0.5, badgeY + badgeSize * 0.5 + 0.5);

      const textX = badgeX + badgeSize + gap;
      ctx.textAlign = 'left';
      ctx.font = `600 13px ${fontFamily}`;
      ctx.fillStyle = palette.ui.parchment;
      ctx.fillText(safeTitle, textX, cardY + 15);

      ctx.font = `500 11px ${fontFamily}`;
      ctx.fillStyle = isRejected ? '#f0a684' : '#8edce8';
      ctx.fillText(safeSub, textX, cardY + 30);
    }

    ctx.globalAlpha = 1;
  }

  drawInteractionPrompt.reset = () => {
    promptAlpha = 0;
    lastElapsed = null;
    cachedTarget = null;
  };

  return drawInteractionPrompt;
}
