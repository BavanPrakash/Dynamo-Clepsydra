import test from 'node:test';
import assert from 'node:assert/strict';

import { GAME_CONFIG, createCamera } from '../src/core/index.js';
import {
  PALETTE,
  PASS_SPACE,
  RENDER_PASSES,
  createCanvasRenderer,
  createRenderPipeline
} from '../src/ui/index.js';

function createMockContext2D() {
  const calls = [];
  const ctx = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    save() {
      calls.push({ op: 'save' });
    },
    restore() {
      calls.push({ op: 'restore' });
    },
    setTransform(...args) {
      calls.push({ op: 'setTransform', args });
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
    createRadialGradient() {
      return { addColorStop() {} };
    }
  };
  return { ctx, calls };
}

function createMockCanvas(width = 960, height = 540) {
  const { ctx, calls } = createMockContext2D();
  return {
    canvas: {
      width,
      height,
      getContext(type) {
        return type === '2d' ? ctx : null;
      }
    },
    ctx,
    calls
  };
}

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

test('Camera2D converts world/screen coordinates, clamps bounds, and decays shake', () => {
  const camera = createCamera({
    viewportWidth: 960,
    viewportHeight: 540,
    bounds: { minX: 0, minY: 0, maxX: 1920, maxY: 1080 },
    random: () => 1
  });

  camera.setZoom(2);
  camera.setPosition(100, 50);
  // Clamped to half-viewport (240, 135) at 2x zoom inside [0..1920, 0..1080].
  assert.deepEqual(
    { x: camera.getState().x, y: camera.getState().y },
    { x: 240, y: 135 }
  );

  const screenPt = camera.worldToScreen(300, 180);
  const roundTrip = camera.screenToWorld(screenPt.x, screenPt.y);
  assert.ok(Math.abs(roundTrip.x - 300) < 1e-9);
  assert.ok(Math.abs(roundTrip.y - 180) < 1e-9);

  camera.triggerShake(10, 0.2);
  camera.update(0.1);
  assert.ok(Math.abs(camera.getState().shakeOffsetX - 5) < 1e-9);

  camera.update(0.15);
  assert.equal(camera.getState().shakeOffsetX, 0);
  assert.equal(camera.getState().shakeOffsetY, 0);
});

test('RenderPipeline preserves canonical pass order, within-pass priority, and pass toggling', () => {
  const pipeline = createRenderPipeline();
  const execution = [];

  pipeline.register('ui', () => execution.push('ui'));
  pipeline.register('water', () => execution.push('water:high'), { order: 10 });
  const unregisterLow = pipeline.register('water', () => execution.push('water:low'), { order: -5 });
  pipeline.register('lighting', () => execution.push('lighting'));
  pipeline.register('environment', () => execution.push('environment'));

  const passIds = RENDER_PASSES.map((p) => p.id);
  assert.deepEqual(passIds, [
    'backdrop',
    'environment',
    'water',
    'machinery',
    'entities',
    'fx',
    'lighting',
    'ui'
  ]);

  pipeline.setPassEnabled('lighting', false);
  for (const pass of pipeline.getOrderedPasses()) {
    for (const cb of pass.callbacks) {
      cb();
    }
  }

  assert.deepEqual(execution, ['environment', 'water:low', 'water:high', 'ui']);

  execution.length = 0;
  unregisterLow();
  pipeline.setPassEnabled('lighting', true);
  for (const pass of pipeline.getOrderedPasses()) {
    for (const cb of pass.callbacks) {
      cb();
    }
  }
  assert.deepEqual(execution, ['environment', 'water:high', 'lighting', 'ui']);
});

test('CanvasRenderer applies clamped DPR, world/screen transforms, save/restore isolation, and surface caching', () => {
  const { canvas, ctx, calls } = createMockCanvas();
  let surfaceCreations = 0;

  const camera = createCamera({ viewportWidth: 960, viewportHeight: 540 });
  camera.setPosition(500, 290);

  const renderer = createCanvasRenderer(canvas, {
    config: GAME_CONFIG,
    camera,
    dpr: 3,
    includeDefaultBackdrop: false,
    createSurface(width, height) {
      surfaceCreations += 1;
      const mock = createMockCanvas(width, height);
      return mock.canvas;
    }
  });

  // Clamped to GAME_CONFIG.maxDevicePixelRatio (2).
  assert.equal(renderer.getDevicePixelRatio(), 2);
  assert.equal(canvas.width, 1920);
  assert.equal(canvas.height, 1080);

  const s1 = renderer.getOrCreateSurface('stone-layer', 960, 540);
  const s2 = renderer.getOrCreateSurface('stone-layer', 960, 540);
  assert.equal(s1, s2);
  assert.equal(surfaceCreations, 1);

  renderer.invalidateSurface('stone-layer');
  renderer.getOrCreateSurface('stone-layer', 960, 540);
  assert.equal(surfaceCreations, 2);

  const spaceLog = [];
  const pipeline = renderer.getPipeline();

  pipeline.register('environment', (rc) => {
    spaceLog.push({ pass: 'environment', alpha: rc.ctx.globalAlpha, comp: rc.ctx.globalCompositeOperation });
    rc.ctx.globalAlpha = 0.25;
    rc.ctx.globalCompositeOperation = 'lighter';
  });
  pipeline.register('ui', (rc) => {
    spaceLog.push({ pass: 'ui', alpha: rc.ctx.globalAlpha, comp: rc.ctx.globalCompositeOperation });
  });

  renderer.render({ mode: 'running' }, 0.5);

  // Verify isolation reset alpha and composite operation between passes.
  assert.deepEqual(spaceLog, [
    { pass: 'environment', alpha: 1, comp: 'source-over' },
    { pass: 'ui', alpha: 1, comp: 'source-over' }
  ]);

  const saves = calls.filter((c) => c.op === 'save').length;
  const restores = calls.filter((c) => c.op === 'restore').length;
  assert.equal(saves, 2);
  assert.equal(restores, 2);

  const transforms = calls.filter((c) => c.op === 'setTransform').map((c) => c.args);
  // First setTransform clears at identity, second is world matrix, third is screen matrix.
  assert.deepEqual(transforms[0], [1, 0, 0, 1, 0, 0]);
  assert.deepEqual(transforms[1], camera.getWorldMatrix(2));
  assert.deepEqual(transforms[2], camera.getScreenMatrix(2));

  assert.equal(PASS_SPACE.WORLD, 'world');
  assert.equal(PASS_SPACE.SCREEN, 'screen');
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
