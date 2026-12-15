import {
  DEFAULT_WORLD_LAYOUT,
  attachLayoutAccessors,
  createWorldLayoutState,
  drawCachedWorldSurface
} from '../worldLayout.js';

function createSeededRandom(seed) {
  let state = seed >>> 0;
  return () => {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function getOrPaintSpriteSurface(surfaces, key, size, paintFn) {
  const surface = surfaces?.getOrCreate?.(key, size, size);
  const sCtx = surface?.getContext?.('2d');
  if (surface && sCtx) {
    if (!surface.__painted) {
      paintFn(sCtx, size, size);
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
  const ownsLayoutState = !options.layoutState;
  const hasFlatOverrides =
    options.enableShadows !== undefined ||
    options.enableLights !== undefined ||
    options.glowIntensity !== undefined ||
    options.ambientOpacity !== undefined;
  const initialLayout =
    options.layout ??
    (hasFlatOverrides
      ? {
          lighting: {
            enableShadows: options.enableShadows ?? DEFAULT_WORLD_LAYOUT.lighting.enableShadows,
            enableLights: options.enableLights ?? DEFAULT_WORLD_LAYOUT.lighting.enableLights,
            glowIntensity: options.glowIntensity ?? DEFAULT_WORLD_LAYOUT.lighting.glowIntensity,
            ambientOpacity: options.ambientOpacity ?? DEFAULT_WORLD_LAYOUT.lighting.ambientOpacity
          }
        }
      : DEFAULT_WORLD_LAYOUT);
  const layoutState = options.layoutState ?? createWorldLayoutState(initialLayout);

  function paintStaticShadows(ctx, layout) {
    const fb = layout.walkableBounds;
    const floorW = fb.maxX - fb.minX;

    // Wall perimeter ambient occlusion.
    const topAo = ctx.createLinearGradient(0, fb.minY, 0, fb.minY + 30);
    topAo.addColorStop(0, 'rgba(4, 6, 9, 0.72)');
    topAo.addColorStop(1, 'rgba(4, 6, 9, 0)');
    ctx.fillStyle = topAo;
    ctx.fillRect(fb.minX, fb.minY, floorW, 30);

    const botAo = ctx.createLinearGradient(0, fb.maxY, 0, fb.maxY - 30);
    botAo.addColorStop(0, 'rgba(4, 6, 9, 0.72)');
    botAo.addColorStop(1, 'rgba(4, 6, 9, 0)');
    ctx.fillStyle = botAo;
    ctx.fillRect(fb.minX, fb.maxY - 30, floorW, 30);

    // Drop shadows under flank metal platforms and stone pillars.
    ctx.fillStyle = 'rgba(3, 5, 8, 0.56)';
    const platformShadows = layout.lighting.platformShadows;
    for (let i = 0; i < platformShadows.length; i += 1) {
      const sh = platformShadows[i];
      ctx.fillRect(sh.x, sh.y, sh.width, sh.height);
    }

    const pillarShadows = layout.lighting.pillarShadows;
    for (let i = 0; i < pillarShadows.length; i += 1) {
      const sh = pillarShadows[i];
      ctx.fillRect(sh.x, sh.y, sh.width, sh.height);
    }
  }

  function paintVignette(ctx, layout) {
    const wb = layout.worldBounds;
    const width = wb.maxX - wb.minX;
    const height = wb.maxY - wb.minY;
    const cx = wb.minX + width * 0.5;
    const cy = wb.minY + height * 0.5;
    const ambientOpacity = layout.lighting.ambientOpacity;

    const vig = ctx.createRadialGradient(cx, cy, width * 0.22, cx, cy, width * 0.65);
    vig.addColorStop(0, 'rgba(6, 8, 14, 0)');
    vig.addColorStop(0.65, `rgba(7, 9, 16, ${ambientOpacity * 0.55})`);
    vig.addColorStop(1, `rgba(4, 5, 10, ${ambientOpacity})`);
    ctx.fillStyle = vig;
    ctx.fillRect(wb.minX, wb.minY, width, height);
  }

  function drawStamp(ctx, surfaces, key, size, inner, mid, cx, cy, drawSize, alpha) {
    const sprite = getOrPaintSpriteSurface(surfaces, key, size, (sCtx) =>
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

  function drawLighting({ ctx, surfaces, elapsedSeconds }) {
    const layout = layoutState.getLayout();
    const version = layoutState.getVersion();
    const lightCfg = layout.lighting;
    const wb = layout.worldBounds;
    const width = wb.maxX - wb.minX;
    const height = wb.maxY - wb.minY;

    if (lightCfg.enableShadows) {
      drawCachedWorldSurface(
        ctx,
        surfaces,
        'world:shadows-static',
        wb.minX,
        wb.minY,
        width,
        height,
        version,
        (target) => paintStaticShadows(target, layout)
      );

      drawCachedWorldSurface(
        ctx,
        surfaces,
        'world:lighting-vignette',
        wb.minX,
        wb.minY,
        width,
        height,
        version,
        (target) => paintVignette(target, layout)
      );
    }

    if (lightCfg.enableLights) {
      const pulse = 0.85 + 0.15 * Math.sin((elapsedSeconds ?? 0) * 2.1);
      const glowIntensity = lightCfg.glowIntensity;
      ctx.globalCompositeOperation = 'lighter';

      // Turbine energy blooms.
      for (let i = 0; i < lightCfg.turbineBlooms.length; i += 1) {
        const bloom = lightCfg.turbineBlooms[i];
        drawStamp(
          ctx,
          surfaces,
          'light:cyan',
          160,
          'rgba(44, 230, 255, 0.36)',
          'rgba(23, 107, 140, 0.14)',
          bloom.x,
          bloom.y,
          bloom.size * pulse,
          glowIntensity
        );
      }

      // Inductive blue-violet coil light pools.
      for (let i = 0; i < lightCfg.coilLights.length; i += 1) {
        const light = lightCfg.coilLights[i];
        drawStamp(
          ctx,
          surfaces,
          'light:violet',
          128,
          'rgba(109, 92, 255, 0.42)',
          'rgba(58, 43, 122, 0.14)',
          light.x,
          light.y,
          125,
          glowIntensity * 0.9
        );
      }

      // Warm brass wall sconce highlights on structural pillars.
      for (let i = 0; i < lightCfg.sconces.length; i += 1) {
        const sconce = lightCfg.sconces[i];
        drawStamp(
          ctx,
          surfaces,
          'light:brass',
          128,
          'rgba(212, 166, 100, 0.28)',
          'rgba(156, 90, 60, 0.09)',
          sconce.x,
          sconce.y,
          130,
          glowIntensity * 0.75
        );
      }
    }
  }

  return attachLayoutAccessors(drawLighting, layoutState, ownsLayoutState);
}

/**
 * Layer 6: Atmospheric effects (drifting industrial fog & pre-allocated dust/energy motes).
 */
export function createAtmosphereLayer(options = {}) {
  const ownsLayoutState = !options.layoutState;
  const hasFlatOverrides =
    options.fogOpacity !== undefined ||
    options.fogSpeed !== undefined ||
    options.particleCount !== undefined ||
    options.seed !== undefined ||
    options.width !== undefined ||
    options.height !== undefined;
  const initialLayout =
    options.layout ??
    (hasFlatOverrides
      ? {
          atmosphere: {
            fogOpacity: options.fogOpacity ?? DEFAULT_WORLD_LAYOUT.atmosphere.fogOpacity,
            fogSpeed: options.fogSpeed ?? DEFAULT_WORLD_LAYOUT.atmosphere.fogSpeed,
            particleCount: options.particleCount ?? DEFAULT_WORLD_LAYOUT.atmosphere.particleCount,
            seed: options.seed ?? DEFAULT_WORLD_LAYOUT.atmosphere.seed,
            bounds:
              options.width !== undefined || options.height !== undefined
                ? {
                    minX: 0,
                    minY: 0,
                    maxX: options.width ?? 960,
                    maxY: options.height ?? 540
                  }
                : DEFAULT_WORLD_LAYOUT.atmosphere.bounds
          }
        }
      : DEFAULT_WORLD_LAYOUT);
  const layoutState = options.layoutState ?? createWorldLayoutState(initialLayout);

  let builtSeed = null;
  let builtCount = -1;
  let particles = [];

  function ensureParticles(seed, count) {
    if (builtSeed === seed && builtCount === count) {
      return particles;
    }
    const rand = createSeededRandom(seed);
    particles = Array.from({ length: count }, () => {
      const kindRoll = rand();
      return {
        u0: rand(),
        v0: rand(),
        vx: (rand() - 0.35) * 14,
        vy: -4 - rand() * 8,
        radius: 1 + rand() * 1.6,
        phase: rand() * Math.PI * 2,
        kind: kindRoll < 0.55 ? 'dust' : kindRoll < 0.82 ? 'cyan' : 'violet'
      };
    });
    builtSeed = seed;
    builtCount = count;
    return particles;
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

  function drawAtmosphere({ ctx, palette, surfaces, elapsedSeconds }) {
    const layout = layoutState.getLayout();
    const atmo = layout.atmosphere;
    const bounds = atmo.bounds;
    const originX = bounds.minX;
    const originY = bounds.minY;
    const w = bounds.maxX - bounds.minX;
    const h = bounds.maxY - bounds.minY;
    const t = elapsedSeconds ?? 0;

    if (atmo.fogOpacity > 0) {
      const fogSprite = getOrPaintSpriteSurface(surfaces, 'fx:fog-puff', 256, (sCtx) =>
        paintFogPuff(sCtx, 256)
      );
      ctx.globalAlpha = atmo.fogOpacity;

      const span = w + 320;
      const spacingX = w === 960 ? 280 : w * 0.29;
      for (let i = 0; i < 4; i += 1) {
        const fx = originX + (((i * spacingX + t * (atmo.fogSpeed + i * 3)) % span) - 160);
        const baseY = h === 540 ? 70 + i * 95 : originY + (0.13 + i * 0.175) * h;
        const fy = baseY + Math.sin(t * 0.4 + i) * 12;
        if (fogSprite) {
          ctx.drawImage(fogSprite, fx - 140, fy - 90, 280, 180);
        }
      }
    }

    // Floating dust & cyan/violet dynamo motes wrapped inside level atmosphere bounds.
    const activeParticles = ensureParticles(atmo.seed, atmo.particleCount);
    for (let i = 0; i < activeParticles.length; i += 1) {
      const p = activeParticles[i];
      const px = originX + ((((p.u0 * w + p.vx * t) % w) + w) % w);
      const py = originY + ((((p.v0 * h + p.vy * t) % h) + h) % h);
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
  }

  return attachLayoutAccessors(drawAtmosphere, layoutState, ownsLayoutState);
}

/**
 * Layer 7: Foreground details (overhead iron ceiling trusses along outer corners
 * and perimeter shadow framing that never obstruct the central playfield).
 */
export function createForegroundLayer(options = {}) {
  const cacheKey = options.cacheKey ?? 'world:foreground';
  const ownsLayoutState = !options.layoutState;
  const layoutState = options.layoutState ?? createWorldLayoutState(options.layout);

  function paint(ctx, palette, layout) {
    const wb = layout.worldBounds;
    const minX = wb.minX;
    const minY = wb.minY;
    const maxX = wb.maxX;
    const maxY = wb.maxY;

    // Overhead riveted iron diagonal corner girders.
    ctx.strokeStyle = '#0d1117';
    ctx.lineWidth = 14;
    ctx.beginPath();
    ctx.moveTo(minX - 10, minY + 92);
    ctx.lineTo(minX + 106, minY - 10);
    ctx.moveTo(maxX + 10, minY + 92);
    ctx.lineTo(maxX - 106, minY - 10);
    ctx.moveTo(minX - 10, maxY - 92);
    ctx.lineTo(minX + 106, maxY + 10);
    ctx.moveTo(maxX + 10, maxY - 92);
    ctx.lineTo(maxX - 106, maxY + 10);
    ctx.stroke();

    ctx.strokeStyle = palette.metal.iron;
    ctx.lineWidth = 2;
    ctx.stroke();

    // Subtle brass girder rivets in corners.
    const bolts = [
      [minX + 34, minY + 46],
      [minX + 62, minY + 20],
      [maxX - 34, minY + 46],
      [maxX - 62, minY + 20],
      [minX + 34, maxY - 46],
      [minX + 62, maxY - 20],
      [maxX - 34, maxY - 46],
      [maxX - 62, maxY - 20]
    ];
    ctx.fillStyle = palette.metal.brassDim;
    for (const [bx, by] of bolts) {
      ctx.beginPath();
      ctx.arc(bx, by, 2.2, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  function drawForeground({ ctx, palette, surfaces }) {
    const layout = layoutState.getLayout();
    if (!layout.foreground.cornerTrusses) {
      return;
    }

    const wb = layout.worldBounds;
    const width = wb.maxX - wb.minX;
    const height = wb.maxY - wb.minY;
    drawCachedWorldSurface(
      ctx,
      surfaces,
      cacheKey,
      wb.minX,
      wb.minY,
      width,
      height,
      layoutState.getVersion(),
      (target) => paint(target, palette, layout)
    );
  }

  return attachLayoutAccessors(drawForeground, layoutState, ownsLayoutState);
}
