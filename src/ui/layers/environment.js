/**
 * Deterministic PRNG (Mulberry32) so stone textures and architectural wear
 * remain consistent across frames and platforms without per-frame randomness.
 */
function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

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

/**
 * Layer 1: Background environment (subterranean abyss & distant industrial arches).
 */
export function createBackgroundLayer(options = {}) {
  const cacheKey = options.cacheKey ?? 'world:background';

  function paint(ctx, width, height, palette) {
    const bgGrad = ctx.createRadialGradient(
      width * 0.5,
      height * 0.48,
      width * 0.06,
      width * 0.5,
      height * 0.5,
      width * 0.72
    );
    bgGrad.addColorStop(0, '#131922');
    bgGrad.addColorStop(0.65, palette.stone.charcoalDark);
    bgGrad.addColorStop(1, '#06080b');

    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, width, height);

    // Subtle subterranean masonry buttresses along the outer void.
    ctx.fillStyle = 'rgba(18, 24, 33, 0.85)';
    for (let x = 24; x < width; x += 120) {
      ctx.fillRect(x, 0, 26, height);
    }
    for (let y = 20; y < height; y += 108) {
      ctx.fillRect(0, y, width, 14);
    }

    // Distant faint cyan/violet abyssal depth shafts.
    const shaftGrad = ctx.createLinearGradient(0, 0, width, height);
    shaftGrad.addColorStop(0, 'rgba(44, 230, 255, 0.035)');
    shaftGrad.addColorStop(0.5, 'rgba(109, 92, 255, 0.04)');
    shaftGrad.addColorStop(1, 'rgba(14, 53, 77, 0.05)');
    ctx.fillStyle = shaftGrad;
    ctx.fillRect(0, 0, width, height);
  }

  return function drawBackground({ ctx, config, palette, surfaces }) {
    const width = config.canvasWidth;
    const height = config.canvasHeight;
    drawCachedOrDirect(ctx, surfaces, cacheKey, width, height, (target) =>
      paint(target, width, height, palette)
    );
  };
}

/**
 * Layer 2: Floor and ground details (charcoal flagstones, cracks, and brass floor inlays).
 */
export function createFloorLayer(options = {}) {
  const cacheKey = options.cacheKey ?? 'world:floor';
  const tileSize = options.tileSize ?? 40;
  const seed = options.seed ?? 1337;

  function paint(ctx, width, height, palette) {
    const marginX = 56;
    const marginY = 44;
    const floorW = width - marginX * 2;
    const floorH = height - marginY * 2;
    const rand = createSeededRandom(seed);

    // Recessed chamber floor base.
    ctx.fillStyle = '#12161d';
    ctx.fillRect(marginX, marginY, floorW, floorH);

    // Charcoal ashlar flagstones with deterministic tonal variation.
    const stoneTones = ['#181d26', '#1b212b', '#1e2530', '#161b23', '#202733'];
    const rows = Math.ceil(floorH / tileSize);

    ctx.save();
    ctx.beginPath();
    ctx.rect(marginX, marginY, floorW, floorH);
    ctx.clip();

    for (let row = 0; row < rows; row += 1) {
      const y = marginY + row * tileSize;
      const stagger = row % 2 === 1 ? tileSize * 0.5 : 0;
      for (let x = marginX - stagger; x < marginX + floorW; x += tileSize) {
        const tone = stoneTones[Math.floor(rand() * stoneTones.length)];
        ctx.fillStyle = tone;
        ctx.fillRect(x + 1, y + 1, tileSize - 2, tileSize - 2);

        // Top-left stone bevel highlight & bottom-right shadow edge.
        ctx.strokeStyle = 'rgba(255, 255, 255, 0.03)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(x + 1.5, y + tileSize - 2);
        ctx.lineTo(x + 1.5, y + 1.5);
        ctx.lineTo(x + tileSize - 2, y + 1.5);
        ctx.stroke();

        // Occasional weathered hairline stone crack.
        if (rand() < 0.18) {
          const sx = x + 8 + rand() * (tileSize - 16);
          const sy = y + 8 + rand() * (tileSize - 16);
          ctx.strokeStyle = 'rgba(6, 8, 12, 0.65)';
          ctx.beginPath();
          ctx.moveTo(sx, sy);
          ctx.lineTo(sx + (rand() - 0.5) * 14, sy + (rand() - 0.5) * 14);
          ctx.lineTo(sx + (rand() - 0.5) * 18, sy + (rand() - 0.5) * 18);
          ctx.stroke();
        }
      }
    }

    // Recessed drainage channels running cross-axis through the chamber.
    const cx = width * 0.5;
    const cy = height * 0.5;
    ctx.fillStyle = '#0c1016';
    ctx.fillRect(cx - 18, marginY, 36, floorH);
    ctx.fillRect(marginX, cy - 16, floorW, 32);

    ctx.strokeStyle = palette.metal.iron;
    ctx.lineWidth = 2;
    ctx.strokeRect(cx - 18, marginY, 36, floorH);
    ctx.strokeRect(marginX, cy - 16, floorW, 32);

    // Ancient inlaid brass & copper mechanical floor rings at center.
    const ringRadii = [148, 118, 84, 52];
    for (let i = 0; i < ringRadii.length; i += 1) {
      ctx.beginPath();
      ctx.arc(cx, cy, ringRadii[i], 0, Math.PI * 2);
      ctx.strokeStyle = i % 2 === 0 ? palette.metal.brassDim : palette.metal.copper;
      ctx.lineWidth = i === 0 ? 4 : 2;
      ctx.stroke();
    }

    // Engraved radial degree ticks on the outer brass floor mandala.
    ctx.strokeStyle = 'rgba(180, 134, 71, 0.35)';
    ctx.lineWidth = 1.5;
    for (let i = 0; i < 24; i += 1) {
      const angle = (i / 24) * Math.PI * 2;
      const rInner = i % 3 === 0 ? 118 : 134;
      ctx.beginPath();
      ctx.moveTo(cx + Math.cos(angle) * rInner, cy + Math.sin(angle) * rInner);
      ctx.lineTo(cx + Math.cos(angle) * 146, cy + Math.sin(angle) * 146);
      ctx.stroke();
    }

    // Central sunken turbine pit socket.
    const pitGrad = ctx.createRadialGradient(cx, cy, 8, cx, cy, 52);
    pitGrad.addColorStop(0, '#05080c');
    pitGrad.addColorStop(0.75, '#0b141d');
    pitGrad.addColorStop(1, '#18222e');
    ctx.fillStyle = pitGrad;
    ctx.beginPath();
    ctx.arc(cx, cy, 51, 0, Math.PI * 2);
    ctx.fill();

    ctx.restore();
  }

  return function drawFloor({ ctx, config, palette, surfaces }) {
    const width = config.canvasWidth;
    const height = config.canvasHeight;
    drawCachedOrDirect(ctx, surfaces, cacheKey, width, height, (target) =>
      paint(target, width, height, palette)
    );
  };
}

function drawMetalPlatform(ctx, x, y, w, h, palette) {
  // Base dark iron deck.
  ctx.fillStyle = palette.metal.ironDark;
  ctx.fillRect(x, y, w, h);

  // Industrial grating slats.
  ctx.strokeStyle = 'rgba(12, 16, 22, 0.78)';
  ctx.lineWidth = 2;
  for (let gx = x + 8; gx < x + w - 4; gx += 10) {
    ctx.beginPath();
    ctx.moveTo(gx, y + 4);
    ctx.lineTo(gx, y + h - 4);
    ctx.stroke();
  }

  // Aged brass perimeter framing and corner bolts.
  ctx.strokeStyle = palette.metal.brassDim;
  ctx.lineWidth = 3;
  ctx.strokeRect(x + 1.5, y + 1.5, w - 3, h - 3);

  ctx.strokeStyle = palette.metal.iron;
  ctx.lineWidth = 1;
  ctx.strokeRect(x + 5.5, y + 5.5, w - 11, h - 11);

  const rivets = [
    [x + 8, y + 8],
    [x + w - 8, y + 8],
    [x + 8, y + h - 8],
    [x + w - 8, y + h - 8]
  ];
  ctx.fillStyle = palette.metal.brass;
  for (const [rx, ry] of rivets) {
    ctx.beginPath();
    ctx.arc(rx, ry, 2.2, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawStonePillar(ctx, cx, cy, size, palette) {
  const half = size * 0.5;
  ctx.fillStyle = palette.stone.charcoalLight;
  ctx.fillRect(cx - half, cy - half, size, size);

  ctx.strokeStyle = palette.metal.iron;
  ctx.lineWidth = 2;
  ctx.strokeRect(cx - half + 1, cy - half + 1, size - 2, size - 2);

  // Top bevel cap with brass ring inlay.
  ctx.fillStyle = '#2f3a4a';
  ctx.fillRect(cx - half + 5, cy - half + 5, size - 10, size - 10);

  ctx.strokeStyle = palette.metal.brassDim;
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.arc(cx, cy, size * 0.22, 0, Math.PI * 2);
  ctx.stroke();
}

/**
 * Layer 3: Environmental structures (stone perimeter walls, pillars, and metal platforms).
 */
export function createStructuresLayer(options = {}) {
  const cacheKey = options.cacheKey ?? 'world:structures';

  function paint(ctx, width, height, palette) {
    const wallTop = 44;
    const wallLeft = 56;
    const wallRight = width - 56;
    const wallBottom = height - 44;

    // Thick outer stone chamber walls.
    ctx.fillStyle = '#1b222c';
    ctx.fillRect(wallLeft - 22, wallTop - 20, wallRight - wallLeft + 44, 22);
    ctx.fillRect(wallLeft - 22, wallBottom - 2, wallRight - wallLeft + 44, 22);
    ctx.fillRect(wallLeft - 22, wallTop, 22, wallBottom - wallTop);
    ctx.fillRect(wallRight, wallTop, 22, wallBottom - wallTop);

    // Wall cap highlights & inner stone trim.
    ctx.strokeStyle = '#344052';
    ctx.lineWidth = 2;
    ctx.strokeRect(wallLeft - 21, wallTop - 19, wallRight - wallLeft + 42, wallBottom - wallTop + 38);

    ctx.strokeStyle = palette.metal.brassDim;
    ctx.lineWidth = 1.5;
    ctx.strokeRect(wallLeft, wallTop, wallRight - wallLeft, wallBottom - wallTop);

    // Stone wall masonry blocks along north and south walls.
    ctx.strokeStyle = palette.stone.mortar;
    ctx.lineWidth = 2;
    for (let x = wallLeft; x < wallRight; x += 64) {
      ctx.beginPath();
      ctx.moveTo(x, wallTop - 20);
      ctx.lineTo(x, wallTop);
      ctx.moveTo(x + 32, wallBottom);
      ctx.lineTo(x + 32, wallBottom + 20);
      ctx.stroke();
    }

    // Elevated aged-metal platforms on west and east flanks.
    drawMetalPlatform(ctx, 108, 178, 128, 184, palette);
    drawMetalPlatform(ctx, width - 236, 178, 128, 184, palette);

    // Structural iron-banded stone pillars in the four chamber corners.
    const pillarCoords = [
      [132, 102],
      [width - 132, 102],
      [132, height - 102],
      [width - 132, height - 102]
    ];
    for (const [px, py] of pillarCoords) {
      drawStonePillar(ctx, px, py, 36, palette);
    }
  }

  return function drawStructures({ ctx, config, palette, surfaces }) {
    const width = config.canvasWidth;
    const height = config.canvasHeight;
    drawCachedOrDirect(ctx, surfaces, cacheKey, width, height, (target) =>
      paint(target, width, height, palette)
    );
  };
}
