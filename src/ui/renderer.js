import { createCamera } from '../core/camera.js';
import { GAME_CONFIG } from '../core/config.js';
import { PALETTE } from './palette.js';
import { PASS_SPACE, createRenderPipeline } from './pipeline.js';

function clampDpr(dpr, maxDpr) {
  const numeric = typeof dpr === 'number' && Number.isFinite(dpr) ? dpr : 1;
  return Math.max(1, Math.min(numeric, maxDpr));
}

function createDefaultSurfaceFactory(canvas) {
  return (width, height) => {
    if (typeof globalThis.OffscreenCanvas === 'function') {
      return new globalThis.OffscreenCanvas(width, height);
    }
    const doc = canvas.ownerDocument ?? globalThis.document;
    if (doc && typeof doc.createElement === 'function') {
      const surface = doc.createElement('canvas');
      surface.width = width;
      surface.height = height;
      return surface;
    }
    return null;
  };
}

function drawFallbackBackdrop(ctx, width, height) {
  const gradient = ctx.createRadialGradient(
    width * 0.5,
    height * 0.45,
    width * 0.08,
    width * 0.5,
    height * 0.5,
    width * 0.72
  );
  gradient.addColorStop(0, PALETTE.stone.charcoal);
  gradient.addColorStop(1, PALETTE.stone.abyss);

  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, width, height);

  ctx.strokeStyle = PALETTE.ui.ironBorder;
  ctx.lineWidth = 1;
  ctx.strokeRect(10.5, 10.5, width - 21, height - 21);

  ctx.strokeStyle = PALETTE.ui.frameBorder;
  ctx.strokeRect(16.5, 16.5, width - 33, height - 33);
}

function parseRendererArgs(optionsOrConfig, legacyRenderLayers) {
  const isLegacyConfig =
    optionsOrConfig &&
    typeof optionsOrConfig === 'object' &&
    'canvasWidth' in optionsOrConfig &&
    !('config' in optionsOrConfig);

  if (isLegacyConfig) {
    return {
      config: optionsOrConfig,
      renderLayers: legacyRenderLayers
    };
  }

  return {
    ...(optionsOrConfig ?? {}),
    renderLayers: optionsOrConfig?.renderLayers ?? legacyRenderLayers
  };
}

/**
 * DPR-aware HTML5 Canvas 2D rendering engine with ordered world/screen passes,
 * camera transforms, render-state isolation, and offscreen surface caching.
 */
export function createCanvasRenderer(canvas, optionsOrConfig = {}, legacyRenderLayers = []) {
  if (!canvas || typeof canvas.getContext !== 'function') {
    throw new TypeError('createCanvasRenderer requires a valid HTMLCanvasElement.');
  }

  const ctx = canvas.getContext('2d');
  if (!ctx) {
    throw new Error('Failed to acquire 2D rendering context from canvas.');
  }

  const options = parseRendererArgs(optionsOrConfig, legacyRenderLayers);
  const config = options.config ?? GAME_CONFIG;
  const logicalWidth = config.canvasWidth ?? GAME_CONFIG.canvasWidth;
  const logicalHeight = config.canvasHeight ?? GAME_CONFIG.canvasHeight;
  const maxDpr = config.maxDevicePixelRatio ?? GAME_CONFIG.maxDevicePixelRatio ?? 2;

  const camera =
    options.camera ??
    createCamera({
      viewportWidth: logicalWidth,
      viewportHeight: logicalHeight
    });
  const pipeline = options.pipeline ?? createRenderPipeline();
  const surfaceFactory = options.createSurface ?? createDefaultSurfaceFactory(canvas);
  const surfaceCache = new Map();

  let effectiveDpr = 1;

  function applyResolution(nextDpr) {
    effectiveDpr = clampDpr(nextDpr, maxDpr);
    canvas.width = Math.round(logicalWidth * effectiveDpr);
    canvas.height = Math.round(logicalHeight * effectiveDpr);
    return effectiveDpr;
  }

  applyResolution(options.dpr ?? globalThis.window?.devicePixelRatio ?? 1);

  const surfaces = Object.freeze({
    getOrCreate(key, width = logicalWidth, height = logicalHeight) {
      const existing = surfaceCache.get(key);
      if (existing && existing.width === width && existing.height === height) {
        return existing;
      }

      const created = surfaceFactory(width, height);
      if (created) {
        surfaceCache.set(key, created);
      }
      return created;
    },
    invalidate(key) {
      return surfaceCache.delete(key);
    },
    clear() {
      surfaceCache.clear();
    }
  });

  if (options.includeDefaultBackdrop !== false && !pipeline.hasLayer('default-backdrop')) {
    pipeline.register(
      'backdrop',
      ({ ctx: targetCtx }) => {
        const cached = surfaces.getOrCreate('__backdrop', logicalWidth, logicalHeight);
        const cachedCtx = cached?.getContext?.('2d');
        if (cached && cachedCtx) {
          if (!cached.__rendered) {
            drawFallbackBackdrop(cachedCtx, logicalWidth, logicalHeight);
            cached.__rendered = true;
          }
          targetCtx.drawImage(cached, 0, 0, logicalWidth, logicalHeight);
          return;
        }
        drawFallbackBackdrop(targetCtx, logicalWidth, logicalHeight);
      },
      { id: 'default-backdrop', order: -100 }
    );
  }

  for (const legacyLayer of options.renderLayers ?? []) {
    if (typeof legacyLayer === 'function') {
      pipeline.register('ui', (rc) => legacyLayer(rc.ctx, rc.state, rc.alpha, rc.config));
    }
  }

  // Reusable frame context object avoids allocating a fresh object on every render().
  const frameContext = {
    ctx,
    state: null,
    alpha: 0,
    elapsedSeconds: 0,
    camera,
    palette: PALETTE,
    config,
    surfaces
  };

  function clear() {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  function render(stateSnapshot, alpha = 0) {
    clear();

    const baseElapsed = stateSnapshot?.time?.elapsedSeconds ?? 0;
    const stepSeconds = config.fixedStepSeconds ?? GAME_CONFIG.fixedStepSeconds;
    frameContext.state = stateSnapshot;
    frameContext.alpha = alpha;
    frameContext.elapsedSeconds = baseElapsed + alpha * stepSeconds;

    const passes = pipeline.getOrderedPasses();
    for (let i = 0; i < passes.length; i += 1) {
      const pass = passes[i];
      if (!pass.enabled || pass.callbacks.length === 0) {
        continue;
      }

      const matrix =
        pass.space === PASS_SPACE.WORLD
          ? camera.getWorldMatrix(effectiveDpr)
          : camera.getScreenMatrix(effectiveDpr);

      const callbacks = pass.callbacks;
      for (let j = 0; j < callbacks.length; j += 1) {
        ctx.save();
        try {
          ctx.globalAlpha = 1;
          ctx.globalCompositeOperation = 'source-over';
          ctx.setTransform(matrix[0], matrix[1], matrix[2], matrix[3], matrix[4], matrix[5]);
          callbacks[j](frameContext);
        } finally {
          ctx.restore();
        }
      }
    }
  }

  return Object.freeze({
    clear,
    render,
    resize: applyResolution,
    registerLayer: pipeline.register,
    removeLayer: pipeline.removeLayer,
    setLayerEnabled: pipeline.setLayerEnabled,
    isLayerEnabled: pipeline.isLayerEnabled,
    hasLayer: pipeline.hasLayer,
    getLayers: pipeline.getLayers,
    getContext: () => ctx,
    getCamera: () => camera,
    getPipeline: () => pipeline,
    getDevicePixelRatio: () => effectiveDpr,
    getLogicalSize: () => Object.freeze({ width: logicalWidth, height: logicalHeight }),
    getOrCreateSurface: surfaces.getOrCreate,
    invalidateSurface: surfaces.invalidate,
    clearSurfaces: surfaces.clear
  });
}
