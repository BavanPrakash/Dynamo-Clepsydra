import { DEFAULT_WORLD_LAYOUT, normalizeWorldLayout } from '../worldLayout.js';

function createLayoutAccessor(options = {}) {
  if (typeof options.getLayout === 'function') {
    return options.getLayout;
  }
  const staticLayout = options.layout ? normalizeWorldLayout(options.layout) : DEFAULT_WORLD_LAYOUT;
  return () => ({ layout: staticLayout, version: 0 });
}

function drawCachedOrDirect(
  targetCtx,
  surfaces,
  cacheKey,
  originX,
  originY,
  width,
  height,
  layoutVersion,
  paintFn
) {
  const cached = surfaces?.getOrCreate?.(cacheKey, width, height);
  const cachedCtx = cached?.getContext?.('2d');
  if (cached && cachedCtx) {
    if (!cached.__painted || cached.__layoutVersion !== layoutVersion) {
      cachedCtx.clearRect?.(0, 0, width, height);
      cachedCtx.save?.();
      if (originX !== 0 || originY !== 0) {
        cachedCtx.translate?.(-originX, -originY);
      }
      paintFn(cachedCtx);
      cachedCtx.restore?.();
      cached.__painted = true;
      cached.__layoutVersion = layoutVersion;
    }
    targetCtx.drawImage(cached, originX, originY, width, height);
    return;
  }
  paintFn(targetCtx);
}

function drawCopperPipe(ctx, x1, y1, x2, y2, thickness, palette) {
  ctx.lineCap = 'butt';
  ctx.strokeStyle = '#3b2419';
  ctx.lineWidth = thickness + 4;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.strokeStyle = palette.metal.copper;
  ctx.lineWidth = thickness;
  ctx.beginPath();
  ctx.moveTo(x1, y1);
  ctx.lineTo(x2, y2);
  ctx.stroke();

  ctx.strokeStyle = 'rgba(222, 168, 128, 0.32)';
  ctx.lineWidth = Math.max(1.5, thickness * 0.25);
  ctx.beginPath();
  ctx.moveTo(x1, y1 - thickness * 0.2);
  ctx.lineTo(x2, y2 - thickness * 0.2);
  ctx.stroke();
}

function drawFlange(ctx, x, y, horizontal, size, palette) {
  ctx.fillStyle = palette.metal.brassDim;
  if (horizontal) {
    ctx.fillRect(x - 3, y - size * 0.5, 6, size);
  } else {
    ctx.fillRect(x - size * 0.5, y - 3, size, 6);
  }
}

function drawGear(ctx, cx, cy, outerR, teeth, angle, fill, stroke) {
  const innerR = outerR * 0.78;
  const step = (Math.PI * 2) / (teeth * 2);

  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);

  ctx.beginPath();
  for (let i = 0; i < teeth * 2; i += 1) {
    const r = i % 2 === 0 ? outerR : innerR;
    const a = i * step;
    const px = Math.cos(a) * r;
    const py = Math.sin(a) * r;
    if (i === 0) {
      ctx.moveTo(px, py);
    } else {
      ctx.lineTo(px, py);
    }
  }
  ctx.closePath();
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 1.5;
  ctx.stroke();

  // Inner spoke ring and hub.
  ctx.beginPath();
  ctx.arc(0, 0, outerR * 0.48, 0, Math.PI * 2);
  ctx.stroke();

  ctx.fillStyle = '#141920';
  ctx.beginPath();
  ctx.arc(0, 0, outerR * 0.22, 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();

  ctx.restore();
}

function drawCoilHousing(ctx, cx, cy, pulse, palette) {
  // Base iron coil pedestal.
  ctx.fillStyle = palette.metal.ironDark;
  ctx.beginPath();
  ctx.arc(cx, cy, 18, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = palette.metal.brassDim;
  ctx.lineWidth = 2;
  ctx.stroke();

  // Copper winding rings.
  ctx.strokeStyle = palette.metal.copper;
  ctx.lineWidth = 2.5;
  ctx.beginPath();
  ctx.arc(cx, cy, 12, 0, Math.PI * 2);
  ctx.stroke();

  // Blue-violet inductive energy core.
  ctx.fillStyle = palette.energy.violetDeep;
  ctx.beginPath();
  ctx.arc(cx, cy, 8, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = palette.energy.blueViolet;
  ctx.globalAlpha = 0.65 + pulse * 0.35;
  ctx.beginPath();
  ctx.arc(cx, cy, 5.5 + pulse * 1.2, 0, Math.PI * 2);
  ctx.fill();

  ctx.fillStyle = palette.energy.arcBright;
  ctx.beginPath();
  ctx.arc(cx, cy, 2.5, 0, Math.PI * 2);
  ctx.fill();
  ctx.globalAlpha = 1;
}

/**
 * Layer 4: Machinery and decorative objects (copper pipes, turning brass gears,
 * glowing cyan conduits, and inductive blue-violet dynamo coils).
 */
export function createMachineryLayer(options = {}) {
  const staticCacheKey = options.cacheKey ?? 'world:machinery-static';
  const getLayout = createLayoutAccessor(options);

  function paintStatic(ctx, layout, palette) {
    const pipes = layout.machinery.pipes;
    for (let i = 0; i < pipes.length; i += 1) {
      const pipe = pipes[i];
      drawCopperPipe(ctx, pipe.x1, pipe.y1, pipe.x2, pipe.y2, pipe.thickness, palette);
      for (let j = 0; j < pipe.flanges.length; j += 1) {
        const f = pipe.flanges[j];
        drawFlange(ctx, f.x, f.y, f.horizontal, f.size, palette);
      }
    }

    const manifolds = layout.machinery.manifolds;
    for (let i = 0; i < manifolds.length; i += 1) {
      const { x: mx, y: my } = manifolds[i];
      ctx.fillStyle = palette.metal.ironDark;
      ctx.fillRect(mx - 18, my - 10, 36, 20);
      ctx.strokeStyle = palette.metal.brass;
      ctx.lineWidth = 2;
      ctx.strokeRect(mx - 18, my - 10, 36, 20);

      ctx.beginPath();
      ctx.arc(mx, my, 6, 0, Math.PI * 2);
      ctx.strokeStyle = palette.metal.copper;
      ctx.stroke();
    }

    const stator = layout.machinery.stator;
    if (stator) {
      ctx.strokeStyle = palette.metal.brass;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(stator.x, stator.y, stator.radius, 0, Math.PI * 2);
      ctx.stroke();
    }
  }

  return function drawMachinery({ ctx, palette, surfaces, elapsedSeconds }) {
    const { layout, version } = getLayout();
    const wb = layout.worldBounds;
    const width = wb.maxX - wb.minX;
    const height = wb.maxY - wb.minY;

    drawCachedOrDirect(ctx, surfaces, staticCacheKey, wb.minX, wb.minY, width, height, version, (target) =>
      paintStatic(target, layout, palette)
    );

    const t = elapsedSeconds ?? 0;
    const cyanPulse = 0.5 + 0.5 * Math.sin(t * 2.2);
    const violetPulse = 0.5 + 0.5 * Math.sin(t * 2.8 + 1.1);

    // Glowing cyan energy conduits embedded in configured channels.
    const conduits = layout.machinery.conduits;
    if (conduits.length > 0) {
      ctx.save();
      ctx.strokeStyle = palette.water.mid;
      ctx.lineWidth = 6;
      ctx.beginPath();
      for (let i = 0; i < conduits.length; i += 1) {
        const c = conduits[i];
        ctx.moveTo(c.x1, c.y1);
        ctx.lineTo(c.x2, c.y2);
      }
      ctx.stroke();

      ctx.strokeStyle = palette.water.cyanGlow;
      ctx.globalAlpha = 0.45 + cyanPulse * 0.35;
      ctx.lineWidth = 2.2;
      ctx.stroke();
      ctx.restore();
    }

    // Animated interlocking decorative brass & copper spur gears.
    const gears = layout.machinery.gears;
    for (let i = 0; i < gears.length; i += 1) {
      const g = gears[i];
      const fill = g.variant === 'copper' ? palette.metal.copper : palette.metal.brassDim;
      const stroke = g.variant === 'copper' ? palette.metal.brassBright : palette.metal.brass;
      drawGear(ctx, g.x, g.y, g.radius, g.teeth, t * g.speed + g.phase, fill, stroke);
    }

    // Central decorative rotor vane slowly idling inside the turbine socket.
    const stator = layout.machinery.stator;
    if (stator) {
      drawGear(
        ctx,
        stator.x,
        stator.y,
        stator.rotorRadius,
        stator.rotorTeeth,
        t * stator.rotorSpeed,
        '#25313f',
        palette.metal.brass
      );
    }

    // Inductive blue-violet dynamo coils positioned per layout.
    const coils = layout.machinery.coils;
    for (let i = 0; i < coils.length; i += 1) {
      const coil = coils[i];
      drawCoilHousing(ctx, coil.x, coil.y, coil.invertPulse ? 1 - violetPulse : violetPulse, palette);
    }
  };
}
