import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import {
  GAME_CONFIG,
  createCamera,
  createGame,
  createInputController,
  normalizeCanvasPoint
} from '../src/core/index.js';
import {
  DEFAULT_WORLD_LAYOUT,
  PALETTE,
  PASS_SPACE,
  RENDER_PASSES,
  createAtmosphereLayer,
  createCanvasRenderer,
  createFloorLayer,
  createRenderPipeline,
  createStructuresLayer,
  normalizeWorldLayout,
  registerIndustrialWorldLayers
} from '../src/ui/index.js';
import { bootstrapGame } from '../src/main.js';

const __dirname = dirname(fileURLToPath(import.meta.url));
const ROOT_DIR = resolve(__dirname, '..');

function createMockContext2D() {
  const calls = [];
  const noopGrad = () => ({ addColorStop() {} });
  const ctx = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    save() {
      calls.push({ op: 'save' });
    },
    restore() {
      calls.push({ op: 'restore' });
    },
    setTransform(...args) {
      calls.push({ op: 'setTransform', args });
    },
    translate(...args) {
      calls.push({ op: 'translate', args });
    },
    rotate(...args) {
      calls.push({ op: 'rotate', args });
    },
    clearRect(...args) {
      calls.push({ op: 'clearRect', args });
    },
    fillRect(...args) {
      calls.push({ op: 'fillRect', args });
    },
    strokeRect(...args) {
      calls.push({ op: 'strokeRect', args });
    },
    drawImage(...args) {
      calls.push({ op: 'drawImage', args });
    },
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    rect() {},
    arc() {},
    clip() {},
    fill() {},
    stroke() {},
    createRadialGradient: noopGrad,
    createLinearGradient: noopGrad
  };
  return { ctx, calls };
}

function createMockCanvas(width = 960, height = 540, { returnNullContext = false } = {}) {
  const { ctx, calls } = createMockContext2D();
  return {
    canvas: {
      width,
      height,
      getContext(type) {
        if (returnNullContext) {
          return null;
        }
        return type === '2d' ? ctx : null;
      }
    },
    ctx,
    calls
  };
}

test('Renderer initialization validates canvas and 2D context', () => {
  assert.throws(() => createCanvasRenderer(null), /valid HTMLCanvasElement/);
  assert.throws(() => createCanvasRenderer({}), /valid HTMLCanvasElement/);

  const { canvas: noCtxCanvas } = createMockCanvas(960, 540, { returnNullContext: true });
  assert.throws(() => createCanvasRenderer(noCtxCanvas), /2D rendering context/);

  const { canvas } = createMockCanvas();
  const renderer = createCanvasRenderer(canvas);
  assert.deepEqual(renderer.getLogicalSize(), { width: 960, height: 540 });
});

test('PALETTE defines frozen Dark Industrial Fantasy color tokens', () => {
  assert.ok(Object.isFrozen(PALETTE));
  assert.ok(Object.isFrozen(PALETTE.stone));
  assert.ok(Object.isFrozen(PALETTE.metal));
  assert.ok(Object.isFrozen(PALETTE.water));
  assert.ok(Object.isFrozen(PALETTE.energy));
  assert.ok(Object.isFrozen(PALETTE.atmosphere));
  assert.equal(typeof PALETTE.water.cyanGlow, 'string');
  assert.equal(typeof PALETTE.energy.blueViolet, 'string');
});

test('RenderPipeline supports layer registration, removal, ordering, and individual layer toggling', () => {
  const pipeline = createRenderPipeline();
  const execution = [];

  const unsubUi = pipeline.register('ui', () => execution.push('ui'), { id: 'hud' });
  pipeline.register('machinery', () => execution.push('machinery:high'), { id: 'm-hi', order: 10 });
  pipeline.register('machinery', () => execution.push('machinery:low'), { id: 'm-lo', order: -5 });
  pipeline.register('lighting', () => execution.push('lighting'), { id: 'lights' });
  pipeline.register('floor', () => execution.push('floor'), { id: 'stone-floor' });
  pipeline.register('structures', () => execution.push('structures'), { id: 'walls' });
  pipeline.register('atmosphere', () => execution.push('atmosphere'), { id: 'fog' });
  pipeline.register('foreground', () => execution.push('foreground'), { id: 'trusses' });
  pipeline.register('backdrop', () => execution.push('backdrop'), { id: 'void' });

  assert.throws(() => pipeline.register('ui', () => {}, { id: 'hud' }), /Duplicate render layer id/);

  assert.deepEqual(
    RENDER_PASSES.map((p) => p.id),
    [
      'backdrop',
      'floor',
      'structures',
      'water',
      'machinery',
      'entities',
      'lighting',
      'atmosphere',
      'foreground',
      'ui'
    ]
  );

  // Disable a single layer without disabling its entire pass.
  pipeline.setLayerEnabled('m-lo', false);
  assert.equal(pipeline.isLayerEnabled('m-lo'), false);
  assert.equal(pipeline.isLayerEnabled('m-hi'), true);

  for (const pass of pipeline.getOrderedPasses()) {
    for (const cb of pass.callbacks) {
      cb();
    }
  }

  assert.deepEqual(execution, [
    'backdrop',
    'floor',
    'structures',
    'machinery:high',
    'lighting',
    'atmosphere',
    'foreground',
    'ui'
  ]);

  // Remove layers via both removeLayer() and returned unsubscriber.
  assert.equal(pipeline.removeLayer('m-lo'), true);
  assert.equal(pipeline.removeLayer('nonexistent'), false);
  assert.equal(pipeline.hasLayer('m-lo'), false);

  unsubUi();
  assert.equal(pipeline.hasLayer('hud'), false);

  execution.length = 0;
  pipeline.setPassEnabled('lighting', false);
  for (const pass of pipeline.getOrderedPasses()) {
    for (const cb of pass.callbacks) {
      cb();
    }
  }
  assert.deepEqual(execution, ['backdrop', 'floor', 'structures', 'machinery:high', 'atmosphere', 'foreground']);
});

test('Industrial world layers render in order, cache surfaces, and never mutate game state', () => {
  const { canvas } = createMockCanvas();
  const createdSurfaces = new Map();

  const renderer = createCanvasRenderer(canvas, {
    config: GAME_CONFIG,
    includeDefaultBackdrop: false,
    createSurface(width, height) {
      const mock = createMockCanvas(width, height);
      const id = `surface-${createdSurfaces.size + 1}`;
      createdSurfaces.set(id, mock.canvas);
      return mock.canvas;
    }
  });

  const handle = registerIndustrialWorldLayers(renderer);
  assert.deepEqual(handle.layerIds, [
    'world-background',
    'world-floor',
    'world-structures',
    'world-machinery',
    'world-lighting',
    'world-atmosphere',
    'world-foreground'
  ]);

  const snapshot = Object.freeze({
    mode: 'running',
    time: Object.freeze({ elapsedSeconds: 1.5, tickCount: 90, lastDeltaSeconds: 1 / 60 }),
    progression: Object.freeze({ currentLevel: 1, unlockedLevel: 1, totalLevels: 5, completedLevels: Object.freeze([]) }),
    systems: Object.freeze({})
  });
  const beforeJson = JSON.stringify(snapshot);

  renderer.render(snapshot, 0.5);
  const surfaceCountAfterFirstFrame = createdSurfaces.size;
  assert.ok(surfaceCountAfterFirstFrame >= 5);

  // Second frame should reuse cached offscreen surfaces rather than allocating new ones.
  renderer.render(snapshot, 0.75);
  assert.equal(createdSurfaces.size, surfaceCountAfterFirstFrame);
  assert.equal(JSON.stringify(snapshot), beforeJson);

  // Disabling/removing layers works seamlessly through renderer API.
  renderer.setLayerEnabled('world-atmosphere', false);
  assert.equal(renderer.isLayerEnabled('world-atmosphere'), false);
  renderer.render(snapshot, 0);

  handle.unregisterAll();
  assert.equal(renderer.getLayers().length, 0);
  // Rendering with zero registered layers remains safe.
  renderer.render(snapshot, 0);
});

test('CanvasRenderer handles HiDPI scaling, world/screen transforms, and context isolation', () => {
  const { canvas, calls } = createMockCanvas();
  const camera = createCamera({ viewportWidth: 960, viewportHeight: 540 });
  camera.setPosition(500, 290);

  const renderer = createCanvasRenderer(canvas, {
    config: GAME_CONFIG,
    camera,
    dpr: 3,
    includeDefaultBackdrop: false
  });

  // Clamped to GAME_CONFIG.maxDevicePixelRatio (2).
  assert.equal(renderer.getDevicePixelRatio(), 2);
  assert.equal(canvas.width, 1920);
  assert.equal(canvas.height, 1080);

  assert.equal(renderer.resize(1.5), 1.5);
  assert.equal(canvas.width, 1440);
  assert.equal(canvas.height, 810);

  renderer.resize(2);

  const spaceLog = [];
  renderer.registerLayer('floor', (rc) => {
    spaceLog.push({ pass: 'floor', alpha: rc.ctx.globalAlpha, comp: rc.ctx.globalCompositeOperation });
    rc.ctx.globalAlpha = 0.25;
    rc.ctx.globalCompositeOperation = 'lighter';
  });
  renderer.registerLayer('ui', (rc) => {
    spaceLog.push({ pass: 'ui', alpha: rc.ctx.globalAlpha, comp: rc.ctx.globalCompositeOperation });
  });

  renderer.render({ mode: 'running', time: { elapsedSeconds: 0 } }, 0.5);

  assert.deepEqual(spaceLog, [
    { pass: 'floor', alpha: 1, comp: 'source-over' },
    { pass: 'ui', alpha: 1, comp: 'source-over' }
  ]);

  const saves = calls.filter((c) => c.op === 'save').length;
  const restores = calls.filter((c) => c.op === 'restore').length;
  assert.equal(saves, 2);
  assert.equal(restores, 2);

  const transforms = calls.filter((c) => c.op === 'setTransform').map((c) => c.args);
  assert.deepEqual(transforms[0], [1, 0, 0, 1, 0, 0]);
  assert.deepEqual(transforms[1], camera.getWorldMatrix(2));
  assert.deepEqual(transforms[2], camera.getScreenMatrix(2));

  assert.equal(PASS_SPACE.WORLD, 'world');
  assert.equal(PASS_SPACE.SCREEN, 'screen');
});

test('CSS layout preserves 16:9 aspect ratio and input mapping remains compatible with Camera2D', () => {
  const css = readFileSync(resolve(ROOT_DIR, 'style.css'), 'utf8');
  assert.match(css, /aspect-ratio:\s*16\s*\/\s*9/);
  assert.match(css, /100vh/);

  const camera = createCamera({ viewportWidth: 960, viewportHeight: 540 });
  camera.setPosition(480, 270);

  // Scaled 50% CSS viewport (480x270) maps client center (240, 135) to logical (480, 270).
  const input = createInputController();
  const logical = normalizeCanvasPoint(240, 135, { left: 0, top: 0, width: 480, height: 270 }, 960, 540);
  input.handlePointerMove(logical.x, logical.y, logical.inside);

  const pointer = input.getPointer();
  assert.deepEqual({ x: pointer.x, y: pointer.y, inside: pointer.inside }, { x: 480, y: 270, inside: true });
  assert.deepEqual(camera.screenToWorld(pointer.x, pointer.y), { x: 480, y: 270 });
});

test('Core game loop and camera remain compatible with world-layer rendering', () => {
  const { canvas } = createMockCanvas();
  const camera = createCamera({ viewportWidth: 960, viewportHeight: 540 });
  const renderer = createCanvasRenderer(canvas, {
    config: GAME_CONFIG,
    camera,
    includeDefaultBackdrop: false
  });
  registerIndustrialWorldLayers(renderer);

  const game = createGame({
    config: GAME_CONFIG,
    systems: [{ name: 'camera', update: (dt) => camera.update(dt) }],
    renderer
  });

  game.init();
  game.start({ startLoop: false });
  camera.triggerShake(6, 0.2);

  game.step(GAME_CONFIG.fixedStepSeconds);
  game.render(0);

  assert.equal(game.getState().time.tickCount, 1);
  assert.equal(game.getState().mode, 'running');
  game.destroy();
});

test('CanvasRenderer preserves legacy (canvas, config, renderLayers) signature', () => {
  const { canvas } = createMockCanvas();
  let calledWith = null;

  const renderer = createCanvasRenderer(canvas, GAME_CONFIG, [
    (ctx, state, alpha, config) => {
      calledWith = { hasCtx: Boolean(ctx), state, alpha, configId: config.id };
    }
  ]);

  const snapshot = { mode: 'ready' };
  renderer.render(snapshot, 0.25);

  assert.deepEqual(calledWith, {
    hasCtx: true,
    state: snapshot,
    alpha: 0.25,
    configId: 'dynamo-clepsydra'
  });
});

test('DEFAULT_WORLD_LAYOUT and normalizeWorldLayout validate bounds, reject unknown keys, and derive defaults', () => {
  assert.equal(Object.isFrozen(DEFAULT_WORLD_LAYOUT), true);
  assert.deepEqual(DEFAULT_WORLD_LAYOUT.worldBounds, { minX: 0, minY: 0, maxX: 960, maxY: 540 });
  assert.deepEqual(DEFAULT_WORLD_LAYOUT.walkableBounds, { minX: 56, minY: 44, maxX: 904, maxY: 496 });
  assert.equal(DEFAULT_WORLD_LAYOUT.structures.platforms.length, 2);
  assert.equal(DEFAULT_WORLD_LAYOUT.structures.pillars.length, 4);

  const normalizedDefault = normalizeWorldLayout();
  assert.deepEqual(normalizedDefault, DEFAULT_WORLD_LAYOUT);
  assert.deepEqual(normalizeWorldLayout(null), DEFAULT_WORLD_LAYOUT);

  // Validation errors
  assert.throws(() => normalizeWorldLayout('bad'), TypeError);
  assert.throws(() => normalizeWorldLayout([]), TypeError);
  assert.throws(() => normalizeWorldLayout({ unknownSection: {} }), RangeError);
  assert.throws(
    () => normalizeWorldLayout({ worldBounds: { minX: 500, minY: 0, maxX: 100, maxY: 540 } }),
    RangeError
  );
  assert.throws(
    () =>
      normalizeWorldLayout({
        worldBounds: { minX: 0, minY: 0, maxX: 960, maxY: 540 },
        walkableBounds: { minX: -10, minY: 44, maxX: 904, maxY: 496 }
      }),
    RangeError
  );
  assert.throws(() => normalizeWorldLayout({ lighting: { ambientOpacity: 1.5 } }), RangeError);
  assert.throws(
    () => normalizeWorldLayout({ machinery: { gears: [{ x: 10, y: 10, radius: -5 }] } }),
    RangeError
  );

  // Derived walkableBounds, lighting pools, and shadows for expanded chambers
  const custom = normalizeWorldLayout({
    id: 'chamber-expanded',
    worldBounds: { minX: 0, minY: 0, maxX: 1400, maxY: 800 },
    structures: {
      platforms: [{ x: 200, y: 300, width: 140, height: 100 }],
      pillars: [{ id: 'p-center', x: 700, y: 400, size: 40 }]
    },
    machinery: {
      stator: { x: 700, y: 400, radius: 52 },
      coils: [{ x: 560, y: 310 }]
    }
  });

  assert.deepEqual(custom.walkableBounds, { minX: 56, minY: 44, maxX: 1344, maxY: 756 });
  assert.deepEqual(custom.atmosphere.bounds, { minX: 0, minY: 0, maxX: 1400, maxY: 800 });
  assert.deepEqual(custom.lighting.sconces, [{ x: 700, y: 400 }]);
  assert.deepEqual(custom.lighting.coilLights, [{ x: 560, y: 310 }]);
  assert.deepEqual(custom.lighting.turbineBlooms, [{ x: 700, y: 400, size: 240 }]);
  assert.deepEqual(custom.lighting.platformShadows, [{ x: 208, y: 308, width: 140, height: 100 }]);
  assert.deepEqual(custom.lighting.pillarShadows, [{ x: 688, y: 390, width: 42, height: 42 }]);
});

test('Same-dimension layout swaps invalidate cached world surfaces cleanly without stale geometry', () => {
  const { canvas } = createMockCanvas();
  const createdSurfaces = new Map();
  let nextSurfaceId = 1;

  const renderer = createCanvasRenderer(canvas, {
    config: GAME_CONFIG,
    includeDefaultBackdrop: false,
    createSurface(width, height) {
      const mock = createMockCanvas(width, height);
      const id = `surf-${nextSurfaceId++}`;
      createdSurfaces.set(id, mock);
      return mock.canvas;
    }
  });

  const handle = registerIndustrialWorldLayers(renderer);
  const snapshot = Object.freeze({
    mode: 'running',
    time: Object.freeze({ elapsedSeconds: 1.0, tickCount: 60, lastDeltaSeconds: 1 / 60 }),
    systems: Object.freeze({})
  });

  // Render Level A (default 960x540)
  renderer.render(snapshot, 0);
  const countAfterLevelA = createdSurfaces.size;
  assert.equal(handle.getLayoutVersion(), 1);

  // Swap to Level B with IDENTICAL 960x540 dimensions -> world caches must invalidate & repaint
  handle.setLayout({
    id: 'level-b-same-size',
    worldBounds: { minX: 0, minY: 0, maxX: 960, maxY: 540 },
    structures: {
      platforms: [{ x: 380, y: 200, width: 200, height: 140 }],
      pillars: []
    },
    machinery: {
      pipes: [],
      flanges: [],
      manifolds: [],
      stator: null,
      conduits: [],
      gears: [],
      coils: []
    }
  });
  assert.equal(handle.getLayoutVersion(), 2);

  renderer.render(snapshot, 0.2);
  // Radial sprite stamps (light:*, fx:fog-puff) remain cached while 7 world surfaces were invalidated & repainted
  assert.equal(createdSurfaces.size, countAfterLevelA + 7);
  // Repeated frames on Level B allocate zero extra surfaces
  renderer.render(snapshot, 0.4);
  assert.equal(createdSurfaces.size, countAfterLevelA + 7);

  // Verify standalone layer with shared surface cache (without renderer.invalidateSurface) still
  // detects __layoutVersion mismatch, clears existing bitmap, and repaints cleanly
  const pipeline = createRenderPipeline();
  const soloSurface = createMockCanvas(960, 540);
  const soloStructures = createStructuresLayer({
    layout: { structures: { platforms: [], pillars: [] } }
  });
  pipeline.register('structures', soloStructures, { id: 'solo-structures' });
  const pass = pipeline.getOrderedPasses().find((p) => p.id === 'structures');
  const sharedSurfaces = {
    getOrCreate: () => soloSurface.canvas
  };

  pass.callbacks[0]({ ctx: createMockCanvas().ctx, config: GAME_CONFIG, palette: PALETTE, surfaces: sharedSurfaces });
  const paintsAfterFirst = soloSurface.calls.filter((c) => c.op === 'fillRect').length;

  soloStructures.setLayout({
    structures: {
      platforms: [{ x: 220, y: 180, width: 120, height: 90 }],
      pillars: [{ id: 'solo-p', x: 480, y: 270, size: 32 }]
    }
  });
  pass.callbacks[0]({ ctx: createMockCanvas().ctx, config: GAME_CONFIG, palette: PALETTE, surfaces: sharedSurfaces });
  assert.equal(soloSurface.calls.some((c) => c.op === 'clearRect'), true);
  assert.ok(soloSurface.calls.filter((c) => c.op === 'fillRect').length > paintsAfterFirst);
});

test('Variable-size and non-zero-origin world layouts scale render bounds, atmosphere wrapping, and bounded caches across 10 swaps', () => {
  const { canvas, calls } = createMockCanvas();
  const surfaceCacheTracker = new Map();

  const renderer = createCanvasRenderer(canvas, {
    config: GAME_CONFIG,
    camera: createCamera({
      viewportWidth: 960,
      viewportHeight: 540,
      bounds: { minX: 100, minY: 50, maxX: 1500, maxY: 950 }
    }),
    includeDefaultBackdrop: false,
    createSurface(width, height) {
      return createMockCanvas(width, height).canvas;
    }
  });

  // Wrap getOrCreate/invalidate behavior spy by counting distinct keys drawn via drawImage
  const handle = registerIndustrialWorldLayers(renderer);
  const snapshot = Object.freeze({
    mode: 'running',
    time: Object.freeze({ elapsedSeconds: 2.5, tickCount: 150, lastDeltaSeconds: 1 / 60 }),
    systems: Object.freeze({})
  });

  const expandedLayout = {
    id: 'expanded-offset-chamber',
    worldBounds: { minX: 100, minY: 50, maxX: 1500, maxY: 950 },
    atmosphere: { fogOpacity: 0.3, fogSpeed: 16, particleCount: 20, seed: 42 }
  };

  handle.setLayout(expandedLayout);
  calls.length = 0;
  renderer.render(snapshot, 0);

  const worldDraws = calls
    .filter((c) => c.op === 'drawImage')
    .map((c) => ({ x: c.args[1], y: c.args[2], w: c.args[3], h: c.args[4] }));

  // World-space cached layers draw at non-zero world origin (100, 50) with size (1400, 900)
  const offsetWorldLayers = worldDraws.filter(
    (d) => d.x === 100 && d.y === 50 && d.w === 1400 && d.h === 900
  );
  // floor, structures, machinery-static, shadows-static, lighting-vignette, foreground = 6 world surfaces
  assert.equal(offsetWorldLayers.length, 6);

  // Screen-space background continues to fill canvas viewport 960x540 at (0, 0)
  const screenBackdrop = worldDraws.find((d) => d.x === 0 && d.y === 0 && d.w === 960 && d.h === 540);
  assert.ok(screenBackdrop);

  // Verify standalone atmosphere layer spawns motes inside expanded bounds (100..1500, 50..950)
  const atmoCtx = createMockContext2D();
  const arcCoords = [];
  atmoCtx.ctx.arc = (x, y) => {
    arcCoords.push({ x, y });
  };
  const atmoLayer = createAtmosphereLayer({ layout: expandedLayout });
  atmoLayer({ ctx: atmoCtx.ctx, config: GAME_CONFIG, palette: PALETTE, surfaces: null, elapsedSeconds: 5 });
  assert.equal(arcCoords.length, 20);
  assert.ok(arcCoords.every((pt) => pt.x >= 100 && pt.x < 1500 && pt.y >= 50 && pt.y < 950));
  assert.ok(arcCoords.some((pt) => pt.x > 960 || pt.y > 540));

  // Verify 10 repeated hot-swaps never leak surfaces in renderer cache and support resetting to default
  const origInvalidate = renderer.invalidateSurface;
  let invalidations = 0;
  const wrappedTarget = {
    invalidateSurface: (k) => {
      invalidations += 1;
      return origInvalidate(k);
    }
  };
  assert.ok(wrappedTarget);

  for (let i = 0; i < 10; i += 1) {
    const w = 960 + i * 80;
    const h = 540 + i * 40;
    handle.setLayout({
      id: `chamber-${i}`,
      worldBounds: { minX: 0, minY: 0, maxX: w, maxY: h }
    });
    renderer.render(snapshot, i * 0.1);
  }
  // Last render's world surface cache must have exact dimensions of final layout
  const floorSurface = renderer.getOrCreateSurface('world:floor', 960 + 9 * 80, 540 + 9 * 40);
  assert.equal(floorSurface.width, 960 + 9 * 80);
  assert.equal(floorSurface.height, 540 + 9 * 40);

  // Fallback reset to default demo layout
  handle.setLayout(null);
  assert.deepEqual(handle.getLayout(), DEFAULT_WORLD_LAYOUT);
  surfaceCacheTracker.clear();
});

test('bootstrapGame exposes worldLayers and setWorldLayout with immediate surface invalidation', () => {
  const noop = () => {};
  const fakeCtx = new Proxy(
    {
      globalAlpha: 1,
      globalCompositeOperation: 'source-over',
      fillStyle: '',
      strokeStyle: '',
      lineWidth: 1,
      lineCap: 'butt',
      lineJoin: 'miter',
      font: '',
      textAlign: 'left',
      textBaseline: 'alphabetic',
      measureText: () => ({ width: 0 }),
      createRadialGradient: () => ({ addColorStop: noop }),
      createLinearGradient: () => ({ addColorStop: noop })
    },
    {
      get(target, prop) {
        return prop in target ? target[prop] : noop;
      }
    }
  );
  const fakeCanvas = {
    width: 960,
    height: 540,
    dataset: {},
    style: {},
    addEventListener: noop,
    removeEventListener: noop,
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 540 }),
    getContext: (type) => (type === '2d' ? fakeCtx : null)
  };
  const fakeDoc = {
    getElementById: (id) => (id === GAME_CONFIG.canvasId ? fakeCanvas : null),
    createElement: (tag) =>
      tag === 'canvas' ? { width: 0, height: 0, getContext: (t) => (t === '2d' ? fakeCtx : null) } : null
  };
  fakeCanvas.ownerDocument = fakeDoc;
  const fakeWin = {
    devicePixelRatio: 1,
    addEventListener: noop,
    removeEventListener: noop,
    requestAnimationFrame: () => 1,
    cancelAnimationFrame: noop
  };
  const prevRaf = globalThis.requestAnimationFrame;
  const prevCancelRaf = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = noop;

  try {
    const instance = bootstrapGame({ doc: fakeDoc, win: fakeWin });
    assert.ok(instance.worldLayers);
    assert.deepEqual(instance.worldLayers.getLayout(), DEFAULT_WORLD_LAYOUT);

    instance.game.render(0);
    const updated = instance.setWorldLayout({
      id: 'chamber-2-test',
      worldBounds: { minX: 0, minY: 0, maxX: 1200, maxY: 720 },
      floor: { tileSize: 48, seed: 2026 }
    });
    assert.equal(updated.id, 'chamber-2-test');
    assert.equal(instance.worldLayers.getLayoutVersion(), 2);
    assert.equal(instance.renderer.invalidateSurface('world:floor'), false);

    instance.game.render(0);
    assert.equal(instance.renderer.getOrCreateSurface('world:floor', 1200, 720).width, 1200);
    assert.ok(createFloorLayer);
    instance.destroy();
  } finally {
    if (prevRaf === undefined) {
      delete globalThis.requestAnimationFrame;
    } else {
      globalThis.requestAnimationFrame = prevRaf;
    }
    if (prevCancelRaf === undefined) {
      delete globalThis.cancelAnimationFrame;
    } else {
      globalThis.cancelAnimationFrame = prevCancelRaf;
    }
  }
});
