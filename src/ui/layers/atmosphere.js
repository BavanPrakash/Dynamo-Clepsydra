import { DEFAULT_WORLD_LAYOUT, normalizeWorldLayout } from '../worldLayout.js';

function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function createLayoutAccessor(options = {}) {
  if (typeof options.getLayout === 'function') {
    return options.getLayout;
  }
  const staticLayout = options.layout ? normalizeWorldLayout(options.layout) : DEFAULT_WORLD_LAYOUT;
  return () => ({ layout: staticLayout, version: 0 });
}

function getOrPaintSurface(surfaces, key, width, height, version, paintFn, originX = 0, originY = 0) {
  const surface = surfaces?.getOrCreate?.(key, width, height);
  const sCtx = surface?.getContext?.('2d');
  if (surface && sCtx) {
    if (!surface.__painted || surface.__layoutVersion !== version) {
      sCtx.clearRect?.(0, 0, width, height);
      sCtx.save?.();
      if (originX !== 0 || originY !== 0) {
        sCtx.translate?.(-originX, -originY);
      }
      paintFn(sCtx, width, height);
      sCtx.restore?.();
      surface.__painted = true;
      surface.__layoutVersion = version;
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
  const getLayout = createLayoutAccessor(options);

  function paintStaticShadows(ctx, layout) {
    const walk = layout.walkableBounds;
    const floorW = walk.maxX - walk.minX;

    // Wall perimeter ambient occlusion.
    const topAo = ctx.createLinearGradient(0, walk.minY, 0, walk.minY + 30);
    topAo.addColorStop(0, 'rgba(4, 6, 9, 0.72)');
    topAo.addColorStop(1, 'rgba(4, 6, 9, 0)');
    ctx.fillStyle = topAo;
    ctx.fillRect(walk.minX, walk.minY, floorW, 30);

    const botAo = ctx.createLinearGradient(0, walk.maxY, 0, walk.maxY - 30);
    botAo.addColorStop(0, 'rgba(4, 6, 9, 0.72)');
    botAo.addColorStop(1, 'rgba(4, 6, 9, 0)');
    ctx.fillStyle = botAo;
    ctx.fillRect(walk.minX, walk.maxY - 30, floorW, 30);

    // Drop shadows under flank metal platforms and pillars.
    ctx.fillStyle = 'rgba(3, 5, 8, 0.56)';
    const platformShadows = layout.lighting.platformShadows;
    for (let i = 0; i < platformShadows.length; i += 1) {
      const s = platformShadows[i];
      ctx.fillRect(s.x, s.y, s.width, s.height);
    }

    const pillarShadows = layout.lighting.pillarShadows;
    for (let i = 0; i < pillarShadows.length; i += 1) {
      const s = pillarShadows[i];
      ctx.fillRect(s.x, s.y, s.width, s.height);
    }
  }

  function paintVignette(ctx, wb, width, height, ambientOpacity) {
    const cx = wb.minX + width * 0.5;
    const cy = wb.minY + height * 0.5;
    const vig = ctx.createRadialGradient(cx, cy, width * 0.22, cx, cy, width * 0.65);
    vig.addColorStop(0, 'rgba(6, 8, 14, 0)');
    vig.addColorStop(0.65, `rgba(7, 9, 16, ${ambientOpacity * 0.55})`);
    vig.addColorStop(1, `rgba(4, 5, 10, ${ambientOpacity})`);
    ctx.fillStyle = vig;
    ctx.fillRect(wb.minX, wb.minY, width, height);
  }

  function drawStamp(ctx, surfaces, key, size, inner, mid, cx, cy, drawSize, alpha) {
    const sprite = getOrPaintSurface(surfaces, key, size, size, 0, (sCtx) =>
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

  return function drawLighting({ ctx, surfaces, elapsedSeconds }) {
    const { layout, version } = getLayout();
    const wb = layout.worldBounds;
    const width = wb.maxX - wb.minX;
    const height = wb.maxY - wb.minY;
    const enableShadows = options.enableShadows ?? layout.lighting.enableShadows;
    const enableLights = options.enableLights ?? layout.lighting.enableLights;
    const glowIntensity = options.glowIntensity ?? layout.lighting.glowIntensity;
    const ambientOpacity = options.ambientOpacity ?? layout.lighting.ambientOpacity;

    if (enableShadows) {
      const shadowSurface = getOrPaintSurface(
        surfaces,
        'world:shadows-static',
        width,
        height,
        version,
        (target) => paintStaticShadows(target, layout),
        wb.minX,
        wb.minY
      );
      if (shadowSurface) {
        ctx.drawImage(shadowSurface, wb.minX, wb.minY, width, height);
      } else {
        paintStaticShadows(ctx, layout);
      }

      const vignetteSurface = getOrPaintSurface(
        surfaces,
        'world:lighting-vignette',
        width,
        height,
        version,
        (target) => paintVignette(target, wb, width, height, ambientOpacity),
        wb.minX,
        wb.minY
      );
      if (vignetteSurface) {
        ctx.drawImage(vignetteSurface, wb.minX, wb.minY, width, height);
      } else {
        paintVignette(ctx, wb, width, height, ambientOpacity);
      }
    }

    if (enableLights) {
      const pulse = 0.85 + 0.15 * Math.sin((elapsedSeconds ?? 0) * 2.1);
      ctx.globalCompositeOperation = 'lighter';

      const turbineBloom = layout.lighting.turbineBloom;
      if (turbineBloom) {
        drawStamp(
          ctx,
          surfaces,
          'light:cyan',
          160,
          'rgba(44, 230, 255, 0.36)',
          'rgba(23, 107, 140, 0.14)',
          turbineBloom.x,
          turbineBloom.y,
          turbineBloom.size * pulse,
          glowIntensity
        );
      }

      const coilLights = layout.lighting.coilLights;
      for (let i = 0; i < coilLights.length; i += 1) {
        const light = coilLights[i];
        drawStamp(
          ctx,
          surfaces,
          'light:violet',
          128,
          'rgba(109, 92, 255, 0.42)',
          'rgba(58, 43, 122, 0.14)',
          light.x,
          light.y,
          light.size,
          glowIntensity * 0.9
        );
      }

      const sconces = layout.lighting.sconces;
      for (let i = 0; i < sconces.length; i += 1) {
        const sconce = sconces[i];
        drawStamp(
          ctx,
          surfaces,
          'light:brass',
          128,
          'rgba(212, 166, 100, 0.28)',
          'rgba(156, 90, 60, 0.09)',
          sconce.x,
          sconce.y,
          sconce.size,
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
  const getLayout = createLayoutAccessor(options);
  let particles = [];
  let cachedParticleVersion = -1;
  let cachedWidth = -1;
  let cachedHeight = -1;

  function ensureParticles(width, height, seed, count, version) {
    if (
      cachedParticleVersion === version &&
      cachedWidth === width &&
      cachedHeight === height
    ) {
      return;
    }
    const rand = createSeededRandom(seed);
    particles = Array.from({ length: count }, () => {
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
    cachedParticleVersion = version;
    cachedWidth = width;
    cachedHeight = height;
  }

  function paintFogPuff(ctx, size) {
    const half = size * 0.5;
    const grad = ctx.createRadialGradient(half, half, 0, half, half, half);
    grad.addColorStop(0, 'rgba(38, 56, 76, 0.42)');
    grad.addColorStop(0.55, 'rgba(24, 34, 48, 0.16)');
    grad.addColorStop(1, 'rgba(18, 24, 34, 0)');
    ctx.fillStyle = grad;
    ctx.fillRect(0, 0, size, size);
  }

  return function drawAtmosphere({ ctx, palette, surfaces, elapsedSeconds }) {
    const { layout, version } = getLayout();
    const wb = layout.worldBounds;
    const w = options.width ?? wb.maxX - wb.minX;
    const h = options.height ?? wb.maxY - wb.minY;
    const originX = options.width !== undefined ? 0 : wb.minX;
    const originY = options.height !== undefined ? 0 : wb.minY;
    const fogOpacity = options.fogOpacity ?? layout.atmosphere.fogOpacity;
    const fogSpeed = options.fogSpeed ?? layout.atmosphere.fogSpeed;
    const particleCount = Math.min(options.particleCount ?? layout.atmosphere.particleCount, 64);
    const seed = options.seed ?? layout.atmosphere.seed;
    const t = elapsedSeconds ?? 0;

    ensureParticles(w, h, seed, particleCount, version);

    if (fogOpacity > 0) {
      const fogSprite = getOrPaintSurface(surfaces, 'fx:fog-puff', 256, 256, 0, (sCtx) =>
        paintFogPuff(sCtx, 256)
      );
      ctx.globalAlpha = fogOpacity;

      const bandCount = Math.max(4, Math.ceil(h / 120));
      for (let i = 0; i < bandCount; i += 1) {
        const span = w + 320;
        const fx = originX + (((i * 280 + t * (fogSpeed + i * 3)) % span) + span) % span - 160;
        const fy = originY + 70 + (i / bandCount) * (h - 140) + Math.sin(t * 0.4 + i) * 12;
        if (fogSprite) {
          ctx.drawImage(fogSprite, fx - 140, fy - 90, 280, 180);
        }
      }
    }

    // Floating dust & cyan/violet dynamo motes computed deterministically from elapsed time.
    for (let i = 0; i < particles.length; i += 1) {
      const p = particles[i];
      const px = originX + ((((p.x0 + p.vx * t) % w) + w) % w);
      const py = originY + ((((p.y0 + p.vy * t) % h) + h) % h);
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
  const getLayout = createLayoutAccessor(options);

  function paint(ctx, wb, palette) {
    const left = wb.minX;
    const top = wb.minY;
    const right = wb.maxX;
    const bottom = wb.maxY;

    // Overhead riveted iron diagonal corner girders.
    ctx.strokeStyle = '#0d1117';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(left - 10, top + 92);
    ctx.lineTo(left + 106, top - 10);
    ctx.moveTo(right + 10, top + 92);
    ctx.lineTo(right - 106, top - 10);
    ctx.moveTo(left - 10, bottom - 92);
    ctx.lineTo(left + 106, bottom + 10);
    ctx.moveTo(right + 10, bottom - 92);
    ctx.lineTo(right - 106, bottom + 10);
    ctx.stroke();

    ctx.strokeStyle = palette.metal.iron;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Subtle brass girder rivets in corners.
    const bolts = [
      [left + 34, top + 46],
      [left + 62, top + 20],
      [right - 34, top + 46],
      [right - 62, top + 20],
      [left + 34, bottom - 46],
      [left + 62, bottom - 20],
      [right - 34, bottom - 46],
      [right - 62, bottom - 20]
    ];
    ctx.fillStyle = palette.metal.brassDim;
    for (const [bx, by] of bolts) {
      ctx.beginPath();
      ctx.arc(bx, by, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  return function drawForeground({ ctx, palette, surfaces }) {
    const { layout, version } = getLayout();
    if (!layout.foreground.cornerTrusses) {
      return;
    }
    const wb = layout.worldBounds;
    const width = wb.maxX - wb.minX;
    const height = wb.maxY - wb.minY;
    const cached = getOrPaintSurface(
      surfaces,
      cacheKey,
      width,
      height,
      version,
      (target) => paint(target, wb, palette),
      wb.minX,
      wb.minY
    );
    if (cached) {
      ctx.drawImage(cached, wb.minX, wb.minY, width, height);
      return;
    }
    paint(ctx, wb, palette);
  };
}
