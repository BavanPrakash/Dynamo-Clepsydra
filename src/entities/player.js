import { PLAYER_CONFIG } from '../core/config.js';

function assertFiniteNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${label} must be a finite number, received ${value}.`);
  }
}

/**
 * Modular top-down player entity maintaining world position, velocity,
 * collision dimensions, speed, facing, and animation timing independently of rendering.
 */
export function createPlayer({
  x = PLAYER_CONFIG.spawnX,
  y = PLAYER_CONFIG.spawnY,
  width = PLAYER_CONFIG.width,
  height = PLAYER_CONFIG.height,
  speed = PLAYER_CONFIG.speed,
  facingX = 0,
  facingY = -1
} = {}) {
  assertFiniteNumber(x, 'Player spawn x');
  assertFiniteNumber(y, 'Player spawn y');
  assertFiniteNumber(width, 'Player width');
  assertFiniteNumber(height, 'Player height');
  assertFiniteNumber(speed, 'Player speed');
  assertFiniteNumber(facingX, 'Player facing x');
  assertFiniteNumber(facingY, 'Player facing y');

  if (width <= 0 || height <= 0) {
    throw new RangeError('Player dimensions must be positive.');
  }
  if (speed < 0) {
    throw new RangeError('Player speed must be non-negative.');
  }
  const initialFacingLen = Math.hypot(facingX, facingY);
  if (initialFacingLen <= 0) {
    throw new RangeError('Player initial facing vector must be non-zero.');
  }

  const normalizedInitialFacingX = facingX / initialFacingLen;
  const normalizedInitialFacingY = facingY / initialFacingLen;

  const spawn = {
    x,
    y,
    facingX: normalizedInitialFacingX,
    facingY: normalizedInitialFacingY
  };
  let posX = x;
  let posY = y;
  let velX = 0;
  let velY = 0;
  let moveSpeed = speed;
  let dirX = normalizedInitialFacingX;
  let dirY = normalizedInitialFacingY;
  let moving = false;
  let animationTime = 0;

  function getSpawn() {
    return Object.freeze({
      x: spawn.x,
      y: spawn.y,
      facingX: spawn.facingX,
      facingY: spawn.facingY
    });
  }

  function setSpawn(xOrOptions, nextYArg, nextFacingXArg, nextFacingYArg) {
    let nextX = xOrOptions;
    let nextY = nextYArg;
    let nextFacingX = nextFacingXArg;
    let nextFacingY = nextFacingYArg;

    if (xOrOptions && typeof xOrOptions === 'object') {
      nextX = xOrOptions.x;
      nextY = xOrOptions.y;
      nextFacingX = xOrOptions.facingX;
      nextFacingY = xOrOptions.facingY;
    }

    assertFiniteNumber(nextX, 'Player spawn x');
    assertFiniteNumber(nextY, 'Player spawn y');

    let resolvedFacingX = spawn.facingX;
    let resolvedFacingY = spawn.facingY;
    if (nextFacingX !== undefined || nextFacingY !== undefined) {
      const fx = nextFacingX ?? 0;
      const fy = nextFacingY ?? 0;
      assertFiniteNumber(fx, 'Player spawn facing x');
      assertFiniteNumber(fy, 'Player spawn facing y');
      const len = Math.hypot(fx, fy);
      if (len <= 0) {
        throw new RangeError('Player spawn facing vector must be non-zero.');
      }
      resolvedFacingX = fx / len;
      resolvedFacingY = fy / len;
    }

    spawn.x = nextX;
    spawn.y = nextY;
    spawn.facingX = resolvedFacingX;
    spawn.facingY = resolvedFacingY;
    return getSpawn();
  }

  function getPosition() {
    return Object.freeze({ x: posX, y: posY });
  }

  function setPosition(nextX, nextY) {
    assertFiniteNumber(nextX, 'Player x');
    assertFiniteNumber(nextY, 'Player y');
    posX = nextX;
    posY = nextY;
  }

  function getVelocity() {
    return Object.freeze({ vx: velX, vy: velY });
  }

  function setVelocity(nextVx, nextVy) {
    assertFiniteNumber(nextVx, 'Player vx');
    assertFiniteNumber(nextVy, 'Player vy');
    velX = nextVx;
    velY = nextVy;
  }

  function getDimensions() {
    return Object.freeze({ width, height });
  }

  function getBounds(atX = posX, atY = posY) {
    const halfW = width * 0.5;
    const halfH = height * 0.5;
    const left = atX - halfW;
    const top = atY - halfH;
    return Object.freeze({
      left,
      top,
      right: atX + halfW,
      bottom: atY + halfH,
      x: left,
      y: top,
      width,
      height,
      centerX: atX,
      centerY: atY
    });
  }

  function getSpeed() {
    return moveSpeed;
  }

  function setSpeed(nextSpeed) {
    assertFiniteNumber(nextSpeed, 'Player speed');
    if (nextSpeed < 0) {
      throw new RangeError('Player speed must be non-negative.');
    }
    moveSpeed = nextSpeed;
  }

  function getFacing() {
    return Object.freeze({ x: dirX, y: dirY });
  }

  function setFacing(nextDirX, nextDirY) {
    assertFiniteNumber(nextDirX, 'Facing x');
    assertFiniteNumber(nextDirY, 'Facing y');
    const len = Math.hypot(nextDirX, nextDirY);
    if (len > 0) {
      dirX = nextDirX / len;
      dirY = nextDirY / len;
    }
  }

  function isMoving() {
    return moving;
  }

  function setMoving(nextMoving) {
    moving = Boolean(nextMoving);
  }

  function advanceAnimation(dt, rate = PLAYER_CONFIG.animationSpeed) {
    if (typeof dt !== 'number' || !Number.isFinite(dt) || dt <= 0) {
      return;
    }
    if (moving) {
      animationTime += dt * rate;
    }
  }

  function reset(nextX = spawn.x, nextY = spawn.y) {
    assertFiniteNumber(nextX, 'Player reset x');
    assertFiniteNumber(nextY, 'Player reset y');
    posX = nextX;
    posY = nextY;
    velX = 0;
    velY = 0;
    dirX = spawn.facingX;
    dirY = spawn.facingY;
    moving = false;
    animationTime = 0;
  }

  function getSnapshot() {
    return Object.freeze({
      x: posX,
      y: posY,
      vx: velX,
      vy: velY,
      width,
      height,
      speed: moveSpeed,
      facingX: dirX,
      facingY: dirY,
      moving,
      animationTime
    });
  }

  return Object.freeze({
    getPosition,
    setPosition,
    getSpawn,
    setSpawn,
    getVelocity,
    setVelocity,
    getDimensions,
    getBounds,
    getSpeed,
    setSpeed,
    getFacing,
    setFacing,
    isMoving,
    setMoving,
    advanceAnimation,
    reset,
    getSnapshot
  });
}
