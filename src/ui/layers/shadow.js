/**
 * Renders the Trailing Shadow temporal echo, short historical trail, and deterministic
 * proximity/caught visual feedback on the world-space `entities` pass beneath the player.
 */
export function createShadowLayer(options = {}) {
  const showTrail = options.showTrail ?? true;

  return function drawShadow({ ctx, state, palette, elapsedSeconds }) {
    const shadow = state?.systems?.shadow;
    if (!shadow || !shadow.enabled || !shadow.active) {
      return;
    }

    const pos = shadow.shadowPosition;
    if (!pos || typeof pos.x !== 'number' || typeof pos.y !== 'number') {
      return;
    }

    const x = pos.x;
    const y = pos.y;
    const facingX = shadow.facing?.x ?? 0;
    const facingY = shadow.facing?.y ?? -1;
    const facingAngle = Math.atan2(facingY, facingX);
    const proximity = Math.max(0, Math.min(1, shadow.proximity ?? 0));
    const isCaught = Boolean(shadow.caught);
    const t = elapsedSeconds ?? shadow.simulationTime ?? 0;

    // 1. Short temporal echo trail sampled strictly from entity's trailWindowSeconds.
    const trail = showTrail && Array.isArray(shadow.trail) ? shadow.trail : [];
    if (trail.length > 0) {
      const trailCount = trail.length;

      if (trailCount >= 2) {
        ctx.strokeStyle = isCaught ? 'rgba(224, 123, 79, 0.22)' : 'rgba(109, 92, 255, 0.24)';
        ctx.lineWidth = 7;
        ctx.lineCap = 'round';
        ctx.beginPath();
        ctx.moveTo(trail[0].x, trail[0].y);
        for (let i = 1; i < trailCount; i += 1) {
          ctx.lineTo(trail[i].x, trail[i].y);
        }
        ctx.lineTo(x, y);
        ctx.stroke();
      }

      for (let i = 0; i < trailCount; i += 1) {
        const ratio = (i + 1) / (trailCount + 1);
        const point = trail[i];
        const radius = 5.5 + ratio * 4.5;
        ctx.fillStyle = palette.energy.violetDeep;
        ctx.globalAlpha = (isCaught ? 0.14 : 0.28) * ratio;
        ctx.beginPath();
        ctx.arc(point.x, point.y, radius, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    // 2. Spectral ground shadow & violet ambient aura.
    ctx.fillStyle = 'rgba(4, 5, 12, 0.62)';
    ctx.beginPath();
    ctx.ellipse(x + 2, y + 7, 13, 8.5, 0, 0, Math.PI * 2);
    ctx.fill();

    const pulseFreq = 3.5 + proximity * 5.5;
    const pulse = 0.5 + 0.5 * Math.sin(t * pulseFreq);

    const auraRadius = isCaught ? 26 : 19 + proximity * 11 + (proximity > 0 ? pulse * 3 : 0);
    ctx.fillStyle = isCaught
      ? 'rgba(224, 123, 79, 0.24)'
      : proximity > 0
        ? `rgba(109, 92, 255, ${(0.14 + proximity * 0.22).toFixed(3)})`
        : 'rgba(58, 43, 122, 0.2)';
    ctx.beginPath();
    ctx.arc(x, y, auraRadius, 0, Math.PI * 2);
    ctx.fill();

    // 3. Restrained proximity warning ring / final caught lock ring.
    if (isCaught) {
      ctx.strokeStyle = palette.ui.warning;
      ctx.globalAlpha = 0.92;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.arc(x, y, 22, 0, Math.PI * 2);
      ctx.stroke();

      ctx.strokeStyle = palette.energy.arcBright;
      ctx.globalAlpha = 0.55;
      ctx.lineWidth = 1.4;
      ctx.beginPath();
      ctx.arc(x, y, 27, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (proximity > 0) {
      const warningRadius = 21 + proximity * 7 + pulse * 2.5;
      ctx.strokeStyle = proximity > 0.65 ? palette.ui.warning : palette.energy.blueViolet;
      ctx.globalAlpha = 0.3 + proximity * 0.55 * (0.65 + pulse * 0.35);
      ctx.lineWidth = 1.3 + proximity * 1.3;
      ctx.beginPath();
      ctx.arc(x, y, warningRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;
    }

    // 4. Translucent distorted spectral explorer silhouette oriented along facing vector.
    const hoverOffset = isCaught ? 0 : Math.sin(t * 3.1) * 1.2;
    ctx.save();
    ctx.translate(x, y - hoverOffset);
    ctx.rotate(facingAngle);

    // Tapered spectral cloak wake behind -X.
    ctx.fillStyle = 'rgba(22, 20, 44, 0.72)';
    ctx.beginPath();
    ctx.moveTo(4, -10.5);
    ctx.quadraticCurveTo(-15, -7, -18, 0);
    ctx.quadraticCurveTo(-15, 7, 4, 10.5);
    ctx.closePath();
    ctx.fill();

    // Translucent dark-indigo hooded figure with violet/cyan edge glow.
    ctx.fillStyle = isCaught ? 'rgba(30, 16, 26, 0.84)' : 'rgba(10, 12, 24, 0.78)';
    ctx.strokeStyle = isCaught
      ? palette.ui.warning
      : proximity > 0.55
        ? palette.energy.arcBright
        : palette.energy.blueViolet;
    ctx.lineWidth = isCaught ? 2.0 : 1.5 + proximity * 0.6;
    ctx.beginPath();
    ctx.ellipse(0, 0, 10, 12, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Faint temporal core spark on back.
    ctx.fillStyle = isCaught ? palette.ui.warningText : palette.energy.spark;
    ctx.globalAlpha = isCaught ? 0.9 : 0.45 + pulse * 0.35;
    ctx.beginPath();
    ctx.arc(-6.5, 0, 2.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Spectral hood & glowing eyes (violet-arc vs player's solid brass/cyan visor).
    ctx.fillStyle = 'rgba(18, 20, 38, 0.86)';
    ctx.strokeStyle = isCaught ? palette.ui.warning : palette.energy.violetDeep;
    ctx.lineWidth = 1.3;
    ctx.beginPath();
    ctx.arc(2, 0, 6.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = isCaught ? palette.ui.warningText : palette.energy.arcBright;
    ctx.beginPath();
    ctx.arc(6.4, -2.4, 1.6, 0, Math.PI * 2);
    ctx.arc(6.4, 2.4, 1.6, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  };
}
