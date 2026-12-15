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
  PALETTE,
  PASS_SPACE,
  RENDER_PASSES,
  createCanvasRenderer,
  createRenderPipeline,
  registerIndustrialWorldLayers
} from '../src/ui/index.js';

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
