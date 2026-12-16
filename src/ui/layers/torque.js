import { TORQUE_CONFIG } from '../../core/config.js';
import { GAME_MODES } from '../../core/state.js';
import { TORQUE_STATES } from '../../systems/torque.js';
import { drawIndustrialPanel, drawRoundedRectPath, truncateTextToWidth } from './primitives.js';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Computes screen-space layout bounds for the Backspin Torque instability HUD
 * so it avoids top-left Flywheel HUD, top-right Objectives HUD, and center playspace.
 */
export function getTorqueHudLayout(config, options = {}) {
  const canvasW = options.canvasWidth ?? config?.canvasWidth ?? 960;
  const canvasH = options.canvasHeight ?? config?.canvasHeight ?? 540;
  const width = options.width ?? Math.min(252, Math.max(180, canvasW - 44));
  const height = options.height ?? 52;
  const x = options.x ?? 22;
  const y = options.y ?? Math.max(14, canvasH - height - 14);
  return Object.freeze({ x, y, width, height });
}

/**
 * World-space Backspin Torque visual effects layer rendered on the `atmosphere` pass.
 * Draws atmospheric copper/violet instability warnings around the turbine epicenter,
 * non-duplicating expanding shockwaves per spike, and subtle player recoil slipstream feedback.
 */
export function createTorqueEffectsLayer(options = {}) {
  const maxShockwaves = options.maxShockwaves ?? 8;
  const shockwaveDurationOffset = options.shockwaveDurationOffset ?? 0.25;
  const shockwaveMaxRadius = options.shockwaveMaxRadius ?? 138;

  const activeShockwaves = [];
  let lastObservedSpikeCount = 0;
  let lastObservedSimTime = null;
  let destroyed = false;

  function resetEffects() {
    activeShockwaves.length = 0;
    lastObservedSpikeCount = 0;
    lastObservedSimTime = null;
  }

  function destroy() {
    destroyed = true;
    resetEffects();
  }

  function drawWarningGlow(ctx, torque, ex, ey, now, palette) {
    const minInstability = torque.minInstability ?? TORQUE_CONFIG.minInstability;
    const warningThreshold = torque.warningThreshold ?? TORQUE_CONFIG.warningThreshold;
    const criticalThreshold = torque.criticalThreshold ?? TORQUE_CONFIG.criticalThreshold;
    const instability = torque.instability ?? minInstability;

    const isWarningState =
      instability >= warningThreshold ||
      Boolean(torque.warningActive) ||
      torque.state === TORQUE_STATES.WARNING ||
      torque.state === TORQUE_STATES.DISRUPTED;

    if (!isWarningState) {
      return;
    }

    const span = Math.max(1, criticalThreshold - warningThreshold);
    const severity =
      torque.state === TORQUE_STATES.DISRUPTED
        ? 1
        : clamp((instability - warningThreshold) / span, 0, 1);

    const pulse = 0.5 + 0.5 * Math.sin(now * (4.2 + severity * 3.4));
    const glowRadius = 62 + severity * 26 + pulse * 5;

    if (typeof ctx.createRadialGradient === 'function') {
      const grad = ctx.createRadialGradient(ex, ey, 12, ex, ey, glowRadius);
      grad.addColorStop(0, `rgba(224, 123, 79, ${(0.12 + severity * 0.14).toFixed(3)})`);
      grad.addColorStop(0.5, `rgba(109, 92, 255, ${(0.11 + severity * 0.14).toFixed(3)})`);
      grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.arc(ex, ey, glowRadius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Inner copper containment ring.
    const innerRingRadius = 46 + pulse * 3.5;
    ctx.strokeStyle = severity > 0.65 ? palette.ui.warning : palette.metal.copper;
    ctx.globalAlpha = 0.24 + severity * 0.34 * (0.7 + pulse * 0.3);
    ctx.lineWidth = 1.4 + severity * 0.9;
    ctx.beginPath();
    ctx.arc(ex, ey, innerRingRadius, 0, Math.PI * 2);
    ctx.stroke();

    // Outer violet arc ring intensifying toward critical spike.
    const outerRingRadius = 56 + severity * 9 + pulse * 3;
    ctx.strokeStyle = palette.energy.blueViolet;
    ctx.globalAlpha = 0.18 + severity * 0.32;
    ctx.lineWidth = 1.2 + severity * 0.8;
    ctx.beginPath();
    ctx.arc(ex, ey, outerRingRadius, 0, Math.PI * 2);
    ctx.stroke();

    ctx.globalAlpha = 1;
  }

  function updateShockwaves(torque, ex, ey, now, config) {
    const spikeCount = torque.spikeCount ?? 0;
    const simTime = torque.simulationTime ?? now;

    if (spikeCount === 0 || (lastObservedSimTime !== null && simTime < lastObservedSimTime)) {
      resetEffects();
    }

    if (spikeCount > lastObservedSpikeCount) {
      const disruptionDuration =
        torque.disruptionDurationSeconds ??
        config?.torque?.disruptionDurationSeconds ??
        TORQUE_CONFIG.disruptionDurationSeconds;
      const remainingDisruption = torque.remainingDisruption ?? disruptionDuration;
      const elapsedIntoDisruption =
        torque.state === TORQUE_STATES.DISRUPTED
          ? Math.max(0, disruptionDuration - remainingDisruption)
          : 0;
      const duration = Math.max(disruptionDuration + shockwaveDurationOffset, 0.55);

      if (activeShockwaves.length >= maxShockwaves) {
        activeShockwaves.shift();
      }

      activeShockwaves.push({
        spikeId: spikeCount,
        x: ex,
        y: ey,
        startTime: now - elapsedIntoDisruption,
        duration,
        maxRadius: shockwaveMaxRadius
      });
      lastObservedSpikeCount = spikeCount;
    }

    lastObservedSimTime = simTime;
  }

  function drawShockwaves(ctx, now, palette) {
    for (let i = activeShockwaves.length - 1; i >= 0; i -= 1) {
      const wave = activeShockwaves[i];
      const age = Math.max(0, now - wave.startTime);
      const progress = wave.duration > 0 ? age / wave.duration : 1;

      if (progress >= 1) {
        activeShockwaves.splice(i, 1);
        continue;
      }

      const fade = 1 - progress;
      const ease = 1 - Math.pow(1 - progress, 2);
      const copperRadius = 22 + ease * (wave.maxRadius - 22);
      const violetRadius = 15 + ease * (wave.maxRadius * 0.82 - 15);

      if (progress < 0.55) {
        ctx.fillStyle = palette.energy.violetDeep;
        ctx.globalAlpha = (1 - progress / 0.55) * 0.16;
        ctx.beginPath();
        ctx.arc(wave.x, wave.y, copperRadius * 0.92, 0, Math.PI * 2);
        ctx.fill();
      }

      // Primary expanding copper backspin shockwave ring.
      ctx.strokeStyle = palette.ui.warning;
      ctx.globalAlpha = fade * 0.72;
      ctx.lineWidth = Math.max(1, 3.2 * fade);
      ctx.beginPath();
      ctx.arc(wave.x, wave.y, copperRadius, 0, Math.PI * 2);
      ctx.stroke();

      // Secondary trailing blue-violet energy ring.
      ctx.strokeStyle = palette.energy.arcBright;
      ctx.globalAlpha = fade * 0.62;
      ctx.lineWidth = Math.max(0.8, 2.2 * fade);
      ctx.beginPath();
      ctx.arc(wave.x, wave.y, violetRadius, 0, Math.PI * 2);
      ctx.stroke();

      ctx.globalAlpha = 1;
    }
  }

  function drawRecoilFeedback(ctx, torque, playerSnap, palette) {
    if (!torque.recoilActive || !playerSnap) {
      return;
    }

    const px = playerSnap.x;
    const py = playerSnap.y;
    if (typeof px !== 'number' || typeof py !== 'number') {
      return;
    }

    const duration = Math.max(1e-6, torque.recoilDurationSeconds ?? TORQUE_CONFIG.recoilDurationSeconds);
    const remaining = clamp(torque.remainingRecoil ?? 0, 0, duration);
    const progress = clamp(1 - remaining / duration, 0, 1);
    const fade = 1 - progress;

    // Subtle expanding backspin aura ring around the player.
    const ringRadius = 15 + progress * 13;
    ctx.strokeStyle = palette.energy.arcBright;
    ctx.globalAlpha = fade * 0.65;
    ctx.lineWidth = 1.6;
    ctx.beginPath();
    ctx.arc(px, py, ringRadius, 0, Math.PI * 2);
    ctx.stroke();

    // Directional wake lines trailing opposite the normalized recoil vector.
    const dir = torque.lastRecoilDirection;
    const actualDist = torque.lastRecoilDisplacement?.distance ?? 0;
    if (dir && typeof dir.x === 'number' && typeof dir.y === 'number') {
      const wakeLen = Math.min(28, 12 + actualDist * 0.28) * fade;
      const perpX = -dir.y;
      const perpY = dir.x;

      ctx.strokeStyle = palette.ui.warning;
      ctx.globalAlpha = fade * 0.75;
      ctx.lineWidth = 1.5;
      ctx.beginPath();
      ctx.moveTo(px + perpX * 6, py + perpY * 6);
      ctx.lineTo(px + perpX * 6 - dir.x * wakeLen, py + perpY * 6 - dir.y * wakeLen);
      ctx.moveTo(px - perpX * 6, py - perpY * 6);
      ctx.lineTo(px - perpX * 6 - dir.x * wakeLen, py - perpY * 6 - dir.y * wakeLen);
      ctx.stroke();
    }

    ctx.globalAlpha = 1;
  }

  function drawTorqueEffects({ ctx, state, config, palette, elapsedSeconds }) {
    if (destroyed || state?.mode === GAME_MODES.MENU) {
      return;
    }

    const torque = state?.systems?.torque;
    if (!torque || !torque.enabled) {
      if (activeShockwaves.length > 0 || lastObservedSpikeCount > 0) {
        resetEffects();
      }
      return;
    }

    const now = elapsedSeconds ?? torque.simulationTime ?? 0;
    const ex = torque.epicenterX ?? config?.torque?.epicenterX ?? TORQUE_CONFIG.epicenterX;
    const ey = torque.epicenterY ?? config?.torque?.epicenterY ?? TORQUE_CONFIG.epicenterY;

    drawWarningGlow(ctx, torque, ex, ey, now, palette);
    updateShockwaves(torque, ex, ey, now, config);
    drawShockwaves(ctx, now, palette);
    drawRecoilFeedback(ctx, torque, state?.systems?.player, palette);
  }

  drawTorqueEffects.reset = resetEffects;
  drawTorqueEffects.destroy = destroy;
  drawTorqueEffects.getActiveShockwaves = () =>
    Object.freeze(activeShockwaves.map((wave) => Object.freeze({ ...wave })));

  return drawTorqueEffects;
}

/**
 * Screen-space Backspin Torque HUD layer rendered on the `ui` pass.
 * Displays a compact 0-100% MACHINE INSTABILITY meter with clear stable, warning,
 * critical (disrupted), and recovery (cooldown) states when torque is enabled.
 */
export function createTorqueHudLayer(options = {}) {
  let destroyed = false;

  function destroy() {
    destroyed = true;
  }

  function drawTorqueHud({ ctx, state, config, palette, elapsedSeconds }) {
    if (destroyed || state?.mode === GAME_MODES.MENU) {
      return;
    }

    const torque = state?.systems?.torque;
    if (!torque || !torque.enabled) {
      return;
    }

    const { x, y, width, height } = getTorqueHudLayout(config, options);
    const minInstability = torque.minInstability ?? TORQUE_CONFIG.minInstability;
    const maxInstability = torque.maxInstability ?? TORQUE_CONFIG.maxInstability;
    const warningThreshold = torque.warningThreshold ?? TORQUE_CONFIG.warningThreshold;
    const criticalThreshold = torque.criticalThreshold ?? TORQUE_CONFIG.criticalThreshold;
    const range = Math.max(1e-6, maxInstability - minInstability);
    const instability = clamp(torque.instability ?? minInstability, minInstability, maxInstability);
    const fillRatio = clamp((instability - minInstability) / range, 0, 1);
    const pct = Math.round(fillRatio * 100);
    const warnRatio = clamp((warningThreshold - minInstability) / range, 0, 1);

    const tState = torque.state ?? TORQUE_STATES.NORMAL;
    const isDisrupted = tState === TORQUE_STATES.DISRUPTED;
    const isCooldown = tState === TORQUE_STATES.COOLDOWN;
    const isWarning = tState === TORQUE_STATES.WARNING || (!isDisrupted && !isCooldown && instability >= warningThreshold);
    const now = elapsedSeconds ?? torque.simulationTime ?? 0;
    const pulse = 0.5 + 0.5 * Math.sin(now * (isDisrupted ? 6 : 4));
    const fontFamily = palette.ui.fontFamily;

    const borderColor = isDisrupted
      ? palette.ui.failureAccent
      : isWarning
        ? palette.ui.warning
        : isCooldown
          ? palette.energy.blueViolet
          : palette.metal.brass;

    const innerColor = isDisrupted
      ? palette.ui.failureInner
      : isCooldown
        ? 'rgba(109, 92, 255, 0.24)'
        : palette.ui.panelInnerBrass;

    // 1. Industrial HUD plate.
    drawIndustrialPanel(ctx, {
      x,
      y,
      width,
      height,
      radius: 6,
      fillColor: palette.ui.panelBg,
      borderColor,
      borderWidth: isDisrupted || isWarning ? 1.8 : 1.4,
      innerColor
    });

    // 2. Header: "MACHINE INSTABILITY" + percentage.
    const padX = 12;
    const headerY = y + 13;
    const maxLabelWidth = Math.max(40, width - padX * 2 - 40);

    if (typeof ctx.fillText === 'function') {
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.font = `600 10px ${fontFamily}`;
      ctx.fillStyle = palette.ui.parchment;
      const titleText = truncateTextToWidth(ctx, 'MACHINE INSTABILITY', maxLabelWidth, {
        approxCharWidth: 6.0
      });
      ctx.fillText(titleText, x + padX, headerY);

      ctx.textAlign = 'right';
      ctx.font = `700 11px ${fontFamily}`;
      ctx.fillStyle = isDisrupted
        ? palette.ui.failureText
        : isWarning
          ? palette.ui.warningText
          : isCooldown
            ? palette.energy.arcBright
            : palette.metal.brassBright;
      ctx.fillText(`${pct}%`, x + width - padX, headerY);
    }

    // 3. Recessed instability track & fill bar.
    const barX = x + padX;
    const barY = y + 23;
    const barW = width - padX * 2;
    const barH = 10;

    drawRoundedRectPath(ctx, barX, barY, barW, barH, 3);
    ctx.fillStyle = '#070a0f';
    ctx.fill();
    ctx.strokeStyle = isDisrupted
      ? palette.ui.failureBorder
      : isWarning
        ? palette.ui.warning
        : palette.metal.iron;
    ctx.lineWidth = 1;
    ctx.stroke();

    const fillW = Math.max(0, Math.round((barW - 2) * fillRatio));
    if (fillW > 0) {
      if (typeof ctx.createLinearGradient === 'function') {
        const grad = ctx.createLinearGradient(barX + 1, barY, barX + barW - 1, barY);
        if (isDisrupted) {
          grad.addColorStop(0, palette.metal.copper);
          grad.addColorStop(0.55, palette.ui.failureAccent);
          grad.addColorStop(1, palette.energy.arcBright);
        } else if (isCooldown) {
          grad.addColorStop(0, palette.energy.violetDeep);
          grad.addColorStop(1, palette.energy.blueViolet);
        } else {
          grad.addColorStop(0, palette.metal.brassDim);
          grad.addColorStop(0.65, palette.ui.warning);
          grad.addColorStop(1, palette.energy.blueViolet);
        }
        ctx.fillStyle = grad;
      } else {
        ctx.fillStyle = borderColor;
      }

      drawRoundedRectPath(ctx, barX + 1, barY + 1, fillW, barH - 2, 2);
      ctx.fill();

      if (isWarning || isDisrupted) {
        ctx.fillStyle = palette.energy.arcBright;
        ctx.globalAlpha = 0.16 + pulse * 0.22;
        ctx.fillRect(barX + 1, barY + 1, fillW, 3);
        ctx.globalAlpha = 1;
      }
    }

    // Warning threshold brass notch on track.
    const notchX = Math.round(barX + 1 + (barW - 2) * warnRatio) + 0.5;
    ctx.strokeStyle = 'rgba(212, 166, 100, 0.72)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    ctx.moveTo(notchX, barY + 1);
    ctx.lineTo(notchX, barY + barH - 1);
    ctx.stroke();

    // 4. Footer status row.
    const footerY = y + height - 9.5;
    const statusLabel = isDisrupted
      ? 'CRITICAL'
      : isCooldown
        ? 'RECOVERY'
        : isWarning
          ? 'WARNING'
          : 'STABLE';
    const statusColor = isDisrupted
      ? palette.ui.failureText
      : isCooldown
        ? palette.energy.arcBright
        : isWarning
          ? palette.ui.warningText
          : palette.ui.muted;

    ctx.fillStyle = isDisrupted
      ? palette.ui.failureAccent
      : isCooldown
        ? palette.energy.blueViolet
        : isWarning
          ? palette.ui.warning
          : palette.metal.brass;
    ctx.globalAlpha = isDisrupted || isWarning ? 0.55 + pulse * 0.45 : 0.85;
    ctx.beginPath();
    ctx.arc(barX + 3, footerY, 2.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    if (typeof ctx.fillText === 'function') {
      ctx.textBaseline = 'middle';
      ctx.textAlign = 'left';
      ctx.font = `700 9px ${fontFamily}`;
      ctx.fillStyle = statusColor;
      ctx.fillText(statusLabel, barX + 9, footerY);

      const rightHint = torque.releasePending
        ? 'RELEASE SPACE'
        : torque.chargingLocked
          ? 'COIL LOCKED'
          : `CRIT ${Math.round(criticalThreshold)}%`;
      ctx.textAlign = 'right';
      ctx.font = `600 9px ${fontFamily}`;
      ctx.fillStyle = torque.chargingLocked ? palette.ui.warningText : palette.ui.muted;
      ctx.fillText(rightHint, x + width - padX, footerY);
    }
  }

  drawTorqueHud.destroy = destroy;

  return drawTorqueHud;
}
