import { INTERACTION_CONFIG } from '../../core/config.js';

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
 * World-space highlight reticle and interaction feedback pulse layer
 * rendered on the `entities` pass from read-only state.systems.interaction.
 */
export function createInteractionHighlightLayer() {
  return function drawInteractionHighlight({ ctx, state, palette, elapsedSeconds }) {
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

  return function drawInteractionPrompt({ ctx, state, camera, palette, config, elapsedSeconds }) {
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

    ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
    const titleWidth =
      typeof ctx.measureText === 'function' ? ctx.measureText(titleText).width : titleText.length * 7.5;
    ctx.font = '500 11px "Segoe UI", system-ui, sans-serif';
    const subWidth =
      typeof ctx.measureText === 'function' ? ctx.measureText(subText).width : subText.length * 6.5;

    const badgeSize = 26;
    const padX = 12;
    const gap = 10;
    const cardWidth = Math.max(152, Math.ceil(padX * 2 + badgeSize + gap + Math.max(titleWidth, subWidth)));
    const cardHeight = 44;

    const cardX = Math.max(14, Math.min(canvasW - cardWidth - 14, Math.round(screenPos.x - cardWidth * 0.5)));
    let cardY = Math.round(screenPos.y - 36 - cardHeight);
    if (cardY < 14) {
      cardY = Math.min(canvasH - cardHeight - 14, Math.round(screenPos.y + 34));
    }

    ctx.globalAlpha = promptAlpha;

    // Dark translucent plate.
    drawRoundedRectPath(ctx, cardX, cardY, cardWidth, cardHeight, 6);
    ctx.fillStyle = 'rgba(10, 14, 20, 0.9)';
    ctx.fill();

    // Subtle brass outer border.
    ctx.strokeStyle = isRejected ? 'rgba(224, 123, 79, 0.85)' : 'rgba(180, 134, 71, 0.78)';
    ctx.lineWidth = 1.5;
    ctx.stroke();

    // Inner hairline accent.
    drawRoundedRectPath(ctx, cardX + 2, cardY + 2, cardWidth - 4, cardHeight - 4, 4.5);
    ctx.strokeStyle = isRejected ? 'rgba(224, 123, 79, 0.25)' : 'rgba(44, 230, 255, 0.22)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Glowing cyan keyboard key indicator badge.
    const badgeX = cardX + padX;
    const badgeY = cardY + Math.round((cardHeight - badgeSize) * 0.5);
    drawRoundedRectPath(ctx, badgeX, badgeY, badgeSize, badgeSize, 4);
    ctx.fillStyle = isRejected ? 'rgba(64, 30, 22, 0.92)' : 'rgba(14, 42, 58, 0.92)';
    ctx.fill();
    ctx.strokeStyle = isRejected ? '#e07b4f' : palette.water.cyanGlow;
    ctx.lineWidth = 1.5;
    ctx.stroke();

    if (typeof ctx.fillText === 'function') {
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'center';
      ctx.font = '700 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = isRejected ? '#f3b192' : palette.water.cyanGlow;
      ctx.fillText(keyText, badgeX + badgeSize * 0.5, badgeY + badgeSize * 0.5 + 0.5);

      const textX = badgeX + badgeSize + gap;
      ctx.textAlign = 'left';
      ctx.font = '600 13px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = palette.ui.parchment;
      ctx.fillText(titleText, textX, cardY + 15);

      ctx.font = '500 11px "Segoe UI", system-ui, sans-serif';
      ctx.fillStyle = isRejected ? '#f0a684' : '#8edce8';
      ctx.fillText(subText, textX, cardY + 30);
    }

    ctx.globalAlpha = 1;
  };
}
