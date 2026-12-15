import { GATE_CONFIG } from '../../core/config.js';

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
 * World-space Gate sluice mechanism visualization layer rendered on the
 * `machinery` pass (`order: 10`) from read-only state.systems.gates snapshots.
 */
export function createGateLayer(options = {}) {
  const animSpeed = options.animationSpeed ?? GATE_CONFIG.animationSpeed;
  const openProgressById = new Map();
  let lastElapsed = null;

  return function drawGates({ ctx, state, palette, elapsedSeconds }) {
    const gateState = state?.systems?.gates;
    const gates = gateState?.gates;
    if (!gates || gates.length === 0) {
      return;
    }

    const now = elapsedSeconds ?? 0;
    const dt = lastElapsed === null ? 0 : Math.max(0, now - lastElapsed);
    lastElapsed = now;

    for (let i = 0; i < gates.length; i += 1) {
      const gate = gates[i];
      const targetAnim = gate.open ? 1 : 0;
      let anim = openProgressById.get(gate.id);
      if (anim === undefined || dt === 0) {
        anim = targetAnim;
      } else {
        const step = Math.min(1, dt * animSpeed);
        anim += (targetAnim - anim) * step;
      }
      openProgressById.set(gate.id, anim);

      const w = gate.width;
      const h = gate.height;
      const halfW = w * 0.5;
      const halfH = h * 0.5;
      const enabled = Boolean(gate.enabled);
      const hovered = Boolean(gate.hovered);
      const isVertical = gate.orientation === 'vertical';

      ctx.save();
      ctx.translate(gate.x, gate.y);
      if (isVertical) {
        ctx.rotate(Math.PI * 0.5);
      }

      // 1. Soft ground shadow beneath valve housing.
      ctx.fillStyle = 'rgba(3, 5, 9, 0.55)';
      drawRoundedRectPath(ctx, -halfW + 3, -halfH + 4, w, h, 5);
      ctx.fill();

      // 2. Hover highlight halo when pointer hovers an operable gate.
      if (hovered && enabled) {
        ctx.strokeStyle = palette.water.cyanGlow;
        ctx.globalAlpha = 0.55;
        ctx.lineWidth = 3;
        drawRoundedRectPath(ctx, -halfW - 3, -halfH - 3, w + 6, h + 6, 7);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }

      // 3. Iron & aged brass sluice valve casing.
      drawRoundedRectPath(ctx, -halfW, -halfH, w, h, 5);
      ctx.fillStyle = enabled ? '#171e28' : '#11161d';
      ctx.fill();

      ctx.strokeStyle = !enabled
        ? '#394352'
        : gate.open
          ? palette.water.cyanGlow
          : palette.metal.brass;
      ctx.lineWidth = hovered && enabled ? 2.2 : 1.7;
      ctx.stroke();

      // 4. Inner channel passage & animated sliding sluice blades.
      const slitH = h - 10;
      const slitW = 10;
      ctx.fillStyle = '#070b10';
      ctx.fillRect(-slitW * 0.5, -slitH * 0.5, slitW, slitH);

      if (enabled && anim > 0.05) {
        ctx.fillStyle = palette.water.cyanGlow;
        ctx.globalAlpha = 0.35 + anim * 0.45;
        ctx.fillRect(-3, -slitH * 0.5 + 1, 6, slitH - 2);
        ctx.globalAlpha = 1;
      }

      // Two opposing sluice gate jaws sliding apart when open (anim -> 1).
      const jawHeight = (slitH * 0.5) * (1 - anim * 0.82);
      if (jawHeight > 1) {
        ctx.fillStyle = !enabled ? '#35404f' : palette.metal.copper;
        ctx.strokeStyle = !enabled ? '#4d596a' : palette.metal.brassBright;
        ctx.lineWidth = 1.2;

        ctx.fillRect(-6, -slitH * 0.5, 12, jawHeight);
        ctx.strokeRect(-6, -slitH * 0.5, 12, jawHeight);

        ctx.fillRect(-6, slitH * 0.5 - jawHeight, 12, jawHeight);
        ctx.strokeRect(-6, slitH * 0.5 - jawHeight, 12, jawHeight);
      }

      // 5. Mechanical brass valve handwheel rotating with open/close state.
      ctx.save();
      ctx.rotate(anim * Math.PI * 0.75);
      ctx.strokeStyle = !enabled
        ? '#4c5767'
        : gate.open
          ? palette.water.foam
          : palette.metal.brassBright;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.arc(0, 0, 7.5, 0, Math.PI * 2);
      ctx.moveTo(-7.5, 0);
      ctx.lineTo(7.5, 0);
      ctx.moveTo(0, -7.5);
      ctx.lineTo(0, 7.5);
      ctx.stroke();

      ctx.fillStyle = !enabled
        ? '#2d3642'
        : gate.open
          ? palette.water.cyanGlow
          : palette.metal.copper;
      ctx.beginPath();
      ctx.arc(0, 0, 2.8, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();

      ctx.restore();
    }
  }

  drawGates.reset = () => {
    openProgressById.clear();
    lastElapsed = null;
  };

  return drawGates;
}
