import test from 'node:test';
import assert from 'node:assert/strict';

import {
  GAME_CONFIG,
  createCamera,
  createEventBus,
  createGame,
  createInputController
} from '../src/core/index.js';
import { createInteractable, createPlayer } from '../src/entities/index.js';
import {
  createCameraFollowSystem,
  createInteractionSystem,
  createMovementSystem
} from '../src/systems/index.js';
import {
  createCanvasRenderer,
  createInteractionHighlightLayer,
  createInteractionPromptLayer,
  createPlayerLayer,
  registerIndustrialWorldLayers
} from '../src/ui/index.js';

function createMockContext2D() {
  const texts = [];
  const ops = [];
  const noopGrad = () => ({ addColorStop() {} });
  const ctx = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    lineCap: 'butt',
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() {
      ops.push('save');
    },
    restore() {
      ops.push('restore');
    },
    setTransform() {},
    translate() {},
    rotate() {},
    clearRect() {},
    fillRect() {},
    strokeRect() {},
    drawImage() {},
    beginPath() {},
    closePath() {},
    moveTo() {},
    lineTo() {},
    quadraticCurveTo() {},
    rect() {},
    arc() {},
    ellipse() {},
    clip() {},
    fill() {
      ops.push('fill');
    },
    stroke() {
      ops.push('stroke');
    },
    measureText(text) {
      return { width: text.length * 7 };
    },
    fillText(text, x, y) {
      texts.push({ text, x, y });
    },
    createRadialGradient: noopGrad,
    createLinearGradient: noopGrad
  };
  return { ctx, texts, ops };
}

function createMockCanvas(width = 960, height = 540) {
  const { ctx, texts, ops } = createMockContext2D();
  return {
    canvas: {
      width,
      height,
      getContext(type) {
        return type === '2d' ? ctx : null;
      }
    },
    ctx,
    texts,
    ops
  };
}

function createHarness({ playerX = 300, playerY = 300, interactables = [], cooldownSeconds = 0.2 } = {}) {
  const events = createEventBus();
  const input = createInputController();
  const player = createPlayer({ x: playerX, y: playerY, speed: 200 });
  const camera = createCamera({ viewportWidth: 960, viewportHeight: 540 });
  const movement = createMovementSystem({ player });
  const interaction = createInteractionSystem({
    player,
    interactables,
    config: { ...GAME_CONFIG.interaction, cooldownSeconds }
  });
  const cameraFollow = createCameraFollowSystem({ camera, target: player });

  const game = createGame({
    config: GAME_CONFIG,
    events,
    input,
    systems: [movement, interaction, cameraFollow]
  });

  game.init();
  game.start({ startLoop: false });

  return { game, events, input, player, camera, movement, interaction };
}

test('Interactable initialization validates required id and geometry', () => {
  assert.throws(() => createInteractable({ x: 100, y: 100 }), /non-empty string/);
  assert.throws(() => createInteractable({ id: '  ', x: 100, y: 100 }), /non-empty string/);
  assert.throws(() => createInteractable({ id: 'obj-1', x: 100, y: 100, range: 0 }), /positive/);

  const obj = createInteractable({
    id: 'gate-alpha',
    type: 'gate',
    x: 240,
    y: 180,
    range: 70,
    priority: 3,
    name: 'North Gate',
    prompt: 'Inspect Gate'
  });

  const snap = obj.getSnapshot();
  assert.equal(snap.id, 'gate-alpha');
  assert.equal(snap.type, 'gate');
  assert.equal(snap.x, 240);
  assert.equal(snap.y, 180);
  assert.equal(snap.range, 70);
  assert.equal(snap.priority, 3);
  assert.equal(snap.name, 'North Gate');
  assert.equal(snap.prompt, 'Inspect Gate');
  assert.equal(snap.enabled, true);
  assert.equal(snap.available, true);
  assert.ok(Object.isFrozen(snap));
});

test('InteractionSystem supports registering, removing, and preventing duplicate ids', () => {
  const player = createPlayer({ x: 300, y: 300 });
  const interaction = createInteractionSystem({ player });

  interaction.register({ id: 'panel-1', type: 'panel', x: 320, y: 300, name: 'Valve Panel' });
  assert.equal(interaction.has('panel-1'), true);
  assert.equal(interaction.list().length, 1);

  assert.throws(
    () => interaction.register({ id: 'panel-1', type: 'panel', x: 400, y: 300 }),
    /Duplicate interactable id/
  );

  assert.equal(interaction.remove('panel-1'), true);
  assert.equal(interaction.remove('panel-1'), false);
  assert.equal(interaction.has('panel-1'), false);
  assert.equal(interaction.list().length, 0);
});

test('Interaction detection respects range, nearest object, priority ties, disabled filtering, and clearing', () => {
  const { game, events, player, interaction } = createHarness({
    playerX: 300,
    playerY: 300,
    interactables: [
      { id: 'far', x: 390, y: 300, range: 60, name: 'Far Vessel' },
      { id: 'near-low', x: 340, y: 300, range: 70, priority: 1, name: 'Low Priority' },
      { id: 'near-high', x: 260, y: 300, range: 70, priority: 5, name: 'High Priority' },
      { id: 'disabled-closer', x: 305, y: 300, range: 70, enabled: false, name: 'Disabled' }
    ]
  });

  const targetEvents = [];
  events.on('interaction:targetChanged', (e) => targetEvents.push(e.target?.id ?? null));

  // Equal distance (40px) between near-low and near-high -> higher priority wins; disabled-closer ignored.
  game.step(0.016);
  assert.equal(interaction.getActiveTarget()?.id, 'near-high');

  // Move closer to near-low (player at 320 -> 20px from near-low, 60px from near-high).
  player.setPosition(320, 300);
  game.step(0.016);
  assert.equal(interaction.getActiveTarget()?.id, 'near-low');

  // Move out of range of all objects -> target clears cleanly.
  player.setPosition(120, 120);
  game.step(0.016);
  assert.equal(interaction.getActiveTarget(), null);
  assert.equal(game.getState().systems.interaction.activeTarget, null);
  assert.deepEqual(targetEvents, ['near-low', null]);
  game.destroy();
});

test('E-key triggers once per fresh press, ignores held repeat, and blocks when paused or without target', () => {
  let invocations = 0;
  const { game, events, input, player, interaction } = createHarness({
    playerX: 300,
    playerY: 300,
    cooldownSeconds: 0.05,
    interactables: [
      {
        id: 'coil-1',
        type: 'coil',
        x: 330,
        y: 300,
        range: 64,
        name: 'Coil Alpha',
        onInteract: () => {
          invocations += 1;
          return { success: true, message: 'Coil Inspected' };
        }
      }
    ]
  });

  const eventLog = [];
  events.on('interaction:started', (e) => eventLog.push(`started:${e.target.id}`));
  events.on('interaction:completed', (e) => eventLog.push(`completed:${e.target.id}`));
  events.on('interaction:rejected', (e) => eventLog.push(`rejected:${e.reason}`));

  // Fresh E press triggers once.
  input.handleKeyDown('KeyE', false);
  game.step(0.016);
  assert.equal(invocations, 1);

  // Holding E (without releasing) across multiple steps does NOT trigger again.
  input.handleKeyDown('KeyE', true);
  game.step(0.05);
  game.step(0.05);
  assert.equal(invocations, 1);

  // Release E, then rapid press within cooldown rejects cleanly.
  input.handleKeyUp('KeyE');
  game.step(0.016);
  input.handleKeyDown('KeyE', false);
  game.step(0.01); // Only 0.01s passed while cooldown is 0.05s? Actually 0.05+0.05+0.016 already elapsed!
  // Confirm second fresh press after cooldown succeeds.
  assert.equal(invocations, 2);

  // Verify cooldown rejection when cooldown is active.
  input.handleKeyUp('KeyE');
  input.handleKeyDown('KeyE', false);
  game.step(0.01);
  assert.equal(invocations, 2);
  assert.ok(eventLog.includes('rejected:cooldown'));

  // Verify interaction blocked while paused.
  input.handleKeyUp('KeyE');
  game.pause();
  input.handleKeyDown('KeyE', false);
  game.step(0.1);
  assert.equal(invocations, 2);

  // Resume, walk out of range, verify E press with no target does nothing.
  game.resume();
  input.handleKeyUp('KeyE');
  player.setPosition(100, 100);
  game.step(0.1);
  assert.equal(interaction.getActiveTarget(), null);
  input.handleKeyDown('KeyE', false);
  game.step(0.05);
  assert.equal(invocations, 2);

  assert.equal(eventLog.filter((e) => e === 'started:coil-1').length, 2);
  assert.equal(eventLog.filter((e) => e === 'completed:coil-1').length, 2);
  game.destroy();
});

test('Duplicate re-entrant interaction calls and unavailable objects emit rejection feedback', () => {
  const { game, events, interaction } = createHarness({
    playerX: 300,
    playerY: 300,
    cooldownSeconds: 0.2
  });

  const rejected = [];
  events.on('interaction:rejected', (e) => rejected.push(e.reason));

  let reentrantOutcome = null;
  interaction.register({
    id: 'reentrant',
    x: 310,
    y: 300,
    range: 60,
    onInteract: () => {
      reentrantOutcome = interaction.interactWith('reentrant');
      return { success: true };
    }
  });

  interaction.register({
    id: 'sealed',
    x: 320,
    y: 300,
    range: 60,
    enabled: false,
    name: 'Sealed Panel'
  });

  const first = interaction.interactWith('reentrant');
  assert.equal(first.accepted, true);
  assert.deepEqual(reentrantOutcome, { accepted: false, reason: 'in-progress' });

  const disabledOutcome = interaction.interactWith('sealed');
  assert.equal(disabledOutcome.accepted, false);
  assert.equal(disabledOutcome.reason, 'unavailable');
  assert.deepEqual(rejected, ['in-progress', 'unavailable']);
  game.destroy();
});

test('Contextual prompt and highlight UI render with Camera2D and hide when target clears', () => {
  const { canvas, texts } = createMockCanvas();
  const camera = createCamera({ viewportWidth: 960, viewportHeight: 540 });
  const player = createPlayer({ x: 300, y: 300, speed: 200 });
  const input = createInputController();
  const movement = createMovementSystem({ player });
  const interaction = createInteractionSystem({
    player,
    interactables: [
      { id: 'exit-door', type: 'exit', x: 330, y: 300, range: 64, name: 'Chamber Exit', prompt: 'Inspect Exit' }
    ]
  });

  const renderer = createCanvasRenderer(canvas, {
    config: GAME_CONFIG,
    camera,
    includeDefaultBackdrop: false
  });
  registerIndustrialWorldLayers(renderer);
  renderer.registerLayer('entities', createInteractionHighlightLayer(), {
    id: 'world-interaction-highlight',
    order: -10
  });
  renderer.registerLayer('entities', createPlayerLayer(), {
    id: 'world-player',
    order: 0
  });
  renderer.registerLayer('ui', createInteractionPromptLayer({ transitionSpeed: 100 }), {
    id: 'ui-interaction-prompt',
    order: 20
  });

  const game = createGame({
    config: GAME_CONFIG,
    input,
    systems: [movement, interaction],
    renderer
  });

  game.init();
  game.start({ startLoop: false });
  game.step(0.016);
  game.render(0);

  assert.ok(texts.some((t) => t.text === 'Chamber Exit'));
  assert.ok(texts.some((t) => t.text === 'Inspect Exit'));
  assert.ok(texts.some((t) => t.text === 'E'));

  // Camera shift updates screen-space prompt coordinates consistently.
  const titleAtOrigin = texts.find((t) => t.text === 'Chamber Exit');
  texts.length = 0;
  camera.setPosition(480 + 100, 270);
  game.render(0);
  const titleAfterPan = texts.find((t) => t.text === 'Chamber Exit');
  assert.equal(titleAfterPan.x, titleAtOrigin.x - 100);

  // Move player away using WASD movement and verify prompt hides once out of range.
  input.handleKeyDown('KeyA');
  for (let i = 0; i < 15; i += 1) {
    game.step(0.05);
  }
  assert.equal(interaction.getActiveTarget(), null);

  texts.length = 0;
  game.step(0.5);
  game.render(0);
  assert.equal(texts.length, 0);

  game.destroy();
});

test('InteractionPromptLayer clamps to all four screen edges and avoids active top HUD panels', () => {
  const boxes = [];
  let points = [];
  const texts = [];
  const ctx = {
    globalAlpha: 1,
    globalCompositeOperation: 'source-over',
    fillStyle: '',
    strokeStyle: '',
    lineWidth: 1,
    font: '',
    textAlign: 'left',
    textBaseline: 'alphabetic',
    save() {},
    restore() {},
    setTransform() {},
    clearRect() {},
    beginPath() {
      points = [];
    },
    closePath() {},
    moveTo(x, y) {
      points.push({ x, y });
    },
    lineTo(x, y) {
      points.push({ x, y });
    },
    quadraticCurveTo(cx, cy, x, y) {
      points.push({ x: cx, y: cy }, { x, y });
    },
    fill() {
      if (points.length >= 4) {
        const xs = points.map((p) => p.x);
        const ys = points.map((p) => p.y);
        boxes.push({
          left: Math.min(...xs),
          right: Math.max(...xs),
          top: Math.min(...ys),
          bottom: Math.max(...ys)
        });
      }
    },
    stroke() {},
    measureText: (s) => ({ width: s.length * 7 }),
    fillText(text, x, y) {
      texts.push({ text, x, y });
    }
  };

  const camera = createCamera({ viewportWidth: 960, viewportHeight: 540 });
  const palette = {
    water: { cyanGlow: '#2ce6ff' },
    ui: {
      panelBg: 'rgba(10, 14, 20, 0.9)',
      warning: '#e07b4f',
      warningText: '#f3b192',
      parchment: '#ddd6c7',
      fontFamily: 'sans-serif'
    }
  };

  const drawForTarget = (target, extraSystems = {}) => {
    boxes.length = 0;
    texts.length = 0;
    const layer = createInteractionPromptLayer({ transitionSpeed: 100 });
    layer({
      ctx,
      camera,
      palette,
      config: GAME_CONFIG,
      elapsedSeconds: 1,
      state: {
        systems: {
          interaction: {
            activeTarget: target,
            feedback: null
          },
          ...extraSystems
        }
      }
    });
    return boxes[0];
  };

  // Near all four edges (left, right, top, bottom) -> prompt remains strictly inside [14, W-14] x [14, H-14].
  const edgeTargets = [
    { id: 'left', x: 8, y: 270, name: 'Left Valve', prompt: 'Open', keyLabel: 'E' },
    { id: 'right', x: 952, y: 270, name: 'Right Valve', prompt: 'Open', keyLabel: 'E' },
    { id: 'top', x: 480, y: 10, name: 'Top Valve', prompt: 'Open', keyLabel: 'E' },
    { id: 'bottom', x: 480, y: 530, name: 'Bottom Valve', prompt: 'Open', keyLabel: 'E' }
  ];
  for (const t of edgeTargets) {
    const box = drawForTarget(t);
    assert.ok(box.left >= 14, `${t.id} edge left (${box.left}) < 14`);
    assert.ok(box.right <= 946, `${t.id} edge right (${box.right}) > 946`);
    assert.ok(box.top >= 14, `${t.id} edge top (${box.top}) < 14`);
    assert.ok(box.bottom <= 526, `${t.id} edge bottom (${box.bottom}) > 526`);
  }

  // Near top-left Flywheel HUD (22..274, 14..70) -> prompt avoids overlapping Flywheel HUD.
  const overlaps = (a, b) =>
    a.left < b.right && a.right > b.left && a.top < b.bottom && a.bottom > b.top;

  const flywheelRect = { left: 22, top: 14, right: 274, bottom: 70 };
  const nearFlywheel = drawForTarget(
    { id: 'nw-valve', x: 140, y: 90, name: 'NW Sluice', prompt: 'Inspect', keyLabel: 'E' },
    { flywheel: { energy: 50 } }
  );
  assert.equal(overlaps(nearFlywheel, flywheelRect), false);

  // Near top-right Objective HUD (708..944, 14..80) -> prompt avoids overlapping Objective HUD.
  const objectiveRect = { left: 708, top: 14, right: 944, bottom: 80 };
  const nearObjective = drawForTarget(
    { id: 'ne-valve', x: 820, y: 90, name: 'NE Sluice', prompt: 'Inspect', keyLabel: 'E' },
    {
      puzzle: {
        hasPuzzle: true,
        completed: false,
        failed: false,
        objectives: [{ id: 'o1', status: 'active', hiddenUntilUnlocked: false }]
      }
    }
  );
  assert.equal(overlaps(nearObjective, objectiveRect), false);
});
