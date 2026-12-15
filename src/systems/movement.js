import { COLLISION_CONFIG, WORLD_CONFIG } from '../core/config.js';
import { resolveAxisSeparatedMove } from './collision.js';

/**
 * Four-directional normalized top-down player movement system with
 * AABB obstacle and world-boundary collision resolution.
 */
export function createMovementSystem({
  player,
  obstacles = WORLD_CONFIG.obstacles,
  bounds = WORLD_CONFIG.bounds,
  collision = COLLISION_CONFIG
} = {}) {
  if (!player) {
    throw new TypeError('createMovementSystem requires a player entity.');
  }

  let activeObstacles = [...obstacles];
  let activeBounds = bounds ? { ...bounds } : null;

  function syncSlice(state) {
    state?.setSystemSlice?.('player', player.getSnapshot());
  }

  function init(ctx) {
    syncSlice(ctx?.state);
  }

  function update(dt, ctx) {
    if (!ctx?.state?.isRunning?.() || typeof dt !== 'number' || dt <= 0) {
      player.setVelocity(0, 0);
      player.setMoving(false);
      syncSlice(ctx?.state);
      return;
    }

    const input = ctx.input;
    const rawX =
      (input?.isActionDown('moveRight') ? 1 : 0) -
      (input?.isActionDown('moveLeft') ? 1 : 0);
    const rawY =
      (input?.isActionDown('moveDown') ? 1 : 0) -
      (input?.isActionDown('moveUp') ? 1 : 0);

    if (rawX === 0 && rawY === 0) {
      player.setVelocity(0, 0);
      player.setMoving(false);
      syncSlice(ctx.state);
      return;
    }

    const invScale = rawX !== 0 && rawY !== 0 ? Math.SQRT1_2 : 1;
    const dirX = rawX * invScale;
    const dirY = rawY * invScale;
    const speed = player.getSpeed();
    const vx = dirX * speed;
    const vy = dirY * speed;

    player.setFacing(dirX, dirY);

    const pos = player.getPosition();
    const dims = player.getDimensions();
    const resolved = resolveAxisSeparatedMove({
      x: pos.x,
      y: pos.y,
      width: dims.width,
      height: dims.height,
      dx: vx * dt,
      dy: vy * dt,
      obstacles: activeObstacles,
      bounds: activeBounds,
      epsilon: collision?.epsilon
    });

    player.setPosition(resolved.x, resolved.y);
    player.setVelocity(resolved.collidedX ? 0 : vx, resolved.collidedY ? 0 : vy);
    player.setMoving(true);
    player.advanceAnimation(dt);
    syncSlice(ctx.state);
  }

  function setWorldGeometry({ obstacles: nextObstacles, bounds: nextBounds } = {}) {
    if (nextObstacles !== undefined) {
      activeObstacles = [...nextObstacles];
    }
    if (nextBounds !== undefined) {
      activeBounds = nextBounds ? { ...nextBounds } : null;
    }
  }

  function reset(ctx) {
    player.reset();
    if (typeof player.getSpawn === 'function') {
      const configuredSpawn = player.getSpawn();
      player.setFacing(configuredSpawn.facingX, configuredSpawn.facingY);
    }
    syncSlice(ctx?.state);
  }

  function destroy() {
    player.setVelocity(0, 0);
    player.setMoving(false);
  }

  return Object.freeze({
    name: 'movement',
    init,
    update,
    reset,
    destroy,
    setWorldGeometry,
    getPlayer: () => player
  });
}
