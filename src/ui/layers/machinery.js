function drawCachedOrDirect(targetCtx, surfaces, cacheKey, width, height, paintFn) {
  const cached = surfaces?.getOrCreate?.(cacheKey, width, height);
  const cachedCtx = cached?.getContext?.('2d');
  if (cached && cachedCtx) {
    if (!cached.__painted) {
      paintFn(cachedCtx, width, height);
      cached.__painted = true;
    }
    targetCtx.drawImage(cached, 0, 0, width, height);
    return;
  }
  paintFn(targetCtx, width, height);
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

  function paintStatic(ctx, width, height, palette) {
    const cx = width * 0.5;
    const cy = height * 0.5;

    // Horizontal & vertical copper hydraulic conduits linking side platforms to core.
    drawCopperPipe(ctx, 236, cy - 36, cx - 138, cy - 36, 9, palette);
    drawCopperPipe(ctx, 236, cy + 36, cx - 138, cy + 36, 9, palette);
    drawCopperPipe(ctx, cx + 138, cy - 36, width - 236, cy - 36, 9, palette);
    drawCopperPipe(ctx, cx + 138, cy + 36, width - 236, cy + 36, 9, palette);

    // Pipe flanges.
    drawFlange(ctx, 274, cy - 36, true, 16, palette);
    drawFlange(ctx, 274, cy + 36, true, 16, palette);
    drawFlange(ctx, width - 274, cy - 36, true, 16, palette);
    drawFlange(ctx, width - 274, cy + 36, true, 16, palette);

    // North and south wall-side brass valve manifolds.
    const manifolds = [
      [cx - 110, 62],
      [cx + 110, 62],
      [cx - 110, height - 62],
      [cx + 110, height - 62]
    ];
    for (const [mx, my] of manifolds) {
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

    // Central brass turbine stator collar.
    ctx.strokeStyle = palette.metal.brass;
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.arc(cx, cy, 48, 0, Math.PI * 2);
    ctx.stroke();
  }

  return function drawMachinery({ ctx, config, palette, surfaces, elapsedSeconds }) {
    const width = config.canvasWidth;
    const height = config.canvasHeight;
    const cx = width * 0.5;
    const cy = height * 0.5;

    drawCachedOrDirect(ctx, surfaces, staticCacheKey, width, height, (target) =>
      paintStatic(target, width, height, palette)
    );

    const t = elapsedSeconds ?? 0;
    const cyanPulse = 0.5 + 0.5 * Math.sin(t * 2.2);
    const violetPulse = 0.5 + 0.5 * Math.sin(t * 2.8 + 1.1);

    // Glowing cyan energy conduits embedded in the cardinal stone channels.
    ctx.save();
    ctx.strokeStyle = palette.water.mid;
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.moveTo(cx, 54);
    ctx.lineTo(cx, cy - 54);
    ctx.moveTo(cx, cy + 54);
    ctx.lineTo(cx, height - 54);
    ctx.moveTo(68, cy);
    ctx.lineTo(cx - 54, cy);
    ctx.moveTo(cx + 54, cy);
    ctx.lineTo(width - 68, cy);
    ctx.stroke();

    ctx.strokeStyle = palette.water.cyanGlow;
    ctx.globalAlpha = 0.45 + cyanPulse * 0.35;
    ctx.lineWidth = 2.2;
    ctx.stroke();
    ctx.restore();

    // Animated interlocking decorative brass & copper spur gears.
    drawGear(ctx, 172, 224, 24, 10, t * 0.45, palette.metal.brassDim, palette.metal.brass);
    drawGear(ctx, 172, 270, 18, 8, -t * 0.5625 + 0.2, palette.metal.copper, palette.metal.brassBright);
    drawGear(ctx, width - 172, 270, 18, 8, t * 0.5625, palette.metal.copper, palette.metal.brassBright);
    drawGear(ctx, width - 172, 316, 24, 10, -t * 0.45 + 0.15, palette.metal.brassDim, palette.metal.brass);

    // Central decorative rotor vane slowly idling inside the turbine socket.
    drawGear(ctx, cx, cy, 32, 12, t * 0.3, '#25313f', palette.metal.brass);

    // Four inductive blue-violet dynamo coils positioned symmetrically around the ring.
    const coilOffset = 104;
    drawCoilHousing(ctx, cx - coilOffset, cy - coilOffset * 0.68, violetPulse, palette);
    drawCoilHousing(ctx, cx + coilOffset, cy - coilOffset * 0.68, 1 - violetPulse, palette);
    drawCoilHousing(ctx, cx - coilOffset, cy + coilOffset * 0.68, 1 - violetPulse, palette);
    drawCoilHousing(ctx, cx + coilOffset, cy + coilOffset * 0.68, violetPulse, palette);
  };
}
