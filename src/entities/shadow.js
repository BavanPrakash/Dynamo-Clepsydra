import { PLAYER_CONFIG, SHADOW_CONFIG } from '../core/config.js';

function assertFiniteNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${label} must be a finite number, received ${value}.`);
  }
}

const DEFAULT_MAX_SAMPLES = 4096;
const TIME_EPSILON = 1e-9;

/**
 * Modular Shadow entity maintaining world coordinates, replay state,
 * bounded time-indexed player path history, and deterministic delayed interpolation.
 */
export function createShadow({
  x = PLAYER_CONFIG.spawnX,
  y = PLAYER_CONFIG.spawnY,
  width = SHADOW_CONFIG.width,
  height = SHADOW_CONFIG.height,
  facingX = 0,
  facingY = -1,
  delaySeconds = SHADOW_CONFIG.delaySeconds,
  maxHistorySeconds = SHADOW_CONFIG.maxHistorySeconds,
  maxSamples = DEFAULT_MAX_SAMPLES
} = {}) {
  assertFiniteNumber(x, 'Shadow spawn x');
  assertFiniteNumber(y, 'Shadow spawn y');
  assertFiniteNumber(width, 'Shadow width');
  assertFiniteNumber(height, 'Shadow height');
  assertFiniteNumber(facingX, 'Shadow facing x');
  assertFiniteNumber(facingY, 'Shadow facing y');
  assertFiniteNumber(delaySeconds, 'Shadow delaySeconds');
  assertFiniteNumber(maxHistorySeconds, 'Shadow maxHistorySeconds');
  assertFiniteNumber(maxSamples, 'Shadow maxSamples');

  if (width <= 0 || height <= 0) {
    throw new RangeError('Shadow dimensions must be positive.');
  }
  if (delaySeconds < 0) {
    throw new RangeError('Shadow delaySeconds must be non-negative.');
  }
  if (maxHistorySeconds <= 0 || maxHistorySeconds < delaySeconds) {
    throw new RangeError('Shadow maxHistorySeconds must be positive and >= delaySeconds.');
  }
  if (!Number.isInteger(maxSamples) || maxSamples < 2) {
    throw new RangeError('Shadow maxSamples must be an integer >= 2.');
  }

  const facingLen = Math.hypot(facingX, facingY);
  const initialFacing = {
    x: facingLen > 0 ? facingX / facingLen : 0,
    y: facingLen > 0 ? facingY / facingLen : -1
  };
  const spawn = { x, y };

  let posX = x;
  let posY = y;
  let prevX = x;
  let prevY = y;
  let dirX = initialFacing.x;
  let dirY = initialFacing.y;
  let moving = false;
  let active = false;
  let caught = false;
  let proximity = 0;
  let simulationTime = 0;

  /** @type {Array<{ t: number, x: number, y: number, facingX: number, facingY: number, moving: boolean }>} */
  const history = [];

  function pruneHistory() {
    if (history.length <= 1) {
      return;
    }

    const cutoffTime = simulationTime - maxHistorySeconds;
    if (cutoffTime > 0) {
      // Preserve the latest sample at or before cutoffTime so left-bracket interpolation stays valid.
      let keepFrom = 0;
      for (let i = 0; i < history.length - 1; i += 1) {
        if (history[i + 1].t <= cutoffTime) {
          keepFrom = i + 1;
        } else {
          break;
        }
      }
      if (keepFrom > 0) {
        history.splice(0, keepFrom);
      }
    }

    if (history.length > maxSamples) {
      history.splice(0, history.length - maxSamples);
    }
  }

  function recordSample(sample, dt = 0) {
    if (!sample || typeof sample !== 'object') {
      throw new TypeError('Path history sample must be an object.');
    }
    assertFiniteNumber(sample.x, 'Sample x');
    assertFiniteNumber(sample.y, 'Sample y');
    assertFiniteNumber(dt, 'Sample dt');

    if (dt < 0) {
      throw new RangeError(`Sample dt must be non-negative, received ${dt}.`);
    }

    let sampleFacingX = initialFacing.x;
    let sampleFacingY = initialFacing.y;
    if (sample.facingX !== undefined || sample.facingY !== undefined) {
      const rawFx = sample.facingX ?? initialFacing.x;
      const rawFy = sample.facingY ?? initialFacing.y;
      assertFiniteNumber(rawFx, 'Sample facingX');
      assertFiniteNumber(rawFy, 'Sample facingY');
      const len = Math.hypot(rawFx, rawFy);
      if (len > 0) {
        sampleFacingX = rawFx / len;
        sampleFacingY = rawFy / len;
      }
    } else if (history.length > 0) {
      const last = history[history.length - 1];
      sampleFacingX = last.facingX;
      sampleFacingY = last.facingY;
    }

    simulationTime += dt;

    const entry = Object.freeze({
      t: simulationTime,
      x: sample.x,
      y: sample.y,
      facingX: sampleFacingX,
      facingY: sampleFacingY,
      moving: Boolean(sample.moving)
    });

    history.push(entry);
    pruneHistory();
    return entry;
  }

  function getPositionAtTime(targetTime) {
    assertFiniteNumber(targetTime, 'Lookup targetTime');
    if (history.length === 0 || targetTime + TIME_EPSILON < history[0].t) {
      return null;
    }

    const effectiveTime = Math.max(history[0].t, targetTime);

    const lastIndex = history.length - 1;
    if (effectiveTime >= history[lastIndex].t) {
      const last = history[lastIndex];
      return Object.freeze({
        t: effectiveTime,
        x: last.x,
        y: last.y,
        facingX: last.facingX,
        facingY: last.facingY,
        moving: last.moving
      });
    }

    // Binary search for largest index where history[index].t <= effectiveTime.
    let low = 0;
    let high = lastIndex;
    while (low < high) {
      const mid = Math.ceil((low + high) / 2);
      if (history[mid].t <= effectiveTime) {
        low = mid;
      } else {
        high = mid - 1;
      }
    }

    const s0 = history[low];
    const s1 = history[low + 1];
    if (!s1) {
      return Object.freeze({
        t: effectiveTime,
        x: s0.x,
        y: s0.y,
        facingX: s0.facingX,
        facingY: s0.facingY,
        moving: s0.moving
      });
    }

    const span = s1.t - s0.t;
    if (span <= 0 || !Number.isFinite(span)) {
      return Object.freeze({
        t: effectiveTime,
        x: s0.x,
        y: s0.y,
        facingX: s0.facingX,
        facingY: s0.facingY,
        moving: s0.moving
      });
    }

    const alpha = Math.max(0, Math.min(1, (effectiveTime - s0.t) / span));
    const ix = s0.x === s1.x ? s0.x : s0.x + (s1.x - s0.x) * alpha;
    const iy = s0.y === s1.y ? s0.y : s0.y + (s1.y - s0.y) * alpha;
    const dx = s1.x - s0.x;
    const dy = s1.y - s0.y;
    const segLen = Math.hypot(dx, dy);

    const interpFacingX = segLen > 0 ? dx / segLen : s0.facingX;
    const interpFacingY = segLen > 0 ? dy / segLen : s0.facingY;
    const interpMoving = segLen > 0 && (s0.moving || s1.moving);

    return Object.freeze({
      t: effectiveTime,
      x: ix,
      y: iy,
      facingX: interpFacingX,
      facingY: interpFacingY,
      moving: interpMoving
    });
  }

  function getDelayedPosition(customDelay = delaySeconds) {
    assertFiniteNumber(customDelay, 'Delay seconds');
    if (customDelay < 0) {
      throw new RangeError(`Delay seconds must be non-negative, received ${customDelay}.`);
    }
    if (simulationTime + TIME_EPSILON < customDelay || history.length === 0) {
      return null;
    }
    return getPositionAtTime(Math.max(0, simulationTime - customDelay));
  }

  function applyDelayedReplay(customDelay = delaySeconds) {
    const delayed = getDelayedPosition(customDelay);
    if (!delayed) {
      active = false;
      moving = false;
      return null;
    }

    prevX = posX;
    prevY = posY;
    posX = delayed.x;
    posY = delayed.y;
    dirX = delayed.facingX;
    dirY = delayed.facingY;
    moving = delayed.moving;
    active = true;
    return delayed;
  }

  function getPosition() {
    return Object.freeze({ x: posX, y: posY });
  }

  function getPreviousPosition() {
    return Object.freeze({ x: prevX, y: prevY });
  }

  function setPosition(nextX, nextY) {
    assertFiniteNumber(nextX, 'Shadow x');
    assertFiniteNumber(nextY, 'Shadow y');
    prevX = posX;
    prevY = posY;
    posX = nextX;
    posY = nextY;
  }

  function getDimensions() {
    return Object.freeze({ width, height });
  }

  function getBounds(atX = posX, atY = posY) {
    assertFiniteNumber(atX, 'Shadow bounds x');
    assertFiniteNumber(atY, 'Shadow bounds y');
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

  function getFacing() {
    return Object.freeze({ x: dirX, y: dirY });
  }

  function setFacing(nextDirX, nextDirY) {
    assertFiniteNumber(nextDirX, 'Shadow facing x');
    assertFiniteNumber(nextDirY, 'Shadow facing y');
    const len = Math.hypot(nextDirX, nextDirY);
    if (len > 0) {
      dirX = nextDirX / len;
      dirY = nextDirY / len;
    }
  }

  function setMoving(nextMoving) {
    moving = Boolean(nextMoving);
  }

  function setActive(nextActive) {
    active = Boolean(nextActive);
  }

  function setCaught(nextCaught) {
    caught = Boolean(nextCaught);
  }

  function setProximity(value) {
    assertFiniteNumber(value, 'Shadow proximity');
    proximity = Math.max(0, Math.min(1, value));
  }

  function reset(nextX = spawn.x, nextY = spawn.y) {
    assertFiniteNumber(nextX, 'Shadow reset x');
    assertFiniteNumber(nextY, 'Shadow reset y');
    history.length = 0;
    simulationTime = 0;
    posX = nextX;
    posY = nextY;
    prevX = nextX;
    prevY = nextY;
    dirX = initialFacing.x;
    dirY = initialFacing.y;
    moving = false;
    active = false;
    caught = false;
    proximity = 0;
  }

  function getSnapshot() {
    return Object.freeze({
      x: posX,
      y: posY,
      previousX: prevX,
      previousY: prevY,
      width,
      height,
      facingX: dirX,
      facingY: dirY,
      moving,
      active,
      caught,
      proximity,
      simulationTime,
      delaySeconds,
      historyLength: history.length
    });
  }

  return Object.freeze({
    recordSample,
    getPositionAtTime,
    getDelayedPosition,
    applyDelayedReplay,
    getHistory: () => Object.freeze([...history]),
    getPosition,
    getPreviousPosition,
    setPosition,
    getDimensions,
    getBounds,
    getFacing,
    setFacing,
    isMoving: () => moving,
    setMoving,
    isActive: () => active,
    setActive,
    isCaught: () => caught,
    setCaught,
    getProximity: () => proximity,
    setProximity,
    getSimulationTime: () => simulationTime,
    getDelaySeconds: () => delaySeconds,
    getMaxHistorySeconds: () => maxHistorySeconds,
    reset,
    getSnapshot
  });
}
