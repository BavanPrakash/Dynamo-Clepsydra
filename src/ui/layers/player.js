/**
 * Renders the top-down mechanical explorer from read-only state.systems.player
 * data on the `entities` pass, keeping visuals decoupled from movement logic.
 */
export function createPlayerLayer(options = {}) {
  const showAura = options.showAura ?? true;

  return function drawPlayer({ ctx, state, palette, elapsedSeconds }) {
    const player = state?.systems?.player;
    if (!player) {
      return;
    }

    const x = player.x;
    const y = player.y;
    const facingAngle = Math.atan2(player.facingY ?? -1, player.facingX ?? 0);
    const anim = player.animationTime ?? 0;
    const moving = Boolean(player.moving);
    const stride = moving ? Math.sin(anim) * 3.2 : 0;
    const bob = moving ? Math.abs(Math.cos(anim)) * 1.1 : Math.sin((elapsedSeconds ?? 0) * 2.2) * 0.4;
    const pulse = 0.78 + 0.22 * Math.sin((elapsedSeconds ?? 0) * 3.4);

    // 1. Soft ground shadow (world-aligned, beneath the explorer).
    ctx.fillStyle = 'rgba(3, 5, 9, 0.58)';
    ctx.beginPath();
    ctx.ellipse(x + 2, y + 7, 13, 8.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // 2. Subtle cyan aura for crisp visibility over dark stone & metal grating.
    if (showAura) {
      ctx.fillStyle = 'rgba(44, 230, 255, 0.14)';
      ctx.beginPath();
      ctx.arc(x, y, 19, 0, Math.PI * 2);
      ctx.fill();
    }

    // 3. Oriented mechanical explorer silhouette (+X = facing direction).
    ctx.save();
    ctx.translate(x, y - bob);
    ctx.rotate(facingAngle);

    // Alternating boots during movement.
    ctx.fillStyle = '#0e131a';
    ctx.beginPath();
    ctx.arc(2 + stride, -5.5, 3.2, 0, Math.PI * 2);
    ctx.arc(2 - stride, 5.5, 3.2, 0, Math.PI * 2);
    ctx.fill();

    // Dark industrial greatcoat / cloak torso.
    ctx.fillStyle = '#1b222e';
    ctx.strokeStyle = '#334054';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.ellipse(0, 0, 10.5, 12.5, 0, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Aged brass shoulder clasps.
    ctx.fillStyle = palette.metal.brass;
    ctx.beginPath();
    ctx.arc(1, -9.2, 2.2, 0, Math.PI * 2);
    ctx.arc(1, 9.2, 2.2, 0, Math.PI * 2);
    ctx.fill();

    // Back-mounted brass & copper dynamo pack with glowing cyan core.
    ctx.fillStyle = palette.metal.ironDark;
    ctx.strokeStyle = palette.metal.brassDim;
    ctx.lineWidth = 1.5;
    ctx.fillRect(-11, -5.5, 6.5, 11);
    ctx.strokeRect(-11, -5.5, 6.5, 11);

    ctx.fillStyle = palette.water.cyanGlow;
    ctx.globalAlpha = pulse;
    ctx.beginPath();
    ctx.arc(-7.8, 0, 2.4, 0, Math.PI * 2);
    ctx.fill();
    ctx.globalAlpha = 1;

    // Hood / helm & brass visor rim.
    ctx.fillStyle = '#242e3d';
    ctx.strokeStyle = palette.metal.brassDim;
    ctx.lineWidth = 1.4;
    ctx.beginPath();
    ctx.arc(2, 0, 6.8, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();

    // Twin cyan optical goggles indicating facing direction.
    ctx.fillStyle = palette.water.cyanGlow;
    ctx.beginPath();
    ctx.arc(6.6, -2.5, 1.5, 0, Math.PI * 2);
    ctx.arc(6.6, 2.5, 1.5, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  };
}
