import { SIPHON_CONFIG } from '../../core/config.js';

function resolveEndpoints(siphon, vesselsById) {
  if (siphon.connectionPoints) {
    return siphon.connectionPoints;
  }
  const src = vesselsById?.[siphon.sourceId];
  const dst = vesselsById?.[siphon.destinationId];
  if (!src || !dst) {
    return null;
  }
  return {
    from: { x: src.x, y: src.y },
    to: { x: dst.x, y: dst.y }
  };
}

/**
 * World-space Siphon pipe and directional water-flow visualization layer
 * rendered on the `water` pass beneath vessels (`order: -10`).
 */
export function createSiphonLayer(options = {}) {
  const particleCount = Math.min(
    options.particleCount ?? SIPHON_CONFIG.particleCount,
    12
  );
  const speedScale = options.particleSpeedScale ?? SIPHON_CONFIG.particleSpeedScale;

  return function drawSiphons({ ctx, state, palette, elapsedSeconds }) {
    const siphonState = state?.systems?.siphons;
    const siphons = siphonState?.siphons;
    if (!siphons || siphons.length === 0) {
      return;
    }

    const vesselsById = state?.systems?.waterVessels?.byId;
    const t = elapsedSeconds ?? 0;

    for (let i = 0; i < siphons.length; i += 1) {
      const siphon = siphons[i];
      const endpoints = resolveEndpoints(siphon, vesselsById);
      if (!endpoints) {
        continue;
      }

      const x1 = endpoints.from.x;
      const y1 = endpoints.from.y;
      const x2 = endpoints.to.x;
      const y2 = endpoints.to.y;
      const flowState = siphon.state;

      // 1. Outer dark iron pipe housing.
      ctx.lineCap = 'round';
      ctx.strokeStyle = '#0c1017';
      ctx.lineWidth = 12;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // 2. Aged brass / copper pipe casing.
      ctx.strokeStyle =
        flowState === 'disabled'
          ? '#36404e'
          : flowState === 'blocked'
            ? '#8f5238'
            : flowState === 'flowing'
              ? palette.metal.brass
              : palette.metal.copper;
      ctx.lineWidth = 8;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // 3. Inner fluid channel.
      ctx.strokeStyle =
        flowState === 'flowing'
          ? palette.water.mid
          : flowState === 'idle'
            ? '#133040'
            : flowState === 'blocked'
              ? '#4b2a1e'
              : '#171d26';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();

      // 4. Directional animated water particles while actively flowing.
      if (flowState === 'flowing') {
        const pulse = 0.65 + 0.35 * Math.sin(t * 4.5 + i);
        ctx.strokeStyle = palette.water.cyanGlow;
        ctx.globalAlpha = 0.45 + pulse * 0.3;
        ctx.lineWidth = 1.6;
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();

        const flowSpeed = Math.max(0.25, (siphon.currentFlowRate ?? 10) * speedScale);
        for (let p = 0; p < particleCount; p += 1) {
          const frac = (p / particleCount + t * flowSpeed) % 1;
          const px = x1 + (x2 - x1) * frac;
          const py = y1 + (y2 - y1) * frac;

          ctx.fillStyle = palette.water.foam;
          ctx.globalAlpha = 0.85 * Math.sin(frac * Math.PI);
          ctx.beginPath();
          ctx.arc(px, py, 2.2, 0, Math.PI * 2);
          ctx.fill();
        }
        ctx.globalAlpha = 1;
      } else if (flowState === 'blocked') {
        // Midpoint warning diamond when blocked.
        const mx = (x1 + x2) * 0.5;
        const my = (y1 + y2) * 0.5;

        ctx.fillStyle = '#2b1610';
        ctx.strokeStyle = '#e07b4f';
        ctx.lineWidth = 1.5;
        ctx.beginPath();
        ctx.moveTo(mx, my - 7);
        ctx.lineTo(mx + 7, my);
        ctx.lineTo(mx, my + 7);
        ctx.lineTo(mx - 7, my);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();

        if (typeof ctx.fillText === 'function') {
          ctx.font = '700 9px "Segoe UI", system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillStyle = '#f3b192';
          ctx.fillText('!', mx, my + 0.5);
        }
      }
    }
  };
}
