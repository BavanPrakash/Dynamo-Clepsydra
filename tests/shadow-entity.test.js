import test from 'node:test';
import assert from 'node:assert/strict';

import { GAME_CONFIG, PLAYER_CONFIG, SHADOW_CONFIG } from '../src/core/index.js';
import { createShadow } from '../src/entities/index.js';

test('SHADOW_CONFIG and Shadow entity initialize with valid defaults and frozen snapshots', () => {
  assert.equal(Object.isFrozen(SHADOW_CONFIG), true);
  assert.equal(SHADOW_CONFIG.enabled, true);
  assert.equal(SHADOW_CONFIG.delaySeconds, 3);
  assert.equal(GAME_CONFIG.shadowDelaySeconds, SHADOW_CONFIG.delaySeconds);
  assert.equal(GAME_CONFIG.shadow, SHADOW_CONFIG);
  assert.ok(SHADOW_CONFIG.maxHistorySeconds >= SHADOW_CONFIG.delaySeconds + SHADOW_CONFIG.trailWindowSeconds);

  const shadow = createShadow();
  const snap = shadow.getSnapshot();

  assert.equal(Object.isFrozen(snap), true);
  assert.deepEqual(shadow.getPosition(), { x: PLAYER_CONFIG.spawnX, y: PLAYER_CONFIG.spawnY });
  assert.deepEqual(shadow.getPreviousPosition(), { x: PLAYER_CONFIG.spawnX, y: PLAYER_CONFIG.spawnY });
  assert.deepEqual(shadow.getDimensions(), { width: SHADOW_CONFIG.width, height: SHADOW_CONFIG.height });
  assert.deepEqual(shadow.getFacing(), { x: 0, y: -1 });
  assert.equal(shadow.isMoving(), false);
  assert.equal(shadow.isActive(), false);
  assert.equal(shadow.isCaught(), false);
  assert.equal(shadow.getProximity(), 0);
  assert.equal(shadow.getSimulationTime(), 0);
  assert.equal(shadow.getDelaySeconds(), 3);
  assert.equal(shadow.getHistory().length, 0);
});

test('Path-history records immutable samples with simulation timestamps and enforces 3-second delay', () => {
  const shadow = createShadow({ x: 100, y: 100 });

  const s0 = shadow.recordSample({ x: 100, y: 100, facingX: 1, facingY: 0, moving: false }, 0);
  assert.equal(Object.isFrozen(s0), true);
  assert.deepEqual(s0, { t: 0, x: 100, y: 100, facingX: 1, facingY: 0, moving: false });

  // Insufficient history (< 3s) does not activate replay.
  shadow.recordSample({ x: 200, y: 100, facingX: 1, facingY: 0, moving: true }, 1.0);
  assert.equal(shadow.getDelayedPosition(), null);
  assert.equal(shadow.applyDelayedReplay(), null);
  assert.equal(shadow.isActive(), false);

  shadow.recordSample({ x: 300, y: 100, facingX: 1, facingY: 0, moving: true }, 1.5); // t = 2.5
  assert.equal(shadow.getDelayedPosition(), null);
  assert.equal(shadow.isActive(), false);

  // At t = 3.0 -> replays exact initial t = 0.0 position (100, 100).
  shadow.recordSample({ x: 350, y: 100, facingX: 1, facingY: 0, moving: true }, 0.5); // t = 3.0
  const atThree = shadow.applyDelayedReplay();
  assert.ok(atThree);
  assert.equal(shadow.isActive(), true);
  assert.deepEqual(shadow.getPosition(), { x: 100, y: 100 });

  // At t = 4.0 -> replays exact t = 1.0 position (200, 100).
  shadow.recordSample({ x: 400, y: 100, facingX: 1, facingY: 0, moving: true }, 1.0); // t = 4.0
  shadow.applyDelayedReplay();
  assert.deepEqual(shadow.getPosition(), { x: 200, y: 100 });
  assert.deepEqual(shadow.getPreviousPosition(), { x: 100, y: 100 });

  // Also test when first sample starts after t > 0 (insufficient history before firstSample.t + 3s).
  const lateShadow = createShadow({ delaySeconds: 3 });
  lateShadow.recordSample({ x: 50, y: 50 }, 1.0); // simTime = 1.0, firstSample.t = 1.0
  lateShadow.recordSample({ x: 80, y: 50 }, 2.0); // simTime = 3.0, targetTime = 0.0 < 1.0 -> null
  assert.equal(lateShadow.getDelayedPosition(), null);
  lateShadow.recordSample({ x: 120, y: 50 }, 1.0); // simTime = 4.0, targetTime = 1.0 >= 1.0 -> active!
  assert.equal(lateShadow.getDelayedPosition().x, 50);
});

test('Delayed lookup interpolates linearly across variable dt steps and handles sharp 90-degree turns accurately', () => {
  const shadow = createShadow({ delaySeconds: 3, maxHistorySeconds: 8 });

  // Leg 1: (100, 100) -> (300, 100) from t=0..2s
  shadow.recordSample({ x: 100, y: 100, facingX: 1, facingY: 0, moving: true }, 0);
  shadow.recordSample({ x: 300, y: 100, facingX: 1, facingY: 0, moving: true }, 2.0);
  // Sharp turn Leg 2: (300, 100) -> (300, 300) from t=2..4s (using variable dt steps)
  shadow.recordSample({ x: 300, y: 150, facingX: 0, facingY: 1, moving: true }, 0.5); // t = 2.5
  shadow.recordSample({ x: 300, y: 300, facingX: 0, facingY: 1, moving: true }, 1.5); // t = 4.0

  // Step forward to t = 4.5 (target = 1.5 -> 75% along Leg 1 -> x = 250, y = 100).
  shadow.recordSample({ x: 300, y: 300, facingX: 0, facingY: 1, moving: false }, 0.5);
  const midLeg1 = shadow.getDelayedPosition();
  assert.equal(midLeg1.x, 250);
  assert.equal(midLeg1.y, 100);
  assert.deepEqual({ x: midLeg1.facingX, y: midLeg1.facingY }, { x: 1, y: 0 });

  // Advance to t = 5.0 (target = 2.0 -> exact sharp corner vertex (300, 100)).
  shadow.recordSample({ x: 300, y: 300, facingX: 0, facingY: 1, moving: false }, 0.5);
  const corner = shadow.getDelayedPosition();
  assert.equal(corner.x, 300);
  assert.equal(corner.y, 100);

  // Advance to t = 5.25 (target = 2.25 -> halfway between (300, 100) and (300, 150) -> (300, 125)).
  shadow.recordSample({ x: 300, y: 300, facingX: 0, facingY: 1, moving: false }, 0.25);
  const midLeg2 = shadow.getDelayedPosition();
  assert.equal(midLeg2.x, 300);
  assert.equal(midLeg2.y, 125);
  assert.deepEqual({ x: midLeg2.facingX, y: midLeg2.facingY }, { x: 0, y: 1 });
});

test('Stationary intervals preserve exact resting positions without premature interpolation', () => {
  const shadow = createShadow({ delaySeconds: 3, maxHistorySeconds: 8 });

  // Move from x=100 to x=220 over t=0..1s, then stand completely still at x=220 for t=1..3.5s, then move again at t=4s.
  shadow.recordSample({ x: 100, y: 200, facingX: 1, facingY: 0, moving: true }, 0);
  shadow.recordSample({ x: 220, y: 200, facingX: 1, facingY: 0, moving: true }, 1.0); // t=1.0
  shadow.recordSample({ x: 220, y: 200, facingX: 1, facingY: 0, moving: false }, 0.5); // t=1.5
  shadow.recordSample({ x: 220, y: 200, facingX: 1, facingY: 0, moving: false }, 2.0); // t=3.5
  shadow.recordSample({ x: 320, y: 200, facingX: 1, facingY: 0, moving: true }, 0.5); // t=4.0

  // Query during the stationary window (t=1.25, t=2.0, t=3.25) -> all must remain exact (220, 200) and moving=false.
  for (const queryTime of [1.25, 2.0, 3.25]) {
    const sample = shadow.getPositionAtTime(queryTime);
    assert.equal(sample.x, 220);
    assert.equal(sample.y, 200);
    assert.equal(sample.moving, false);
  }

  // Advance total simTime to 5.0 and confirm delayed position at t=2.0 stays stationary at 220.
  shadow.recordSample({ x: 400, y: 200, facingX: 1, facingY: 0, moving: true }, 1.0); // simTime=5.0 -> target=2.0
  const delayed = shadow.applyDelayedReplay();
  assert.equal(delayed.x, 220);
  assert.equal(delayed.y, 200);
  assert.equal(shadow.isMoving(), false);
});

test('Duplicate timestamps never cause NaN or division by zero', () => {
  const shadow = createShadow({ delaySeconds: 3 });

  shadow.recordSample({ x: 100, y: 100, moving: false }, 0);
  shadow.recordSample({ x: 150, y: 100, moving: true }, 0); // duplicate t = 0
  shadow.recordSample({ x: 200, y: 100, moving: true }, 1.0);
  shadow.recordSample({ x: 260, y: 100, moving: true }, 0); // duplicate t = 1.0
  shadow.recordSample({ x: 300, y: 100, moving: true }, 2.0); // t = 3.0

  const atZero = shadow.getPositionAtTime(0);
  const atOne = shadow.getPositionAtTime(1.0);
  const delayed = shadow.getDelayedPosition();

  for (const pos of [atZero, atOne, delayed]) {
    assert.ok(pos);
    assert.equal(Number.isFinite(pos.x), true);
    assert.equal(Number.isFinite(pos.y), true);
  }
  assert.equal(atZero.x, 150);
  assert.equal(atOne.x, 260);
});

test('History remains bounded by maxHistorySeconds while preserving the left-bracket cutoff sample', () => {
  const shadow = createShadow({
    delaySeconds: 3,
    maxHistorySeconds: 5
  });

  // Record 20 seconds at 0.5s intervals (41 samples total if unbounded -> bounded within ~5s window + 1 anchor).
  shadow.recordSample({ x: 0, y: 0, moving: true }, 0);
  for (let step = 1; step <= 40; step += 1) {
    shadow.recordSample({ x: step * 10, y: 0, moving: true }, 0.5);
  }

  const history = shadow.getHistory();
  assert.equal(shadow.getSimulationTime(), 20);
  assert.ok(history.length <= 12, `Expected bounded history (~11 samples), got ${history.length}`);
  // Cutoff is 20 - 5 = 15.0; history[0].t should be <= 15.0 (preserved anchor for cutoff lookup).
  assert.ok(history[0].t <= 15.0);
  assert.equal(history[history.length - 1].t, 20);

  // Even after pruning, 3-second delayed lookup (20 - 3 = 17.0) and cutoff edge (15.0) resolve accurately.
  assert.equal(shadow.getDelayedPosition().x, 340); // t=17.0 -> 34 * 10 = 340

  // Add sample at 20.25 -> cutoff shifts to 15.25 -> anchor at 15.0 (< 15.25) is preserved for interpolation at 15.25!
  shadow.recordSample({ x: 405, y: 0, moving: true }, 0.25); // t = 20.25, cutoff = 15.25
  const updatedHistory = shadow.getHistory();
  assert.equal(updatedHistory[0].t, 15.0);
  const atExactCutoff = shadow.getPositionAtTime(15.25);
  assert.ok(atExactCutoff);
  assert.equal(atExactCutoff.x, 305); // midpoint between t=15.0 (300) and t=15.5 (310)
});

test('Reset clears all history, simulation time, and shadow state cleanly', () => {
  const shadow = createShadow({ x: 480, y: 405, delaySeconds: 3 });

  shadow.recordSample({ x: 480, y: 405, moving: false }, 0);
  shadow.recordSample({ x: 520, y: 380, facingX: 1, facingY: 0, moving: true }, 3.5);
  shadow.applyDelayedReplay();
  shadow.setCaught(true);
  shadow.setProximity(0.85);

  assert.equal(shadow.isActive(), true);
  assert.equal(shadow.isCaught(), true);
  assert.equal(shadow.getProximity(), 0.85);
  assert.ok(shadow.getHistory().length > 0);

  shadow.reset();

  assert.deepEqual(shadow.getPosition(), { x: 480, y: 405 });
  assert.deepEqual(shadow.getPreviousPosition(), { x: 480, y: 405 });
  assert.deepEqual(shadow.getFacing(), { x: 0, y: -1 });
  assert.equal(shadow.isMoving(), false);
  assert.equal(shadow.isActive(), false);
  assert.equal(shadow.isCaught(), false);
  assert.equal(shadow.getProximity(), 0);
  assert.equal(shadow.getSimulationTime(), 0);
  assert.equal(shadow.getHistory().length, 0);
  assert.equal(shadow.getDelayedPosition(), null);
});

test('Shadow entity validates inputs and rejects invalid coordinates or bounds safely', () => {
  assert.throws(() => createShadow({ x: Number.NaN }), TypeError);
  assert.throws(() => createShadow({ y: Infinity }), TypeError);
  assert.throws(() => createShadow({ width: 0 }), RangeError);
  assert.throws(() => createShadow({ delaySeconds: -1 }), RangeError);
  assert.throws(() => createShadow({ delaySeconds: 4, maxHistorySeconds: 2 }), RangeError);

  const shadow = createShadow();
  assert.throws(() => shadow.recordSample(null, 0.1), TypeError);
  assert.throws(() => shadow.recordSample({ x: Number.NaN, y: 100 }, 0.1), TypeError);
  assert.throws(() => shadow.recordSample({ x: 100, y: Infinity }, 0.1), TypeError);
  assert.throws(() => shadow.recordSample({ x: 100, y: 100 }, -0.1), RangeError);
  assert.throws(() => shadow.recordSample({ x: 100, y: 100 }, Number.NaN), TypeError);
  assert.throws(() => shadow.setPosition(undefined, 100), TypeError);
  assert.throws(() => shadow.setProximity(Number.NaN), TypeError);
  assert.throws(() => shadow.getPositionAtTime(Number.NaN), TypeError);
});
