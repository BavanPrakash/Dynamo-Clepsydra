import { GAME_CONFIG, WORLD_CONFIG } from '../core/config.js';

const ALLOWED_TOP_KEYS = new Set([
  'id',
  'worldBounds',
  'walkableBounds',
  'floor',
  'structures',
  'machinery',
  'lighting',
  'atmosphere',
  'foreground'
]);

const ALLOWED_BOUNDS_KEYS = new Set(['minX', 'minY', 'maxX', 'maxY']);
const ALLOWED_FLOOR_KEYS = new Set(['tileSize', 'seed', 'drainageChannels', 'turbinePit']);
const ALLOWED_STRUCTURES_KEYS = new Set(['platforms', 'pillars']);
const ALLOWED_MACHINERY_KEYS = new Set([
  'pipes',
  'manifolds',
  'stator',
  'conduits',
  'gears',
  'coils'
]);
const ALLOWED_LIGHTING_KEYS = new Set([
  'enableShadows',
  'enableLights',
  'ambientOpacity',
  'glowIntensity',
  'platformShadows',
  'pillarShadows',
  'turbineBloom',
  'coilLights',
  'sconces'
]);
const ALLOWED_ATMOSPHERE_KEYS = new Set(['fogOpacity', 'fogSpeed', 'particleCount', 'seed']);
const ALLOWED_FOREGROUND_KEYS = new Set(['cornerTrusses']);

function assertPlainObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${label} must be a plain object.`);
  }
}

function assertAllowedKeys(obj, allowed, label) {
  const keys = Object.keys(obj);
  for (let i = 0; i < keys.length; i += 1) {
    if (!allowed.has(keys[i])) {
      throw new RangeError(`Unknown ${label} property: "${keys[i]}".`);
    }
  }
}

function assertFiniteNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${label} must be a finite number, received ${value}.`);
  }
}

function assertNonNegativeNumber(value, label) {
  assertFiniteNumber(value, label);
  if (value < 0) {
    throw new RangeError(`${label} must be non-negative, received ${value}.`);
  }
}

function assertPositiveNumber(value, label) {
  assertFiniteNumber(value, label);
  if (value <= 0) {
    throw new RangeError(`${label} must be positive, received ${value}.`);
  }
}

function assertBoolean(value, label) {
  if (typeof value !== 'boolean') {
    throw new TypeError(`${label} must be a boolean, received ${value}.`);
  }
}

function normalizeBounds(raw, fallback, label) {
  const src = raw ?? fallback;
  assertPlainObject(src, label);
  assertAllowedKeys(src, ALLOWED_BOUNDS_KEYS, label);
  const minX = src.minX;
  const minY = src.minY;
  const maxX = src.maxX;
  const maxY = src.maxY;
  assertFiniteNumber(minX, `${label}.minX`);
  assertFiniteNumber(minY, `${label}.minY`);
  assertFiniteNumber(maxX, `${label}.maxX`);
  assertFiniteNumber(maxY, `${label}.maxY`);
  if (maxX <= minX || maxY <= minY) {
    throw new RangeError(`${label} must have maxX > minX and maxY > minY.`);
  }
  return Object.freeze({ minX, minY, maxX, maxY });
}

function normalizeArray(raw, label, itemNormalizer, defaultItems) {
  if (raw === undefined) {
    return Object.freeze(defaultItems.map((item, idx) => itemNormalizer(item, `${label}[${idx}]`)));
  }
  if (!Array.isArray(raw)) {
    throw new TypeError(`${label} must be an array.`);
  }
  return Object.freeze(raw.map((item, idx) => itemNormalizer(item, `${label}[${idx}]`)));
}

function normalizeRect(raw, label) {
  assertPlainObject(raw, label);
  assertFiniteNumber(raw.x, `${label}.x`);
  assertFiniteNumber(raw.y, `${label}.y`);
  assertNonNegativeNumber(raw.width, `${label}.width`);
  assertNonNegativeNumber(raw.height, `${label}.height`);
  return Object.freeze({ x: raw.x, y: raw.y, width: raw.width, height: raw.height });
}

function normalizePillar(raw, label) {
  assertPlainObject(raw, label);
  assertFiniteNumber(raw.x, `${label}.x`);
  assertFiniteNumber(raw.y, `${label}.y`);
  const size = raw.size ?? 36;
  assertPositiveNumber(size, `${label}.size`);
  return Object.freeze({ x: raw.x, y: raw.y, size });
}

function normalizePipe(raw, label) {
  assertPlainObject(raw, label);
  assertFiniteNumber(raw.x1, `${label}.x1`);
  assertFiniteNumber(raw.y1, `${label}.y1`);
  assertFiniteNumber(raw.x2, `${label}.x2`);
  assertFiniteNumber(raw.y2, `${label}.y2`);
  const thickness = raw.thickness ?? 9;
  assertPositiveNumber(thickness, `${label}.thickness`);
  let flanges = Object.freeze([]);
  if (raw.flanges !== undefined) {
    if (!Array.isArray(raw.flanges)) {
      throw new TypeError(`${label}.flanges must be an array.`);
    }
    flanges = Object.freeze(
      raw.flanges.map((f, idx) => {
        if (typeof f === 'number') {
          assertFiniteNumber(f, `${label}.flanges[${idx}]`);
          return Object.freeze({ x: f, y: raw.y1, horizontal: true, size: 16 });
        }
        assertPlainObject(f, `${label}.flanges[${idx}]`);
        assertFiniteNumber(f.x, `${label}.flanges[${idx}].x`);
        assertFiniteNumber(f.y, `${label}.flanges[${idx}].y`);
        const horizontal = f.horizontal ?? true;
        assertBoolean(horizontal, `${label}.flanges[${idx}].horizontal`);
        const size = f.size ?? 16;
        assertPositiveNumber(size, `${label}.flanges[${idx}].size`);
        return Object.freeze({ x: f.x, y: f.y, horizontal, size });
      })
    );
  }
  return Object.freeze({ x1: raw.x1, y1: raw.y1, x2: raw.x2, y2: raw.y2, thickness, flanges });
}

function normalizePoint(raw, label) {
  assertPlainObject(raw, label);
  assertFiniteNumber(raw.x, `${label}.x`);
  assertFiniteNumber(raw.y, `${label}.y`);
  return Object.freeze({ x: raw.x, y: raw.y });
}

function normalizeConduit(raw, label) {
  assertPlainObject(raw, label);
  assertFiniteNumber(raw.x1, `${label}.x1`);
  assertFiniteNumber(raw.y1, `${label}.y1`);
  assertFiniteNumber(raw.x2, `${label}.x2`);
  assertFiniteNumber(raw.y2, `${label}.y2`);
  return Object.freeze({ x1: raw.x1, y1: raw.y1, x2: raw.x2, y2: raw.y2 });
}

function normalizeGear(raw, label) {
  assertPlainObject(raw, label);
  assertFiniteNumber(raw.x, `${label}.x`);
  assertFiniteNumber(raw.y, `${label}.y`);
  const radius = raw.radius ?? 24;
  const teeth = raw.teeth ?? 10;
  const speed = raw.speed ?? 0.45;
  const phase = raw.phase ?? 0;
  const variant = raw.variant ?? 'brass';
  assertPositiveNumber(radius, `${label}.radius`);
  assertPositiveNumber(teeth, `${label}.teeth`);
  assertFiniteNumber(speed, `${label}.speed`);
  assertFiniteNumber(phase, `${label}.phase`);
  if (variant !== 'brass' && variant !== 'copper') {
    throw new RangeError(`${label}.variant must be "brass" or "copper", received "${variant}".`);
  }
  return Object.freeze({ x: raw.x, y: raw.y, radius, teeth, speed, phase, variant });
}

function normalizeCoil(raw, label) {
  assertPlainObject(raw, label);
  assertFiniteNumber(raw.x, `${label}.x`);
  assertFiniteNumber(raw.y, `${label}.y`);
  const invertPulse = raw.invertPulse ?? false;
  assertBoolean(invertPulse, `${label}.invertPulse`);
  return Object.freeze({ x: raw.x, y: raw.y, invertPulse });
}

function normalizeLightSpot(raw, label, defaultSize) {
  assertPlainObject(raw, label);
  assertFiniteNumber(raw.x, `${label}.x`);
  assertFiniteNumber(raw.y, `${label}.y`);
  const size = raw.size ?? defaultSize;
  assertPositiveNumber(size, `${label}.size`);
  return Object.freeze({ x: raw.x, y: raw.y, size });
}

function buildDefaultGeometry(worldBounds, walkableBounds) {
  const minX = worldBounds.minX;
  const minY = worldBounds.minY;
  const maxX = worldBounds.maxX;
  const maxY = worldBounds.maxY;
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const floorW = walkableBounds.maxX - walkableBounds.minX;
  const floorH = walkableBounds.maxY - walkableBounds.minY;

  return {
    drainageChannels: [
      { x: cx - 18, y: walkableBounds.minY, width: 36, height: floorH },
      { x: walkableBounds.minX, y: cy - 16, width: floorW, height: 32 }
    ],
    turbinePit: { x: cx, y: cy, radius: 51, ringRadii: [148, 118, 84, 52] },
    platforms: [
      { x: minX + 108, y: cy - 92, width: 128, height: 184 },
      { x: maxX - 236, y: cy - 92, width: 128, height: 184 }
    ],
    pillars: [
      { x: minX + 132, y: minY + 102, size: 36 },
      { x: maxX - 132, y: minY + 102, size: 36 },
      { x: minX + 132, y: maxY - 102, size: 36 },
      { x: maxX - 132, y: maxY - 102, size: 36 }
    ],
    pipes: [
      { x1: minX + 236, y1: cy - 36, x2: cx - 138, y2: cy - 36, thickness: 9, flanges: [{ x: minX + 274, y: cy - 36, horizontal: true, size: 16 }] },
      { x1: minX + 236, y1: cy + 36, x2: cx - 138, y2: cy + 36, thickness: 9, flanges: [{ x: minX + 274, y: cy + 36, horizontal: true, size: 16 }] },
      { x1: cx + 138, y1: cy - 36, x2: maxX - 236, y2: cy - 36, thickness: 9, flanges: [{ x: maxX - 274, y: cy - 36, horizontal: true, size: 16 }] },
      { x1: cx + 138, y1: cy + 36, x2: maxX - 236, y2: cy + 36, thickness: 9, flanges: [{ x: maxX - 274, y: cy + 36, horizontal: true, size: 16 }] }
    ],
    manifolds: [
      { x: cx - 110, y: minY + 62 },
      { x: cx + 110, y: minY + 62 },
      { x: cx - 110, y: maxY - 62 },
      { x: cx + 110, y: maxY - 62 }
    ],
    stator: { x: cx, y: cy, radius: 48, rotorRadius: 32, rotorTeeth: 12, rotorSpeed: 0.3 },
    conduits: [
      { x1: cx, y1: minY + 54, x2: cx, y2: cy - 54 },
      { x1: cx, y1: cy + 54, x2: cx, y2: maxY - 54 },
      { x1: minX + 68, y1: cy, x2: cx - 54, y2: cy },
      { x1: cx + 54, y1: cy, x2: maxX - 68, y2: cy }
    ],
    gears: [
      { x: minX + 172, y: cy - 46, radius: 24, teeth: 10, speed: 0.45, phase: 0, variant: 'brass' },
      { x: minX + 172, y: cy, radius: 18, teeth: 8, speed: -0.5625, phase: 0.2, variant: 'copper' },
      { x: maxX - 172, y: cy, radius: 18, teeth: 8, speed: 0.5625, phase: 0, variant: 'copper' },
      { x: maxX - 172, y: cy + 46, radius: 24, teeth: 10, speed: -0.45, phase: 0.15, variant: 'brass' }
    ],
    coils: [
      { x: cx - 104, y: cy - 104 * 0.68, invertPulse: false },
      { x: cx + 104, y: cy - 104 * 0.68, invertPulse: true },
      { x: cx - 104, y: cy + 104 * 0.68, invertPulse: true },
      { x: cx + 104, y: cy + 104 * 0.68, invertPulse: false }
    ]
  };
}

/**
 * Validates and normalizes a data-driven WorldLayout descriptor into an immutable
 * structure consumed by the world rendering layers. Falls back cleanly to the
 * canonical 960x540 Dark Industrial Fantasy chamber geometry for unspecified fields.
 */
export function normalizeWorldLayout(rawLayout = null) {
  if (rawLayout === null || rawLayout === undefined) {
    return DEFAULT_WORLD_LAYOUT;
  }

  assertPlainObject(rawLayout, 'worldLayout');
  assertAllowedKeys(rawLayout, ALLOWED_TOP_KEYS, 'worldLayout');

  const id = rawLayout.id !== undefined ? String(rawLayout.id) : 'default';
  if (id.length === 0) {
    throw new RangeError('worldLayout.id must be a non-empty string.');
  }

  const worldBounds = normalizeBounds(
    rawLayout.worldBounds,
    { minX: 0, minY: 0, maxX: GAME_CONFIG.canvasWidth, maxY: GAME_CONFIG.canvasHeight },
    'worldLayout.worldBounds'
  );

  const defaultWalkableFallback = {
    minX: worldBounds.minX + Math.min(56, (worldBounds.maxX - worldBounds.minX) * 0.15),
    minY: worldBounds.minY + Math.min(44, (worldBounds.maxY - worldBounds.minY) * 0.15),
    maxX: worldBounds.maxX - Math.min(56, (worldBounds.maxX - worldBounds.minX) * 0.15),
    maxY: worldBounds.maxY - Math.min(44, (worldBounds.maxY - worldBounds.minY) * 0.15)
  };
  const walkableBounds = normalizeBounds(
    rawLayout.walkableBounds,
    rawLayout.worldBounds === undefined ? WORLD_CONFIG.bounds : defaultWalkableFallback,
    'worldLayout.walkableBounds'
  );
  if (
    walkableBounds.minX < worldBounds.minX ||
    walkableBounds.minY < worldBounds.minY ||
    walkableBounds.maxX > worldBounds.maxX ||
    walkableBounds.maxY > worldBounds.maxY
  ) {
    throw new RangeError('worldLayout.walkableBounds must lie within worldLayout.worldBounds.');
  }

  const defaults = buildDefaultGeometry(worldBounds, walkableBounds);

  // Floor section
  const rawFloor = rawLayout.floor ?? {};
  assertPlainObject(rawFloor, 'worldLayout.floor');
  assertAllowedKeys(rawFloor, ALLOWED_FLOOR_KEYS, 'worldLayout.floor');
  const tileSize = rawFloor.tileSize ?? 40;
  const floorSeed = rawFloor.seed ?? 1337;
  assertPositiveNumber(tileSize, 'worldLayout.floor.tileSize');
  assertFiniteNumber(floorSeed, 'worldLayout.floor.seed');
  const drainageChannels = normalizeArray(
    rawFloor.drainageChannels,
    'worldLayout.floor.drainageChannels',
    normalizeRect,
    defaults.drainageChannels
  );

  let turbinePit = null;
  if (rawFloor.turbinePit !== null) {
    const srcPit = rawFloor.turbinePit ?? defaults.turbinePit;
    assertPlainObject(srcPit, 'worldLayout.floor.turbinePit');
    assertFiniteNumber(srcPit.x, 'worldLayout.floor.turbinePit.x');
    assertFiniteNumber(srcPit.y, 'worldLayout.floor.turbinePit.y');
    const radius = srcPit.radius ?? 51;
    assertPositiveNumber(radius, 'worldLayout.floor.turbinePit.radius');
    const ringRadiiSrc = srcPit.ringRadii ?? [148, 118, 84, 52];
    if (!Array.isArray(ringRadiiSrc)) {
      throw new TypeError('worldLayout.floor.turbinePit.ringRadii must be an array.');
    }
    const ringRadii = Object.freeze(
      ringRadiiSrc.map((r, idx) => {
        assertPositiveNumber(r, `worldLayout.floor.turbinePit.ringRadii[${idx}]`);
        return r;
      })
    );
    turbinePit = Object.freeze({ x: srcPit.x, y: srcPit.y, radius, ringRadii });
  }

  // Structures section
  const rawStructures = rawLayout.structures ?? {};
  assertPlainObject(rawStructures, 'worldLayout.structures');
  assertAllowedKeys(rawStructures, ALLOWED_STRUCTURES_KEYS, 'worldLayout.structures');
  const platforms = normalizeArray(
    rawStructures.platforms,
    'worldLayout.structures.platforms',
    normalizeRect,
    defaults.platforms
  );
  const pillars = normalizeArray(
    rawStructures.pillars,
    'worldLayout.structures.pillars',
    normalizePillar,
    defaults.pillars
  );

  // Machinery section
  const rawMachinery = rawLayout.machinery ?? {};
  assertPlainObject(rawMachinery, 'worldLayout.machinery');
  assertAllowedKeys(rawMachinery, ALLOWED_MACHINERY_KEYS, 'worldLayout.machinery');
  const pipes = normalizeArray(rawMachinery.pipes, 'worldLayout.machinery.pipes', normalizePipe, defaults.pipes);
  const manifolds = normalizeArray(
    rawMachinery.manifolds,
    'worldLayout.machinery.manifolds',
    normalizePoint,
    defaults.manifolds
  );
  let stator = null;
  if (rawMachinery.stator !== null) {
    const srcStator = rawMachinery.stator ?? defaults.stator;
    assertPlainObject(srcStator, 'worldLayout.machinery.stator');
    assertFiniteNumber(srcStator.x, 'worldLayout.machinery.stator.x');
    assertFiniteNumber(srcStator.y, 'worldLayout.machinery.stator.y');
    const radius = srcStator.radius ?? 48;
    const rotorRadius = srcStator.rotorRadius ?? 32;
    const rotorTeeth = srcStator.rotorTeeth ?? 12;
    const rotorSpeed = srcStator.rotorSpeed ?? 0.3;
    assertPositiveNumber(radius, 'worldLayout.machinery.stator.radius');
    assertPositiveNumber(rotorRadius, 'worldLayout.machinery.stator.rotorRadius');
    assertPositiveNumber(rotorTeeth, 'worldLayout.machinery.stator.rotorTeeth');
    assertFiniteNumber(rotorSpeed, 'worldLayout.machinery.stator.rotorSpeed');
    stator = Object.freeze({ x: srcStator.x, y: srcStator.y, radius, rotorRadius, rotorTeeth, rotorSpeed });
  }
  const conduits = normalizeArray(
    rawMachinery.conduits,
    'worldLayout.machinery.conduits',
    normalizeConduit,
    defaults.conduits
  );
  const gears = normalizeArray(rawMachinery.gears, 'worldLayout.machinery.gears', normalizeGear, defaults.gears);
  const coils = normalizeArray(rawMachinery.coils, 'worldLayout.machinery.coils', normalizeCoil, defaults.coils);

  // Lighting section (derives shadows, sconces, and coil lights from structures/machinery unless overridden)
  const rawLighting = rawLayout.lighting ?? {};
  assertPlainObject(rawLighting, 'worldLayout.lighting');
  assertAllowedKeys(rawLighting, ALLOWED_LIGHTING_KEYS, 'worldLayout.lighting');
  const enableShadows = rawLighting.enableShadows ?? true;
  const enableLights = rawLighting.enableLights ?? true;
  const ambientOpacity = rawLighting.ambientOpacity ?? 0.42;
  const glowIntensity = rawLighting.glowIntensity ?? 0.55;
  assertBoolean(enableShadows, 'worldLayout.lighting.enableShadows');
  assertBoolean(enableLights, 'worldLayout.lighting.enableLights');
  assertNonNegativeNumber(ambientOpacity, 'worldLayout.lighting.ambientOpacity');
  assertNonNegativeNumber(glowIntensity, 'worldLayout.lighting.glowIntensity');
  if (ambientOpacity > 1) {
    throw new RangeError('worldLayout.lighting.ambientOpacity must be <= 1.');
  }

  const platformShadows = normalizeArray(
    rawLighting.platformShadows,
    'worldLayout.lighting.platformShadows',
    normalizeRect,
    platforms.map((p) => ({ x: p.x + 8, y: p.y + 8, width: p.width, height: p.height }))
  );
  const pillarShadows = normalizeArray(
    rawLighting.pillarShadows,
    'worldLayout.lighting.pillarShadows',
    normalizeRect,
    pillars.map((p) => ({ x: p.x - 12, y: p.y - 10, width: p.size + 2, height: p.size + 2 }))
  );
  let turbineBloom = null;
  if (rawLighting.turbineBloom !== null) {
    const defaultBloom = turbinePit ? { x: turbinePit.x, y: turbinePit.y, size: 240 } : null;
    const srcBloom = rawLighting.turbineBloom ?? defaultBloom;
    if (srcBloom) {
      turbineBloom = normalizeLightSpot(srcBloom, 'worldLayout.lighting.turbineBloom', 240);
    }
  }
  const coilLights = normalizeArray(
    rawLighting.coilLights,
    'worldLayout.lighting.coilLights',
    (item, label) => normalizeLightSpot(item, label, 125),
    coils.map((c) => ({ x: c.x, y: c.y, size: 125 }))
  );
  const sconces = normalizeArray(
    rawLighting.sconces,
    'worldLayout.lighting.sconces',
    (item, label) => normalizeLightSpot(item, label, 130),
    pillars.map((p) => ({ x: p.x, y: p.y, size: 130 }))
  );

  // Atmosphere section
  const rawAtmosphere = rawLayout.atmosphere ?? {};
  assertPlainObject(rawAtmosphere, 'worldLayout.atmosphere');
  assertAllowedKeys(rawAtmosphere, ALLOWED_ATMOSPHERE_KEYS, 'worldLayout.atmosphere');
  const fogOpacity = rawAtmosphere.fogOpacity ?? 0.22;
  const fogSpeed = rawAtmosphere.fogSpeed ?? 12;
  const particleCount = rawAtmosphere.particleCount ?? 32;
  const atmosphereSeed = rawAtmosphere.seed ?? 9021;
  assertNonNegativeNumber(fogOpacity, 'worldLayout.atmosphere.fogOpacity');
  assertFiniteNumber(fogSpeed, 'worldLayout.atmosphere.fogSpeed');
  assertNonNegativeNumber(particleCount, 'worldLayout.atmosphere.particleCount');
  assertFiniteNumber(atmosphereSeed, 'worldLayout.atmosphere.seed');

  // Foreground section
  const rawForeground = rawLayout.foreground ?? {};
  assertPlainObject(rawForeground, 'worldLayout.foreground');
  assertAllowedKeys(rawForeground, ALLOWED_FOREGROUND_KEYS, 'worldLayout.foreground');
  const cornerTrusses = rawForeground.cornerTrusses ?? true;
  assertBoolean(cornerTrusses, 'worldLayout.foreground.cornerTrusses');

  return Object.freeze({
    id,
    worldBounds,
    walkableBounds,
    floor: Object.freeze({
      tileSize,
      seed: floorSeed,
      drainageChannels,
      turbinePit
    }),
    structures: Object.freeze({
      platforms,
      pillars
    }),
    machinery: Object.freeze({
      pipes,
      manifolds,
      stator,
      conduits,
      gears,
      coils
    }),
    lighting: Object.freeze({
      enableShadows,
      enableLights,
      ambientOpacity,
      glowIntensity,
      platformShadows,
      pillarShadows,
      turbineBloom,
      coilLights,
      sconces
    }),
    atmosphere: Object.freeze({
      fogOpacity,
      fogSpeed,
      particleCount: Math.min(Math.floor(particleCount), 64),
      seed: atmosphereSeed
    }),
    foreground: Object.freeze({
      cornerTrusses
    })
  });
}

export const DEFAULT_WORLD_LAYOUT = normalizeWorldLayout({
  id: 'default-chamber',
  worldBounds: {
    minX: 0,
    minY: 0,
    maxX: GAME_CONFIG.canvasWidth,
    maxY: GAME_CONFIG.canvasHeight
  },
  walkableBounds: { ...WORLD_CONFIG.bounds }
});
