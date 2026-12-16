import { FLYWHEEL_CONFIG } from '../../core/config.js';
import { GAME_MODES } from '../../core/state.js';
import { drawIndustrialPanel, drawRoundedRectPath } from './primitives.js';

/**
 * Screen-space Flywheel-Coil energy HUD layer rendered on the `ui` pass.
 * Displays stored energy percentage, smoothed glowing cyan charge bar,
 * charging/full visual states, and the Space-key control hint.
 */
export function createFlywheelHudLayer(options = {}) {
  const x = options.x ?? 22;
  const y = options.y ?? 14;
  const width = options.width ?? 252;
  const height = options.height ?? 56;
  const smoothSpeed = options.smoothSpeed ?? FLYWHEEL_CONFIG.uiBarSmoothSpeed;
  const pulseFrequency = options.pulseFrequency ?? FLYWHEEL_CONFIG.pulseFrequency;

  let displayProgress = null;
  let lastElapsed = null;

  // Pre-allocated charge spark descriptors for zero per-frame allocations.
  const sparks = Array.from({ length: 6 }, (_, index) => ({
    offset: index / 6,
    yRatio: 0.25 + ((index * 37) % 50) / 100,
    radius: 1.1 + (index % 2) * 0.5
  }));

  return function drawFlywheelHud({ ctx, state, palette, elapsedSeconds }) {
    if (state?.mode === GAME_MODES.MENU) {
      return;
    }

    const flywheel = state?.systems?.flywheel;
    if (!flywheel) {
      return;
    }

    const energyState = state?.systems?.energy;
    const isLowEnergy = Boolean(energyState?.lowEnergy);

    const now = elapsedSeconds ?? 0;
    const targetProgress = Math.max(0, Math.min(1, flywheel.progress ?? 0));

    if (displayProgress === null || lastElapsed === null) {
      displayProgress = targetProgress;
    } else {
      const dt = Math.max(0, now - lastElapsed);
      const factor = Math.min(1, dt * smoothSpeed);
      displayProgress += (targetProgress - displayProgress) * factor;
    }
    lastElapsed = now;

    const isCharging = Boolean(flywheel.charging);
    const isFull = Boolean(flywheel.fullyCharged);
    const pulse = 0.5 + 0.5 * Math.sin(now * pulseFrequency);
    const fontFamily = palette.ui.fontFamily;

    // 1. Dark industrial panel frame with aged brass, cyan, or restrained low-energy warning border.
    drawIndustrialPanel(ctx, {
      x,
      y,
      width,
      height,
      radius: 6,
      fillColor: palette.ui.panelBg,
      borderColor: isFull
        ? palette.water.cyanGlow
        : isCharging
          ? palette.metal.brassBright
          : isLowEnergy
            ? palette.ui.warning
            : palette.metal.brass,
      borderWidth: isFull || isCharging || isLowEnergy ? 1.8 : 1.4,
      innerColor: isFull
        ? palette.ui.panelInnerCyan
        : isLowEnergy && !isCharging
          ? 'rgba(224, 123, 79, 0.26)'
          : palette.ui.panelInnerBrass
    });

    // 2. Header row: title, charging/full badge, and exact energy percentage.
    const padX = 12;
    const headerY = y + 14;
    const pctText = `${flywheel.percentage ?? Math.round(targetProgress * 100)}%`;

    if (typeof ctx.fillText === 'function') {
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.font = `600 10.5px ${fontFamily}`;
      ctx.fillStyle = palette.ui.parchment;
      ctx.fillText('FLYWHEEL COIL', x + padX, headerY);

      ctx.textAlign = 'right';
      ctx.font = `700 11.5px ${fontFamily}`;
      ctx.fillStyle = isFull
        ? palette.water.cyanGlow
        : isCharging
          ? '#a6f4ff'
          : isLowEnergy
            ? palette.ui.warningText
            : palette.metal.brassBright;
      ctx.fillText(pctText, x + width - padX, headerY);

      if (isCharging || isFull) {
        const statusLabel = isFull ? 'FULL' : 'CHARGING';
        ctx.font = `700 9.5px ${fontFamily}`;
        ctx.fillStyle = isFull ? palette.energy.arcBright : palette.water.cyanGlow;
        ctx.fillText(statusLabel, x + width - padX - 42, headerY);
      }
    }

    // Status indicator lamp beside header.
    const lampX = x + width - padX - (isCharging || isFull ? 102 : 42);
    if (isCharging || isFull) {
      ctx.fillStyle = isFull ? palette.water.cyanGlow : palette.energy.spark;
      ctx.globalAlpha = isFull ? 0.95 : 0.45 + pulse * 0.55;
      ctx.beginPath();
      ctx.arc(lampX, headerY, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.globalAlpha = 1;
    }

    // 3. Recessed energy bar track & glowing cyan fill.
    const barX = x + padX;
    const barY = y + 24;
    const barW = width - padX * 2;
    const barH = 11;

    drawRoundedRectPath(ctx, barX, barY, barW, barH, 3);
    ctx.fillStyle = '#070a0f';
    ctx.fill();
    ctx.strokeStyle = isLowEnergy && !isFull ? palette.ui.warning : palette.metal.iron;
    ctx.lineWidth = 1;
    ctx.stroke();

    const fillW = Math.max(0, Math.round((barW - 2) * displayProgress));
    if (fillW > 0) {
      const grad = ctx.createLinearGradient(barX + 1, barY, barX + barW - 1, barY);
      if (isFull) {
        grad.addColorStop(0, palette.water.mid);
        grad.addColorStop(0.55, palette.water.cyanGlow);
        grad.addColorStop(1, palette.energy.arcBright);
      } else {
        grad.addColorStop(0, palette.water.deep);
        grad.addColorStop(0.5, palette.water.mid);
        grad.addColorStop(1, palette.water.cyanGlow);
      }

      drawRoundedRectPath(ctx, barX + 1, barY + 1, fillW, barH - 2, 2);
      ctx.fillStyle = grad;
      ctx.fill();

      // Subtle charging glow & flowing sparks along the energized fill.
      if (isCharging || isFull) {
        ctx.fillStyle = 'rgba(176, 248, 255, 0.25)';
        ctx.globalAlpha = isFull ? 0.35 + pulse * 0.25 : 0.2 + pulse * 0.4;
        ctx.fillRect(barX + 1, barY + 1, fillW, 3);

        if (isCharging && fillW > 8) {
          for (let i = 0; i < sparks.length; i += 1) {
            const s = sparks[i];
            const frac = (s.offset + now * 0.55) % 1;
            const sx = barX + 2 + frac * (fillW - 4);
            const sy = barY + 1 + s.yRatio * (barH - 2);
            ctx.fillStyle = palette.water.foam;
            ctx.globalAlpha = 0.35 + 0.45 * Math.sin(frac * Math.PI);
            ctx.beginPath();
            ctx.arc(sx, sy, s.radius, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.globalAlpha = 1;
      }
    }

    // Quarter-capacity brass gauge notches.
    ctx.strokeStyle = 'rgba(180, 134, 71, 0.38)';
    ctx.lineWidth = 1;
    for (let q = 1; q <= 3; q += 1) {
      const nx = Math.round(barX + (barW * q) / 4) + 0.5;
      ctx.beginPath();
      ctx.moveTo(nx, barY + 1);
      ctx.lineTo(nx, barY + barH - 1);
      ctx.stroke();
    }

    // 4. Control hint & low-energy warning footer.
    const hintText = flywheel.controlHint ?? FLYWHEEL_CONFIG.controlHint;
    const footerY = y + height - 10;
    if (typeof ctx.fillText === 'function') {
      ctx.textAlign = 'left';
      ctx.textBaseline = 'middle';
      ctx.font = `600 9.5px ${fontFamily}`;
      ctx.fillStyle = isCharging
        ? '#9aeef9'
        : isFull
          ? palette.energy.arcBright
          : palette.ui.muted;
      ctx.fillText(hintText, barX, footerY);

      if (isLowEnergy && !isFull) {
        const warnRightX = x + width - padX;
        ctx.textAlign = 'right';
        ctx.font = `700 9px ${fontFamily}`;
        ctx.fillStyle = palette.ui.warningText;
        ctx.fillText('LOW ENERGY', warnRightX, footerY);

        const iconX = warnRightX - 64;
        ctx.fillStyle = palette.ui.warning;
        ctx.beginPath();
        ctx.moveTo(iconX, footerY - 3.2);
        ctx.lineTo(iconX + 3.2, footerY);
        ctx.lineTo(iconX, footerY + 3.2);
        ctx.lineTo(iconX - 3.2, footerY);
        ctx.closePath();
        ctx.fill();
      }
    }
  };
}
