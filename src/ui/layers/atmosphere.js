function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getOrPaintSurface(surfaces, key, width, height, paintFn) {
  const surface = surfaces?.getOrCreate?.(key, width, height);
  const sCtx = surface?.getContext?.('2d');
  if (surface && sCtx) {
    if (!surface.__painted) {
      paintFn(sCtx, width, height);
      surface.__painted = true;
    }
    return surface;
  }
  return null;
}

function paintGlowSprite(ctx, size, innerColor, midColor) {
  const half = size * 0.5;
  const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
  grad.addColorStop(0, innerColor);
  grad.addColorStop(0.42, midColor);
  grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, size, size);
}

/**
 * Layer 5: Lighting and shadows (structural drop shadows, ambient darkness veil,
 * warm brass sconces, cyan conduit blooms, and blue-violet coil radiance).
 */
export function createLightingLayer(options = {}) {
  const enableShadows = options.enableShadows ?? true;
  const enableLights = options.enableLights ?? true;
  const glowIntensity = options.glowIntensity ?? 0.55;
  const ambientOpacity = options.ambientOpacity ?? 0.42;

  function paintStaticShadows(ctx, width, height) {
    // Wall perimeter ambient occlusion.
    const topAo = ctx.createLinearGradient(0, 44, 0, 74);
    topAo.addColorStop(0, 'rgba(4, 6, 9, 0.72)');
    topAo.addColorStop(1, 'rgba(4, 6, 9, 0)');
    ctx.fillStyle = topAo;
    ctx.fillRect(56, 44, width - 112, 30);

    const botAo = ctx.createLinearGradient(0, height - 44, 0, height - 74);
    botAo.addColorStop(0, 'rgba(4, 6, 9, 0.72)');
    botAo.addColorStop(1, 'rgba(4, 6, 9, 0)');
    ctx.fillStyle = botAo;
    ctx.fillRect(56, height - 74, width - 112, 30);

    // Drop shadows under flank metal platforms.
    ctx.fillStyle = 'rgba(3, 5, 8, 0.56)';
    ctx.fillRect(116, 186, 128, 184);
    ctx.fillRect(width - 228, 186, 128, 184);

    // Drop shadows under corner pillars.
    const pillars = [
      [132, 102],
      [width - 132, 102],
      [132, height - 102],
      [width - 132, height - 102]
    ];
    for (const [px, py] of pillars) {
      ctx.fillRect(px - 12, py - 10, 38, 38);
    }
  }

  function paintVignette(ctx, width, height) {
    const vig = ctx.createRadialGradient(
      width * 0.5,
      height * 0.5,
      width * 0.22,
      width * 0.5,
      height * 0.5,
      width * 0.65
    );
    vig.addColorStop(0, 'rgba(6, 8, 14, 0)');
    vig.addColorStop(0.65, `rgba(7, 9, 16, ${ambientOpacity * 0.55})`);
    vig.addColorStop(1, `rgba(4, 5, 10, ${ambientOpacity})`);
    ctx.fillStyle = vig;
    ctx.fillRect(0, 0, width, height);
  }

  function drawStamp(ctx, surfaces, key, size, inner, mid, cx, cy, drawSize, alpha) {
    const sprite = getOrPaintSurface(surfaces, key, size, size, (sCtx) =>
      paintGlowSprite(sCtx, size, inner, mid)
    );
    ctx.globalAlpha = alpha;
    if (sprite) {
      const half = drawSize * 0.5;
      ctx.drawImage(sprite, cx - half, cy - half, drawSize, drawSize);
      return;
    }
    const grad = ctx.createRadialGradient(cx, cy, 0, cx, cy, drawSize * 0.5);
    grad.addColorStop(0, inner);
    grad.addColorStop(0.45, mid);
    grad.addColorStop(1, 'rgba(0, 0, 0, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(cx - drawSize * 0.5, cy - drawSize * 0.5, drawSize, drawSize);
  }

  return function drawLighting({ ctx, config, surfaces, elapsedSeconds }) {
    const width = config.canvasWidth;
    const height = config.canvasHeight;
    const cx = width * 0.5;
    const cy = height * 0.5;

    if (enableShadows) {
      const shadowSurface = getOrPaintSurface(
        surfaces,
        'world:shadows-static',
        width,
        height,
        paintStaticShadows
      );
      if (shadowSurface) {
        ctx.drawImage(shadowSurface, 0, 0, width, height);
      } else {
        paintStaticShadows(ctx, width, height);
      }

      const vignetteSurface = getOrPaintSurface(
        surfaces,
        'world:lighting-vignette',
        width,
        height,
        paintVignette
      );
      if (vignetteSurface) {
        ctx.drawImage(vignetteSurface, 0, 0, width, height);
      } else {
        paintVignette(ctx, width, height);
      }
    }

    if (enableLights) {
      const pulse = 0.85 + 0.15 * Math.sin((elapsedSeconds ?? 0) * 2.1);
      ctx.globalCompositeOperation = 'lighter';

      // Central cyan turbine energy bloom.
      drawStamp(
        ctx,
        surfaces,
        'light:cyan',
        160,
        'rgba(44, 230, 255, 0.36)',
        'rgba(23, 107, 140, 0.14)',
        cx,
        cy,
        240 * pulse,
        glowIntensity
      );

      // Four blue-violet coil light pools.
      const coilX = 104;
      const coilY = 104 * 0.68;
      const coils = [
        [cx - coilX, cy - coilY],
        [cx + coilX, cy - coilY],
        [cx - coilX, cy + coilY],
        [cx + coilX, cy + coilY]
      ];
      for (const [lx, ly] of coils) {
        drawStamp(
          ctx,
          surfaces,
          'light:violet',
          128,
          'rgba(109, 92, 255, 0.42)',
          'rgba(58, 43, 122, 0.14)',
          lx,
          ly,
          125,
          glowIntensity * 0.9
        );
      }

      // Warm brass wall sconce highlights on the four corner pillars.
      const sconces = [
        [132, 102],
        [width - 132, 102],
        [132, height - 102],
        [width - 132, height - 102]
      ];
      for (const [sx, sy] of sconces) {
        drawStamp(
          ctx,
          surfaces,
          'light:brass',
          128,
          'rgba(212, 166, 100, 0.28)',
          'rgba(156, 90, 60, 0.09)',
          sx,
          sy,
          130,
          glowIntensity * 0.75
        );
      }
    }
  };
}

/**
 * Layer 6: Atmospheric effects (drifting industrial fog & pre-allocated dust/energy motes).
 */
export function createAtmosphereLayer(options = {}) {
  const width = options.width ?? 960;
  const height = options.height ?? 540;
  const fogOpacity = options.fogOpacity ?? 0.22;
  const fogSpeed = options.fogSpeed ?? 12;
  const particleCount = Math.min(options.particleCount ?? 32, 64);

  const rand = createSeededRandom(options.seed ?? 9021);
  // Pre-allocate particles once at creation time so draw() creates zero garbage.
  const particles = Array.from({ length: particleCount }, () => {
    const kindRoll = rand();
    return {
      x0: rand() * width,
      y0: rand() * height,
      vx: (rand() - 0.35) * 14,
      vy: -4 - rand() * 8,
      radius: 1 + rand() * 1.6,
      phase: rand() * Math.PI * 2,
      kind: kindRoll < 0.55 ? 'dust' : kindRoll < 0.82 ? 'cyan' : 'violet'
    };
  });

  function paintFogPuff(ctx, size) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(38, 56, 76, 0.42)');
    grad.addColorStop(0.55, 'rgba(24, 34, 48, 0.16)');
    grad.addColorStop(1, 'rgba(18, 24, 34, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  return function drawAtmosphere({ ctx, config, palette, surfaces, elapsedSeconds }) {
    const w = config.canvasWidth;
    const h = config.canvasHeight;
    const t = elapsedSeconds ?? 0;

    if (fogOpacity > 0) {
      const fogSprite = getOrPaintSurface(surfaces, 'fx:fog-puff', 256, 256, (sCtx) =>
        paintFogPuff(sCtx, 256)
      );
      ctx.globalAlpha = fogOpacity;

      for (let i = 0; i < 4; i += 1) {
        const span = w + 320;
        const fx = ((i * 280 + t * (fogSpeed + i * 3)) % span) - 160;
        const fy = 70 + i * 95 + Math.sin(t * 0.4 + i) * 12;
        if (fogSprite) {
          ctx.drawImage(fogSprite, fx - 140, fy - 90, 280, 180);
        }
      }
    }

    // Floating dust & cyan/violet dynamo motes computed deterministically from elapsed time.
    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      const px = (((p.x0 + p.vx * t) % w) + w) % w;
      const py = (((p.y0 + p.vy * t) % h) + h) % h;
      const twinkle = 0.25 + 0.35 * (0.5 + 0.5 * Math.sin(t * 2.4 + p.phase));

      ctx.globalAlpha = twinkle;
      if (p.kind === 'cyan') {
        ctx.fillStyle = palette.water.cyanGlow;
      } else if (p.kind === 'violet') {
        ctx.fillStyle = palette.energy.arcBright;
      } else {
        ctx.fillStyle = palette.ui.parchment;
      }

      ctx.beginPath();
      ctx.arc(px, py, p.radius, 0, Math.PI * 2);
      ctx.fill();
    }
  };
}

/**
 * Layer 7: Foreground details (overhead iron ceiling trusses along outer corners
 * and perimeter shadow framing that never obstruct the central playfield).
 */
export function createForegroundLayer(options = {}) {
  const cacheKey = options.cacheKey ?? 'world:foreground';

  function paint(ctx, width, height, palette) {
    // Overhead riveted iron diagonal corner girders.
    ctx.strokeStyle = '#0d1117';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(-10, 92);
    ctx.lineTo(106, -10);
    ctx.moveTo(width + 10, 92);
    ctx.lineTo(width - 106, -10);
    ctx.moveTo(-10, height - 92);
    ctx.lineTo(106, height + 10);
    ctx.moveTo(width + 10, height - 92);
    ctx.lineTo(width - 106, height + 10);
    ctx.stroke();

    ctx.strokeStyle = palette.metal.iron;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Subtle brass girder rivets in corners.
    const bolts = [
      [34, 46],
      [62, 20],
      [width - 34, 46],
      [width - 62, 20],
      [34, height - 46],
      [62, height - 20],
      [width - 34, height - 46],
      [width - 62, height - 20]
    ];
    ctx.fillStyle = palette.metal.brassDim;
    for (const [bx, by] of bolts) {
      ctx.beginPath();
      ctx.arc(bx, by, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return function drawForeground({ ctx, config, palette, surfaces }) {
    const width = config.canvasWidth;
    const height = config.canvasHeight;
    const cached = getOrPaintSurface(surfaces, cacheKey, width, height, (target) =>
      paint(target, width, height, palette)
    );
    if (cached) {
      ctx.drawImage(cached, 0, 0, width, height);
      return;
    }
    paint(ctx, width, height, palette);
  };
}
