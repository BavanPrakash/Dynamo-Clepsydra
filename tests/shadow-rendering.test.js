import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GAME_CONFIG,
  SHADOW_CONFIG,
  createCamera,
  createEventBus,
  createGame,
  createInputController
} from '../src/core/index.js';
import { createPlayer } from '../src/entities/index.js';
import {
  createMovementSystem,
  createShadowSystem
} from '../src/systems/index.js';
import {
  PALETTE,
  createCanvasRenderer,
  createInteractionHighlightLayer,
  createPlayerLayer,
  createRenderPipeline,
  createShadowLayer
} from '../src/ui/index.js';

function createMockCanvas(width = 960, height = 540) {
  const ops = [];
  const translates = [];
  const transforms = [];
  const arcs = [];
  const strokes = [];
  const noopGrad = () => ({ addColorStop() {} });

  const ctx = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    save() {
      ops.push('save');
    },
    restore() {
      ops.push('restore');
    },
    setTransform(...args) {
      transforms.push(args);
    },
    translate(tx, ty) {
      translates.push({ x: tx, y: ty });
      ops.push(['translate', tx, ty]);
    },
    rotate() {},
    clearRect() {},
    fillRect() {
      ops.push('fillRect');
    },
    strokeRect() {},
    drawImage() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    arc(x, y, radius) {
      arcs.push({ x, y, radius, fillStyle: ctx.fillStyle, strokeStyle: ctx.strokeStyle, alpha: ctx.globalAlpha });
    },
    ellipse() {
      ops.push('ellipse');
    },
    clip() {},
    fill() {
      ops.push('fill');
    },
    stroke() {
      ops.push('stroke');
      strokes.push({
        strokeStyle: ctx.strokeStyle,
        lineWidth: ctx.lineWidth,
        alpha: ctx.globalAlpha
      });
    },
    createRadialGradient: noopGrad,
    createLinearGradient: noopGrad
  };

  return {
    canvas: {
      width,
      height,
      getContext: (type) => (type === '2d' ? ctx : null)
    },
    ctx,
    ops,
    translates,
    transforms,
    arcs,
    strokes
  };
}

test('ShadowLayer renders nothing when shadow is inactive, disabled, or snapshots are missing', () => {
  const { canvas, ctx, ops, arcs } = createMockCanvas();
  const drawShadow = createShadowLayer();

  // Missing snapshots are handled safely without throwing.
  drawShadow({ ctx, state: null, palette: PALETTE, config: GAME_CONFIG, elapsedSeconds: 0 });
  drawShadow({ ctx, state: { systems: {} }, palette: PALETTE, config: GAME_CONFIG, elapsedSeconds: 0 });
  drawShadow({
    ctx,
    state: { systems: { shadow: { enabled: true, active: true, shadowPosition: null } } },
    palette: PALETTE,
    config: GAME_CONFIG,
    elapsedSeconds: 0
  });
  assert.equal(ops.length, 0);
  assert.equal(arcs.length, 0);

  // Inactive shadow does not render.
  drawShadow({
    ctx,
    palette: PALETTE,
    config: GAME_CONFIG,
    elapsedSeconds: 1,
    state: {
      systems: {
        shadow: { enabled: true, active: false, shadowPosition: { x: 480, y: 405 }, proximity: 0 }
      }
    }
  });
  assert.equal(ops.length, 0);

  // Disabled shadow does not render even if active flag were stale.
  drawShadow({
    ctx,
    palette: PALETTE,
    config: GAME_CONFIG,
    elapsedSeconds: 1,
    state: {
      systems: {
        shadow: { enabled: false, active: true, shadowPosition: { x: 480, y: 405 }, proximity: 0 }
      }
    }
  });
  assert.equal(ops.length, 0);

  // Also ensure CanvasRenderer with real pipeline renders nothing for inactive shadow.
  const renderer = createCanvasRenderer(canvas, { includeDefaultBackdrop: false });
  renderer.registerLayer('entities', drawShadow, { id: 'world-shadow', order: -5 });
  renderer.render({ systems: { shadow: { enabled: true, active: false, shadowPosition: { x: 100, y: 100 } } } }, 0);
  assert.equal(arcs.length, 0);
});

test('ShadowLayer renders in entities pass beneath player, uses world coords, respects camera, and never mutates state', () => {
  const { canvas, translates, transforms } = createMockCanvas();
  const drawOrder = [];
  const camera = createCamera({ viewportWidth: 960, viewportHeight: 540 });
  const pipeline = createRenderPipeline();

  const player = createPlayer({ x: 480, y: 405, speed: 200 });
  const events = createEventBus();
  const input = createInputController(GAME_CONFIG.inputBindings);
  const movement = createMovementSystem({ player, bounds: GAME_CONFIG.world.bounds });
  const shadowSystem = createShadowSystem({
    player,
    worldBounds: GAME_CONFIG.world.bounds,
    config: SHADOW_CONFIG,
    events
  });

  pipeline.register(
    'entities',
    (rc) => {
      drawOrder.push('highlight');
      createInteractionHighlightLayer()(rc);
    },
    { id: 'world-interaction-highlight', order: -10 }
  );
  pipeline.register(
    'entities',
    (rc) => {
      drawOrder.push('shadow');
      createShadowLayer()(rc);
    },
    { id: 'world-shadow', order: -5 }
  );
  pipeline.register(
    'entities',
    (rc) => {
      drawOrder.push('player');
      createPlayerLayer()(rc);
    },
    { id: 'world-player', order: 0 }
  );

  const renderer = createCanvasRenderer(canvas, {
    config: GAME_CONFIG,
    camera,
    pipeline,
    includeDefaultBackdrop: false
  });

  const game = createGame({
    config: GAME_CONFIG,
    events,
    input,
    systems: [movement, shadowSystem],
    renderer
  });

  game.init();
  game.start({ startLoop: false });

  // Move right past departure distance over 1.0s, then wait 2.5s -> active Shadow replays trail & position.
  input.handleKeyDown('KeyD', false);
  for (let i = 0; i < 4; i += 1) {
    game.step(0.25); // moves to x = 680 over 1.0s
  }
  input.handleKeyUp('KeyD');
  for (let i = 0; i < 10; i += 1) {
    game.step(0.25); // simTime = 3.5 -> shadow at x = 580, y = 405
  }

  const shadowSnap = shadowSystem.getSnapshot();
  assert.equal(shadowSnap.active, true);
  assert.ok(shadowSnap.trail.length > 0);
  for (const pt of shadowSnap.trail) {
    const replayTime = shadowSnap.simulationTime - shadowSnap.delaySeconds;
    assert.ok(pt.t >= replayTime - shadowSnap.trailWindowSeconds && pt.t <= replayTime);
  }

  // Pan camera and verify transform matrix updates while Shadow uses exact world coordinates and zero state mutates.
  camera.setBounds(null);
  camera.setPosition(600, 300);

  const stateBeforeRender = JSON.stringify(game.getState());
  translates.length = 0;
  transforms.length = 0;
  drawOrder.length = 0;

  renderer.render(game.getState(), 0);

  assert.equal(JSON.stringify(game.getState()), stateBeforeRender);
  assert.deepEqual(drawOrder, ['highlight', 'shadow', 'player']);

  // Entities pass setTransform applies camera.getWorldMatrix(1): tx = 480 - 600 = -120, ty = 270 - 300 = -30.
  assert.deepEqual(transforms[1], [1, 0, 0, 1, -120, -30]);
  // Shadow translated to world x=580 before player translated to world x=680.
  assert.equal(translates[0].x, shadowSnap.shadowPosition.x);
  assert.equal(translates[1].x, player.getPosition().x);

  game.destroy();
});

test('ShadowLayer scales warning feedback by proximity, clears warning at zero, and shows distinct caught state', () => {
  const { ctx, arcs, strokes } = createMockCanvas();
  const drawShadow = createShadowLayer();

  const renderFor = ({ proximity = 0, caught = false, trail = [] }) => {
    arcs.length = 0;
    strokes.length = 0;
    drawShadow({
      ctx,
      palette: PALETTE,
      config: GAME_CONFIG,
      elapsedSeconds: 4.0,
      state: {
        systems: {
          shadow: {
            enabled: true,
            active: true,
            caught,
            proximity,
            shadowPosition: { x: 400, y: 300 },
            facing: { x: 1, y: 0 },
            trail
          }
        }
      }
    });
  };

  // Normal state (proximity = 0): baseline shadow aura (radius 19), no extra warning ring strokes.
  renderFor({ proximity: 0, caught: false });
  assert.ok(arcs.some((a) => a.radius === 19));
  const baselineStrokes = strokes.length;

  // High proximity (0.8): expanded warning aura + warning stroke ring in warning copper.
  renderFor({ proximity: 0.8, caught: false });
  assert.ok(strokes.length > baselineStrokes);
  assert.ok(strokes.some((s) => s.strokeStyle === PALETTE.ui.warning));

  // Returning proximity to 0 restores baseline strokes without stale warning color.
  renderFor({ proximity: 0, caught: false });
  assert.equal(strokes.length, baselineStrokes);
  assert.equal(strokes.some((s) => s.strokeStyle === PALETTE.ui.warning), false);

  // Caught state: draws distinct warning & outer arc lock rings at radii 22 and 27.
  renderFor({ proximity: 1, caught: true, trail: [{ x: 380, y: 300, t: 3.5 }, { x: 395, y: 300, t: 3.8 }] });
  assert.ok(arcs.some((a) => a.radius === 22 && a.strokeStyle === PALETTE.ui.warning));
  assert.ok(arcs.some((a) => a.radius === 27 && a.strokeStyle === PALETTE.energy.arcBright));
});
