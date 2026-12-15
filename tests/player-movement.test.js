import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GAME_CONFIG,
  GAME_MODES,
  bindBrowserInput,
  createCamera,
  createGame,
  createInputController
} from '../src/core/index.js';
import { createPlayer } from '../src/entities/index.js';
import {
  createCameraFollowSystem,
  createMovementSystem,
  rectsOverlap,
  resolveAxisSeparatedMove
} from '../src/systems/index.js';
import {
  createCanvasRenderer,
  createPlayerLayer,
  registerIndustrialWorldLayers
} from '../src/ui/index.js';

function createMockContext2D() {
  const ops = [];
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
    setTransform() {},
    translate(...args) {
      ops.push(['translate', ...args]);
    },
    rotate(...args) {
      ops.push(['rotate', ...args]);
    },
    clearRect() {},
    fillRect() {
      ops.push('fillRect');
    },
    strokeRect() {
      ops.push('strokeRect');
    },
    drawImage() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    rect() {},
    arc() {},
    ellipse() {
      ops.push('ellipse');
    },
    clip() {},
    fill() {
      ops.push('fill');
    },
    stroke() {
      ops.push('stroke');
    },
    createRadialGradient: noopGrad,
    createLinearGradient: noopGrad
  };
  return { ctx, ops };
}

function createMockCanvas(width = 960, height = 540) {
  const { ctx, ops } = createMockContext2D();
  return {
    canvas: {
      width,
      height,
      getContext(type) {
        return type === '2d' ? ctx : null;
      }
    },
    ctx,
    ops
  };
}

function createMovementHarness({
  x = 300,
  y = 250,
  speed = 200,
  obstacles = [],
  bounds = GAME_CONFIG.world.bounds,
  cameraBounds = GAME_CONFIG.cameraFollow.worldBounds,
  smoothing = 0
} = {}) {
  const input = createInputController();
  const player = createPlayer({ x, y, speed });
  const camera = createCamera({ viewportWidth: 960, viewportHeight: 540 });
  const movement = createMovementSystem({ player, obstacles, bounds });
  const cameraFollow = createCameraFollowSystem({
    camera,
    target: player,
    config: { enabled: true, smoothing, worldBounds: cameraBounds }
  });
  const game = createGame({
    config: GAME_CONFIG,
    input,
    systems: [movement, cameraFollow]
  });

  game.init();
  game.start({ startLoop: false });

  return { game, input, player, camera, movement, cameraFollow };
}

test('Player entity initializes with default config and safe bounds/state accessors', () => {
  const player = createPlayer();
  assert.deepEqual(player.getPosition(), {
    x: GAME_CONFIG.player.spawnX,
    y: GAME_CONFIG.player.spawnY
  });
  assert.deepEqual(player.getDimensions(), {
    width: GAME_CONFIG.player.width,
    height: GAME_CONFIG.player.height
  });
  assert.equal(player.getSpeed(), GAME_CONFIG.player.speed);
  assert.deepEqual(player.getVelocity(), { vx: 0, vy: 0 });
  assert.equal(player.isMoving(), false);

  const bounds = player.getBounds();
  assert.equal(bounds.width, GAME_CONFIG.player.width);
  assert.equal(bounds.height, GAME_CONFIG.player.height);
  assert.equal(bounds.left, GAME_CONFIG.player.spawnX - GAME_CONFIG.player.width * 0.5);

  assert.throws(() => createPlayer({ width: 0 }), /positive/);
  assert.throws(() => createPlayer({ speed: -10 }), /non-negative/);
});

test('Four-directional WASD and Arrow key controls move the player using delta time', () => {
  const { game, input, player } = createMovementHarness({ x: 300, y: 250, speed: 200 });
  const dt = 0.05; // 10px per step at 200 px/s

  // Move Up (W)
  input.handleKeyDown('KeyW');
  game.step(dt);
  assert.deepEqual(player.getPosition(), { x: 300, y: 240 });
  input.handleKeyUp('KeyW');

  // Move Down (ArrowDown)
  input.handleKeyDown('ArrowDown');
  game.step(dt);
  assert.deepEqual(player.getPosition(), { x: 300, y: 250 });
  input.handleKeyUp('ArrowDown');

  // Move Left (ArrowLeft)
  input.handleKeyDown('ArrowLeft');
  game.step(dt);
  assert.deepEqual(player.getPosition(), { x: 290, y: 250 });
  input.handleKeyUp('ArrowLeft');

  // Move Right (D)
  input.handleKeyDown('KeyD');
  game.step(dt);
  assert.deepEqual(player.getPosition(), { x: 300, y: 250 });
  input.handleKeyUp('KeyD');

  // Half delta time moves half the distance.
  input.handleKeyDown('ArrowUp');
  game.step(dt * 0.5);
  assert.deepEqual(player.getPosition(), { x: 300, y: 245 });
  game.destroy();
});

test('Simultaneous opposite keys cancel and diagonal movement is normalized', () => {
  const { game, input, player } = createMovementHarness({ x: 400, y: 300, speed: 200 });
  const dt = 0.1;

  // Opposing horizontal keys cancel cleanly.
  input.handleKeyDown('KeyA');
  input.handleKeyDown('KeyD');
  game.step(dt);
  assert.deepEqual(player.getPosition(), { x: 400, y: 300 });
  assert.equal(player.isMoving(), false);
  input.handleKeyUp('KeyA');

  // D + W diagonal movement has total speed equal to 200 (not 200 * sqrt(2)).
  input.handleKeyDown('KeyW');
  game.step(dt);
  const pos = player.getPosition();
  const dx = pos.x - 400;
  const dy = pos.y - 300;
  const expectedStep = 200 * dt * Math.SQRT1_2;

  assert.ok(Math.abs(dx - expectedStep) < 1e-9);
  assert.ok(Math.abs(dy + expectedStep) < 1e-9);
  assert.ok(Math.abs(Math.hypot(dx, dy) - 200 * dt) < 1e-9);
  assert.ok(Math.abs(Math.hypot(player.getVelocity().vx, player.getVelocity().vy) - 200) < 1e-9);
  game.destroy();
});

test('AABB collision blocks horizontal and vertical penetration and supports wall sliding', () => {
  const pillar = { id: 'pillar', x: 350, y: 240, width: 40, height: 80 };
  const { game, input, player } = createMovementHarness({
    x: 330,
    y: 260,
    speed: 200,
    obstacles: [pillar]
  });

  // Player half-width = 12 -> flush left edge is 350 - 12 = 338.
  input.handleKeyDown('KeyD');
  game.step(0.1); // Attempts x = 350, collides horizontally.
  assert.equal(player.getPosition().x, 338);
  assert.equal(player.getVelocity().vx, 0);

  // Diagonal D + W while against left face of pillar slides smoothly upward along Y.
  input.handleKeyDown('KeyW');
  game.step(0.1);
  const posAfterSlide = player.getPosition();
  assert.equal(posAfterSlide.x, 338);
  assert.ok(posAfterSlide.y < 260);
  assert.equal(rectsOverlap(player.getBounds(), pillar), false);
  input.handleKeyUp('KeyD');
  input.handleKeyUp('KeyW');

  // Vertical collision from above: move above pillar and press S.
  player.setPosition(370, 220);
  input.handleKeyDown('KeyS');
  game.step(0.1);
  assert.equal(player.getPosition().y, 240 - 12); // 228 flush on top.
  assert.equal(player.getVelocity().vy, 0);

  // Pure axis-separated resolver keeps entity clear on fast steps too.
  const swept = resolveAxisSeparatedMove({
    x: 330,
    y: 260,
    width: 24,
    height: 24,
    dx: 100,
    dy: -20,
    obstacles: [pillar]
  });
  assert.equal(swept.x, 338);
  assert.equal(swept.y, 240);
  assert.equal(swept.collidedX, true);
  assert.equal(swept.collidedY, false);
  game.destroy();
});

test('Player cannot leave valid world boundaries on any side', () => {
  const bounds = { minX: 56, minY: 44, maxX: 904, maxY: 496 };
  const { game, input, player } = createMovementHarness({ x: 75, y: 65, speed: 500, bounds });

  input.handleKeyDown('KeyA');
  input.handleKeyDown('KeyW');
  game.step(0.2);
  assert.deepEqual(player.getPosition(), { x: 68, y: 56 }); // 56 + 12, 44 + 12
  input.handleKeyUp('KeyA');
  input.handleKeyUp('KeyW');

  player.setPosition(885, 475);
  input.handleKeyDown('KeyD');
  input.handleKeyDown('KeyS');
  game.step(0.2);
  assert.deepEqual(player.getPosition(), { x: 892, y: 484 }); // 904 - 12, 496 - 12
  game.destroy();
});

test('Input release, browser blur focus loss, and pause stop player movement', () => {
  const listeners = new Map();
  const mockWindow = {
    document: { hidden: false, addEventListener: () => {}, removeEventListener: () => {} },
    addEventListener(type, fn) {
      listeners.set(type, fn);
    },
    removeEventListener(type) {
      listeners.delete(type);
    }
  };
  const mockCanvas = {
    getBoundingClientRect: () => ({ left: 0, top: 0, width: 960, height: 540 }),
    addEventListener() {},
    removeEventListener() {}
  };

  const { game, input, player } = createMovementHarness({ x: 400, y: 300, speed: 200 });
  const unbind = bindBrowserInput({ targetWindow: mockWindow, canvas: mockCanvas, controller: input });

  // Key down then key up stops movement on subsequent step.
  input.handleKeyDown('KeyD');
  game.step(0.05);
  assert.equal(player.getPosition().x, 410);

  input.handleKeyUp('KeyD');
  game.step(0.05);
  assert.equal(player.getPosition().x, 410);
  assert.equal(player.isMoving(), false);

  // Browser blur clears stuck keys immediately.
  input.handleKeyDown('KeyD');
  listeners.get('blur')();
  game.step(0.05);
  assert.equal(player.getPosition().x, 410);
  assert.equal(input.isActionDown('moveRight'), false);

  // Pausing prevents movement even if key input is injected while paused.
  game.pause();
  assert.equal(game.getState().mode, GAME_MODES.PAUSED);
  input.handleKeyDown('KeyD');
  game.step(0.05);
  assert.equal(player.getPosition().x, 410);

  unbind();
  game.destroy();
});

test('Camera-follow tracks player inside expanded worlds and maps world-to-screen coordinates', () => {
  const { game, input, player, camera } = createMovementHarness({
    x: 600,
    y: 400,
    speed: 200,
    bounds: { minX: 0, minY: 0, maxX: 1920, maxY: 1080 },
    cameraBounds: { minX: 0, minY: 0, maxX: 1920, maxY: 1080 },
    smoothing: 0
  });

  // Camera snapped to player at (600, 400) -> player appears at screen center (480, 270).
  assert.deepEqual(camera.worldToScreen(player.getPosition().x, player.getPosition().y), {
    x: 480,
    y: 270
  });

  input.handleKeyDown('KeyD');
  game.step(0.1); // Player moves to x = 620, camera follows to x = 620.
  assert.equal(player.getPosition().x, 620);
  assert.equal(camera.getState().x, 620);
  assert.deepEqual(camera.worldToScreen(player.getPosition().x, player.getPosition().y), {
    x: 480,
    y: 270
  });

  // Camera clamps at world edge while player continues toward wall.
  player.setPosition(1850, 400);
  game.step(0.016);
  assert.equal(camera.getState().x, 1920 - 480);
  const screenPos = camera.worldToScreen(player.getPosition().x, player.getPosition().y);
  assert.ok(screenPos.x > 480);
  game.destroy();
});

test('Player rendering integrates with RenderPipeline and CanvasRenderer without mutating state', () => {
  const { canvas, ops } = createMockCanvas();
  const camera = createCamera({ viewportWidth: 960, viewportHeight: 540 });
  const player = createPlayer();
  const movement = createMovementSystem({ player });
  const cameraFollow = createCameraFollowSystem({ camera, target: player });

  const renderer = createCanvasRenderer(canvas, {
    config: GAME_CONFIG,
    camera,
    includeDefaultBackdrop: false
  });
  registerIndustrialWorldLayers(renderer);
  renderer.registerLayer('entities', createPlayerLayer(), { id: 'world-player' });

  const game = createGame({
    config: GAME_CONFIG,
    systems: [movement, cameraFollow],
    renderer
  });

  game.init();
  const beforeSnapshot = JSON.stringify(game.getState());
  game.render(0);

  assert.equal(JSON.stringify(game.getState()), beforeSnapshot);
  assert.ok(ops.some((op) => Array.isArray(op) && op[0] === 'translate' && op[1] === GAME_CONFIG.player.spawnX));
  assert.ok(ops.includes('ellipse'));
  assert.equal(renderer.getLayers().some((layer) => layer.id === 'world-player' && layer.passId === 'entities'), true);

  game.destroy();
});
