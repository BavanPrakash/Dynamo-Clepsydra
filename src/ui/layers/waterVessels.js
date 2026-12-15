import { WATER_VESSEL_CONFIG } from '../../core/config.js';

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

      // 4. Recessed glass/basin cavity and water fill.
      const pad = 7;
      const innerX = left + pad;
      const innerY = top + pad;
      const innerW = w - pad * 2;
      const innerH = h - pad * 2;

      drawRoundedRectPath(ctx, innerX, innerY, innerW, innerH, 3);
      ctx.fillStyle = '#070b10';
      ctx.fill();

      const fillRatio = Math.max(0, Math.min(1, (vessel.fillPercentage ?? 0) / 100));
      const waterH = innerH * fillRatio;
      if (waterH > 0.5) {
        const waterTop = innerY + innerH - waterH;

        ctx.save();
        drawRoundedRectPath(ctx, innerX, innerY, innerW, innerH, 3);
        ctx.clip();

        if (enabled) {
          const grad = ctx.createLinearGradient(0, waterTop, 0, innerY + innerH);
          grad.addColorStop(0, palette.water.cyanGlow);
          grad.addColorStop(0.22, palette.water.mid);
          grad.addColorStop(1, palette.water.deep);
          ctx.fillStyle = grad;
        } else {
          ctx.fillStyle = '#1b2836';
        }

        // Animated water surface meniscus when enabled.
        ctx.beginPath();
        ctx.moveTo(innerX, innerY + innerH);
        ctx.lineTo(innerX, waterTop);
        if (enabled && fillRatio < 0.99) {
          const midX = innerX + innerW * 0.5;
          const wave = Math.sin(t * waveSpeed + i * 1.3) * waveAmplitude;
          ctx.quadraticCurveTo(midX, waterTop + wave, innerX + innerW, waterTop - wave * 0.5);
        } else {
          ctx.lineTo(innerX + innerW, waterTop);
        }
        ctx.lineTo(innerX + innerW, innerY + innerH);
        ctx.closePath();
        ctx.fill();

        // Bright water surface crest line.
        ctx.strokeStyle = enabled
          ? synchronized
            ? '#b6fbff'
            : palette.water.cyanGlow
          : '#384c60';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(innerX, waterTop);
        ctx.lineTo(innerX + innerW, waterTop);
        ctx.stroke();

        ctx.restore();
      }

      // 5. Target-level sight line & brass gauge pointers.
      const targetRatio = Math.max(0, Math.min(1, (vessel.targetPercentage ?? 50) / 100));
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

      // Disabled crosshatch / dim label indicator.
      if (!enabled && typeof ctx.fillText === 'function') {
        ctx.font = '700 8.5px "Segoe UI", system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillStyle = 'rgba(139, 148, 158, 0.78)';
        ctx.fillText('OFFLINE', vessel.x, vessel.y);
      }
    }
  };
}
