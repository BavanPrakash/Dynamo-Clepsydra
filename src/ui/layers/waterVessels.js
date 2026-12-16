import { WATER_VESSEL_CONFIG } from '../../core/config.js';
import { drawRoundedRectPath, truncateTextToWidth } from './primitives.js';

function clamp(value, min, max) {
  return Math.max(min, Math.min(max, value));
}

/**
 * Formats a vessel's authoritative current/target water level as a compact readout string.
 */
export function formatVesselReadout(vessel) {
  const current = Math.round(vessel?.currentLevel ?? 0);
  const target = Math.round(vessel?.targetLevel ?? 0);
  return `${current} / ${target}`;
}

function traceMeniscusCurve(ctx, startX, width, surfaceY, wave, useWave, moveToStart = false) {
  if (moveToStart) {
    ctx.moveTo(startX, surfaceY);
  } else {
    ctx.lineTo(startX, surfaceY);
  }
  if (useWave) {
    const midX = startX + width * 0.5;
    ctx.quadraticCurveTo(midX, surfaceY + wave, startX + width, surfaceY - wave * 0.5);
  } else {
    ctx.lineTo(startX + width, surfaceY);
  }
}

/**
 * World-space Water Vessel visualization layer rendered on the `water` pass
 * from read-only state.systems.waterVessels snapshots.
 */
export function createWaterVesselLayer(options = {}) {
  const waveSpeed = options.surfaceWaveSpeed ?? WATER_VESSEL_CONFIG.surfaceWaveSpeed;
  const waveAmplitude = options.surfaceWaveAmplitude ?? WATER_VESSEL_CONFIG.surfaceWaveAmplitude;

  return function drawWaterVessels({ ctx, state, palette, elapsedSeconds }) {
    const vesselState = state?.systems?.waterVessels;
    const vessels = vesselState?.vessels;
    if (!vessels || vessels.length === 0) {
      return;
    }

    const t = elapsedSeconds ?? 0;

    for (let i = 0; i < vessels.length; i += 1) {
      const vessel = vessels[i];
      const w = vessel.width;
      const h = vessel.height;
      const left = vessel.x - w * 0.5;
      const top = vessel.y - h * 0.5;
      const enabled = Boolean(vessel.enabled);
      const synchronized = enabled && Boolean(vessel.synchronized);

      // 1. Soft ground shadow beneath vessel base.
      ctx.fillStyle = 'rgba(3, 5, 9, 0.56)';
      drawRoundedRectPath(ctx, left + 4, top + 5, w, h, 6);
      ctx.fill();

      // 2. Synchronized outer cyan aura.
      if (synchronized) {
        const pulse = 0.65 + 0.35 * Math.sin(t * 3.8 + i);
        ctx.strokeStyle = palette.water.cyanGlow;
        ctx.globalAlpha = 0.28 + pulse * 0.25;
        ctx.lineWidth = 4;
        drawRoundedRectPath(ctx, left - 2, top - 2, w + 4, h + 4, 8);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // 3. Dark industrial metal casing & aged brass/copper rim.
      drawRoundedRectPath(ctx, left, top, w, h, 6);
      ctx.fillStyle = enabled ? '#141a23' : '#10141a';
      ctx.fill();

      ctx.strokeStyle = !enabled
        ? '#394352'
        : synchronized
          ? palette.water.cyanGlow
          : palette.metal.brass;
      ctx.lineWidth = synchronized ? 2.2 : 1.8;
      ctx.stroke();

      // Copper inner flange trim.
      drawRoundedRectPath(ctx, left + 3, top + 3, w - 6, h - 6, 4);
      ctx.strokeStyle = enabled ? 'rgba(156, 90, 60, 0.55)' : 'rgba(57, 67, 82, 0.4)';
      ctx.lineWidth = 1;
      ctx.stroke();

      // 4. Recessed glass/basin cavity, animated meniscus fill, and matched crest stroke.
      const pad = 7;
      const innerX = left + pad;
      const innerY = top + pad;
      const innerW = w - pad * 2;
      const innerH = h - pad * 2;

      drawRoundedRectPath(ctx, innerX, innerY, innerW, innerH, 3);
      ctx.fillStyle = '#070b10';
      ctx.fill();

      const fillRatio = clamp((vessel.fillPercentage ?? 0) / 100, 0, 1);
      const waterH = innerH * fillRatio;
      const bottomY = innerY + innerH;
      const waterTop = bottomY - waterH;
      const crestY = clamp(waterTop, innerY + 0.8, bottomY - 0.8);
      const useWave = enabled && fillRatio > 0.01 && fillRatio < 0.99;
      const wave = useWave ? Math.sin(t * waveSpeed + i * 1.3) * waveAmplitude : 0;

      ctx.save();
      drawRoundedRectPath(ctx, innerX, innerY, innerW, innerH, 3);
      ctx.clip();

      if (waterH > 0.5) {
        if (enabled) {
          const grad = ctx.createLinearGradient(0, waterTop, 0, bottomY);
          grad.addColorStop(0, palette.water.cyanGlow);
          grad.addColorStop(0.22, palette.water.mid);
          grad.addColorStop(1, palette.water.deep);
          ctx.fillStyle = grad;
        } else {
          ctx.fillStyle = '#1b2836';
        }

        ctx.beginPath();
        ctx.moveTo(innerX, bottomY);
        traceMeniscusCurve(ctx, innerX, innerW, waterTop, wave, useWave, false);
        ctx.lineTo(innerX + innerW, bottomY);
        ctx.closePath();
        ctx.fill();
      }

      // Visible crest stroke following the exact meniscus curve at every fill level including min & max.
      ctx.strokeStyle = !enabled
        ? '#384c60'
        : synchronized
          ? '#b6fbff'
          : waterH <= 0.5
            ? 'rgba(44, 230, 255, 0.52)'
            : palette.water.cyanGlow;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      traceMeniscusCurve(ctx, innerX, innerW, crestY, wave, useWave, true);
      ctx.stroke();

      ctx.restore();

      // 5. Target-level sight line & brass gauge pointers.
      const targetRatio = clamp((vessel.targetPercentage ?? 50) / 100, 0, 1);
      const targetY = Math.round(innerY + innerH * (1 - targetRatio)) + 0.5;

      ctx.strokeStyle = !enabled
        ? 'rgba(110, 122, 138, 0.55)'
        : synchronized
          ? '#a8fbff'
          : palette.metal.brassBright;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.moveTo(innerX - 2, targetY);
      ctx.lineTo(innerX + innerW + 2, targetY);
      ctx.stroke();

      // Left & right triangular target gauge markers.
      ctx.fillStyle = !enabled
        ? '#4f5b6b'
        : synchronized
          ? palette.water.cyanGlow
          : palette.metal.brassBright;
      ctx.beginPath();
      ctx.moveTo(left + 2, targetY - 3);
      ctx.lineTo(innerX + 1, targetY);
      ctx.lineTo(left + 2, targetY + 3);
      ctx.closePath();
      ctx.fill();

      ctx.beginPath();
      ctx.moveTo(left + w - 2, targetY - 3);
      ctx.lineTo(innerX + innerW - 1, targetY);
      ctx.lineTo(left + w - 2, targetY + 3);
      ctx.closePath();
      ctx.fill();

      // 6. Top collar synchronization status lamp.
      ctx.fillStyle = !enabled
        ? '#2d3642'
        : synchronized
          ? palette.water.cyanGlow
          : palette.metal.brassDim;
      ctx.beginPath();
      ctx.arc(vessel.x, top + 3.5, 2.5, 0, Math.PI * 2);
      ctx.fill();

      // 7. Disabled OFFLINE indicator centered inside cavity.
      if (!enabled && typeof ctx.fillText === 'function') {
        ctx.font = '700 8.5px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(139, 148, 158, 0.78)';
        ctx.fillText('OFFLINE', vessel.x, vessel.y);
      }

      // 8. Compact numeric CURRENT / TARGET gauge plaque seated along lower vessel rim.
      const plaqueW = Math.max(w, 56);
      const plaqueH = 14;
      const plaqueX = vessel.x - plaqueW * 0.5;
      const plaqueY = top + h - 1;

      drawRoundedRectPath(ctx, plaqueX, plaqueY, plaqueW, plaqueH, 3);
      ctx.fillStyle = !enabled
        ? 'rgba(12, 16, 22, 0.88)'
        : synchronized
          ? 'rgba(12, 34, 46, 0.94)'
          : 'rgba(10, 14, 20, 0.94)';
      ctx.fill();

      ctx.strokeStyle = !enabled
        ? '#394352'
        : synchronized
          ? palette.water.cyanGlow
          : palette.metal.brassDim;
      ctx.lineWidth = synchronized ? 1.3 : 1.1;
      ctx.stroke();

      if (typeof ctx.fillText === 'function') {
        const readout = formatVesselReadout(vessel);
        const fontFamily = palette.ui?.fontFamily ?? '"Segoe UI", system-ui, sans-serif';
        ctx.font = `700 9px ${fontFamily}`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = !enabled
          ? palette.ui.muted
          : synchronized
            ? palette.ui.solvedLabel
            : palette.ui.parchment;
        const safeReadout = truncateTextToWidth(ctx, readout, plaqueW - 6, {
          approxCharWidth: 5.2
        });
        ctx.fillText(safeReadout, vessel.x, plaqueY + plaqueH * 0.5 + 0.5);
      }
    }
  };
}
