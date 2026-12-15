import { COLLISION_CONFIG } from '../core/config.js';

/**
 * Normalizes either { x, y, width, height } or { left, top, right, bottom }
 * into an AABB { left, top, right, bottom }.
 */
export function toAabb(rect) {
  if (!rect || typeof rect !== 'object') {
    throw new TypeError('Collision rectangle must be an object.');
  }
  if ('left' in rect && 'top' in rect && 'right' in rect && 'bottom' in rect) {
    return {
      left: rect.left,
      top: rect.top,
      right: rect.right,
      bottom: rect.bottom
    };
  }
  return {
    left: rect.x,
    top: rect.y,
    right: rect.x + rect.width,
    bottom: rect.y + rect.height
  };
}

/**
 * Returns true if two AABBs strictly overlap (touching edges do not overlap).
 */
export function rectsOverlap(a, b) {
  const boxA = toAabb(a);
  const boxB = toAabb(b);
  return (
    boxA.left < boxB.right &&
    boxA.right > boxB.left &&
    boxA.top < boxB.bottom &&
    boxA.bottom > boxB.top
  );
}

/**
 * Clamps a centered entity position within rectangular world bounds.
 */
export function clampPositionToBounds(x, y, halfW, halfH, bounds) {
  if (!bounds) {
    return { x, y, hitX: false, hitY: false };
  }

  const minCenterX = bounds.minX + halfW;
  const maxCenterX = bounds.maxX - halfW;
  const minCenterY = bounds.minY + halfH;
  const maxCenterY = bounds.maxY - halfH;

  let clampedX = x;
  let hitX = false;
  if (minCenterX > maxCenterX) {
    clampedX = (bounds.minX + bounds.maxX) * 0.5;
    hitX = true;
  } else if (x < minCenterX) {
    clampedX = minCenterX;
    hitX = true;
  } else if (x > maxCenterX) {
    clampedX = maxCenterX;
    hitX = true;
  }

  let clampedY = y;
  let hitY = false;
  if (minCenterY > maxCenterY) {
    clampedY = (bounds.minY + bounds.maxY) * 0.5;
    hitY = true;
  } else if (y < minCenterY) {
    clampedY = minCenterY;
    hitY = true;
  } else if (y > maxCenterY) {
    clampedY = maxCenterY;
    hitY = true;
  }

  return { x: clampedX, y: clampedY, hitX, hitY };
}

/**
 * Resolves movement using swept axis-separated AABB checks (X then Y) so diagonal
 * movement against a wall slides smoothly along the unobstructed axis without tunneling.
 */
export function resolveAxisSeparatedMove({
  x,
  y,
  width,
  height,
  dx,
  dy,
  obstacles = [],
  bounds = null,
  epsilon = COLLISION_CONFIG.epsilon
}) {
  const halfW = width * 0.5;
  const halfH = height * 0.5;
  const aabbObstacles = obstacles.map(toAabb);

  let nextX = x + dx;
  let collidedX = false;

  if (dx !== 0) {
    const entityTop = y - halfH;
    const entityBottom = y + halfH;

    for (let i = 0; i < aabbObstacles.length; i += 1) {
      const obs = aabbObstacles[i];
      if (entityTop >= obs.bottom || entityBottom <= obs.top) {
        continue;
      }

      if (dx > 0 && x + halfW <= obs.left + epsilon && nextX + halfW > obs.left) {
        nextX = Math.min(nextX, obs.left - halfW);
        collidedX = true;
      } else if (dx < 0 && x - halfW >= obs.right - epsilon && nextX - halfW < obs.right) {
        nextX = Math.max(nextX, obs.right + halfW);
        collidedX = true;
      }
    }
  }

  const boundCheckX = clampPositionToBounds(nextX, y, halfW, halfH, bounds);
  nextX = boundCheckX.x;
  if (boundCheckX.hitX) {
    collidedX = true;
  }

  let nextY = y + dy;
  let collidedY = false;

  if (dy !== 0) {
    const entityLeft = nextX - halfW;
    const entityRight = nextX + halfW;

    for (let i = 0; i < aabbObstacles.length; i += 1) {
      const obs = aabbObstacles[i];
      if (entityLeft >= obs.right || entityRight <= obs.left) {
        continue;
      }

      if (dy > 0 && y + halfH <= obs.top + epsilon && nextY + halfH > obs.top) {
        nextY = Math.min(nextY, obs.top - halfH);
        collidedY = true;
      } else if (dy < 0 && y - halfH >= obs.bottom - epsilon && nextY - halfH < obs.bottom) {
        nextY = Math.max(nextY, obs.bottom + halfH);
        collidedY = true;
      }
    }
  }

  const boundCheckY = clampPositionToBounds(nextX, nextY, halfW, halfH, bounds);
  nextY = boundCheckY.y;
  if (boundCheckY.hitY) {
    collidedY = true;
  }

  return Object.freeze({
    x: nextX,
    y: nextY,
    collidedX,
    collidedY,
    hitBounds: boundCheckX.hitX || boundCheckY.hitY
  });
}
