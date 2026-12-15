function assertPlainObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${label} must be a plain object.`);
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
    throw new RangeError(`${label} must be >= 0, received ${value}.`);
  }
}

function assertPositiveNumber(value, label) {
  assertFiniteNumber(value, label);
  if (value <= 0) {
    throw new RangeError(`${label} must be > 0, received ${value}.`);
  }
}

function assertAllowedKeys(obj, allowedKeys, label) {
  const keys = Object.keys(obj);
  for (let i = 0; i < keys.length; i += 1) {
    if (!allowedKeys.has(keys[i])) {
      throw new RangeError(`Unknown ${label} property: "${keys[i]}".`);
    }
  }
}

function normalizeBounds(rawBounds, fallbackBounds, label) {
  const src = rawBounds ?? fallbackBounds;
  assertPlainObject(src, label);
  assertAllowedKeys(src, BOUNDS_KEYS, label);

  assertFiniteNumber(src.minX, `${label}.minX`);
  assertFiniteNumber(src.minY, `${label}.minY`);
  assertFiniteNumber(src.maxX, `${label}.maxX`);
  assertFiniteNumber(src.maxY, `${label}.maxY`);

  if (src.maxX <= src.minX || src.maxY <= src.minY) {
    throw new RangeError(`${label} maxX/maxY must be greater than minX/minY.`);
  }

  return Object.freeze({
    minX: src.minX,
    minY: src.minY,
    maxX: src.maxX,
    maxY: src.maxY
  });
}

function normalizeRectList(list, label) {
  if (!Array.isArray(list)) {
    throw new TypeError(`${label} must be an array.`);
  }
  return Object.freeze(
    list.map((item, idx) => {
      assertPlainObject(item, `${label}[${idx}]`);
      assertAllowedKeys(item, RECT_KEYS, `${label}[${idx}]`);
      assertFiniteNumber(item.x, `${label}[${idx}].x`);
      assertFiniteNumber(item.y, `${label}[${idx}].y`);
      assertPositiveNumber(item.width, `${label}[${idx}].width`);
      assertPositiveNumber(item.height, `${label}[${idx}].height`);
      return Object.freeze({
        x: item.x,
        y: item.y,
        width: item.width,
        height: item.height
      });
    })
  );
}

function normalizePillars(list, label) {
  if (!Array.isArray(list)) {
    throw new TypeError(`${label} must be an array.`);
  }
  return Object.freeze(
    list.map((item, idx) => {
      assertPlainObject(item, `${label}[${idx}]`);
      assertAllowedKeys(item, PILLAR_KEYS, `${label}[${idx}]`);
      assertFiniteNumber(item.x, `${label}[${idx}].x`);
      assertFiniteNumber(item.y, `${label}[${idx}].y`);
      const size = item.size ?? 36;
      assertPositiveNumber(size, `${label}[${idx}].size`);
      const id = item.id ?? `pillar-${idx}`;
      if (typeof id !== 'string' || id.length === 0) {
        throw new TypeError(`${label}[${idx}].id must be a non-empty string.`);
      }
      return Object.freeze({
        id,
        x: item.x,
        y: item.y,
        size
      });
    })
  );
}

function normalizeLines(list, label, withThickness = false) {
  if (!Array.isArray(list)) {
    throw new TypeError(`${label} must be an array.`);
  }
  const allowed = withThickness ? PIPE_KEYS : LINE_KEYS;
  return Object.freeze(
    list.map((item, idx) => {
      assertPlainObject(item, `${label}[${idx}]`);
      assertAllowedKeys(item, allowed, `${label}[${idx}]`);
      assertFiniteNumber(item.x1, `${label}[${idx}].x1`);
      assertFiniteNumber(item.y1, `${label}[${idx}].y1`);
      assertFiniteNumber(item.x2, `${label}[${idx}].x2`);
      assertFiniteNumber(item.y2, `${label}[${idx}].y2`);
      if (withThickness) {
        const thickness = item.thickness ?? 9;
        assertPositiveNumber(thickness, `${label}[${idx}].thickness`);
        return Object.freeze({
          x1: item.x1,
          y1: item.y1,
          x2: item.x2,
          y2: item.y2,
          thickness
        });
      }
      return Object.freeze({
        x1: item.x1,
        y1: item.y1,
        x2: item.x2,
        y2: item.y2
      });
    })
  );
}

function normalizePointList(list, label) {
  if (!Array.isArray(list)) {
    throw new TypeError(`${label} must be an array.`);
  }
  return Object.freeze(
    list.map((item, idx) => {
      assertPlainObject(item, `${label}[${idx}]`);
      assertAllowedKeys(item, POINT_KEYS, `${label}[${idx}]`);
      assertFiniteNumber(item.x, `${label}[${idx}].x`);
      assertFiniteNumber(item.y, `${label}[${idx}].y`);
      return Object.freeze({
        x: item.x,
        y: item.y
      });
    })
  );
}

const TOP_LEVEL_KEYS = new Set([
  'id',
  'worldBounds',
  'walkableBounds',
  'background',
  'floor',
  'structures',
  'machinery',
  'lighting',
  'atmosphere',
  'foreground'
]);
const BOUNDS_KEYS = new Set(['minX', 'minY', 'maxX', 'maxY']);
const RECT_KEYS = new Set(['x', 'y', 'width', 'height']);
const PILLAR_KEYS = new Set(['id', 'x', 'y', 'size']);
const LINE_KEYS = new Set(['x1', 'y1', 'x2', 'y2']);
const PIPE_KEYS = new Set(['x1', 'y1', 'x2', 'y2', 'thickness']);
const POINT_KEYS = new Set(['x', 'y']);
const FLANGE_KEYS = new Set(['x', 'y', 'horizontal', 'size']);
const GEAR_KEYS = new Set(['x', 'y', 'radius', 'teeth', 'speed', 'phase', 'variant']);
const COIL_KEYS = new Set(['x', 'y', 'invertPulse']);
const BLOOM_KEYS = new Set(['x', 'y', 'size']);
const TURBINE_PIT_KEYS = new Set(['x', 'y', 'radius', 'ringRadii', 'tickCount']);
const STATOR_KEYS = new Set(['x', 'y', 'radius', 'rotorRadius', 'rotorTeeth', 'rotorSpeed']);
const BACKGROUND_KEYS = new Set(['enableButtresses', 'buttressSpacingX', 'buttressSpacingY']);
const FLOOR_KEYS = new Set(['tileSize', 'seed', 'drainageChannels', 'turbinePit']);
const STRUCTURES_KEYS = new Set(['wallThickness', 'platforms', 'pillars']);
const MACHINERY_KEYS = new Set(['pipes', 'flanges', 'manifolds', 'stator', 'conduits', 'gears', 'coils']);
const LIGHTING_KEYS = new Set([
  'enableShadows',
  'enableLights',
  'ambientOpacity',
  'glowIntensity',
  'turbineBlooms',
  'coilLights',
  'sconces',
  'platformShadows',
  'pillarShadows'
]);
const ATMOSPHERE_KEYS = new Set(['fogOpacity', 'fogSpeed', 'particleCount', 'seed', 'bounds']);
const FOREGROUND_KEYS = new Set(['cornerTrusses']);

/**
 * Default 960x540 Dark Industrial Fantasy chamber layout preserving the exact
 * coordinates of the standalone demo chamber.
 */
export const DEFAULT_WORLD_LAYOUT = Object.freeze({
  id: 'default-demo-chamber',
  worldBounds: Object.freeze({ minX: 0, minY: 0, maxX: 960, maxY: 540 }),
  walkableBounds: Object.freeze({ minX: 56, minY: 44, maxX: 904, maxY: 496 }),
  background: Object.freeze({
    enableButtresses: true,
    buttressSpacingX: 120,
    buttressSpacingY: 108
  }),
  floor: Object.freeze({
    tileSize: 40,
    seed: 1337,
    drainageChannels: Object.freeze([
      Object.freeze({ x: 462, y: 44, width: 36, height: 452 }),
      Object.freeze({ x: 56, y: 254, width: 848, height: 32 })
    ]),
    turbinePit: Object.freeze({
      x: 480,
      y: 270,
      radius: 51,
      ringRadii: Object.freeze([148, 118, 84, 52]),
      tickCount: 24
    })
  }),
  structures: Object.freeze({
    wallThickness: 22,
    platforms: Object.freeze([
      Object.freeze({ x: 108, y: 178, width: 128, height: 184 }),
      Object.freeze({ x: 724, y: 178, width: 128, height: 184 })
    ]),
    pillars: Object.freeze([
      Object.freeze({ id: 'pillar-nw', x: 132, y: 102, size: 36 }),
      Object.freeze({ id: 'pillar-ne', x: 828, y: 102, size: 36 }),
      Object.freeze({ id: 'pillar-sw', x: 132, y: 438, size: 36 }),
      Object.freeze({ id: 'pillar-se', x: 828, y: 438, size: 36 })
    ])
  }),
  machinery: Object.freeze({
    pipes: Object.freeze([
      Object.freeze({ x1: 236, y1: 234, x2: 342, y2: 234, thickness: 9 }),
      Object.freeze({ x1: 236, y1: 306, x2: 342, y2: 306, thickness: 9 }),
      Object.freeze({ x1: 618, y1: 234, x2: 724, y2: 234, thickness: 9 }),
      Object.freeze({ x1: 618, y1: 306, x2: 724, y2: 306, thickness: 9 })
    ]),
    flanges: Object.freeze([
      Object.freeze({ x: 274, y: 234, horizontal: true, size: 16 }),
      Object.freeze({ x: 274, y: 306, horizontal: true, size: 16 }),
      Object.freeze({ x: 686, y: 234, horizontal: true, size: 16 }),
      Object.freeze({ x: 686, y: 306, horizontal: true, size: 16 })
    ]),
    manifolds: Object.freeze([
      Object.freeze({ x: 370, y: 62 }),
      Object.freeze({ x: 590, y: 62 }),
      Object.freeze({ x: 370, y: 478 }),
      Object.freeze({ x: 590, y: 478 })
    ]),
    stator: Object.freeze({
      x: 480,
      y: 270,
      radius: 48,
      rotorRadius: 32,
      rotorTeeth: 12,
      rotorSpeed: 0.3
    }),
    conduits: Object.freeze([
      Object.freeze({ x1: 480, y1: 54, x2: 480, y2: 216 }),
      Object.freeze({ x1: 480, y1: 324, x2: 480, y2: 486 }),
      Object.freeze({ x1: 68, y1: 270, x2: 426, y2: 270 }),
      Object.freeze({ x1: 534, y1: 270, x2: 892, y2: 270 })
    ]),
    gears: Object.freeze([
      Object.freeze({ x: 172, y: 224, radius: 24, teeth: 10, speed: 0.45, phase: 0, variant: 'brass' }),
      Object.freeze({ x: 172, y: 270, radius: 18, teeth: 8, speed: -0.5625, phase: 0.2, variant: 'copper' }),
      Object.freeze({ x: 788, y: 270, radius: 18, teeth: 8, speed: 0.5625, phase: 0, variant: 'copper' }),
      Object.freeze({ x: 788, y: 316, radius: 24, teeth: 10, speed: -0.45, phase: 0.15, variant: 'brass' })
    ]),
    coils: Object.freeze([
      Object.freeze({ x: 376, y: 199.28, invertPulse: false }),
      Object.freeze({ x: 584, y: 199.28, invertPulse: true }),
      Object.freeze({ x: 376, y: 340.72, invertPulse: true }),
      Object.freeze({ x: 584, y: 340.72, invertPulse: false })
    ])
  }),
  lighting: Object.freeze({
    enableShadows: true,
    enableLights: true,
    ambientOpacity: 0.42,
    glowIntensity: 0.55,
    turbineBlooms: Object.freeze([Object.freeze({ x: 480, y: 270, size: 240 })]),
    coilLights: Object.freeze([
      Object.freeze({ x: 376, y: 199.28 }),
      Object.freeze({ x: 584, y: 199.28 }),
      Object.freeze({ x: 376, y: 340.72 }),
      Object.freeze({ x: 584, y: 340.72 })
    ]),
    sconces: Object.freeze([
      Object.freeze({ x: 132, y: 102 }),
      Object.freeze({ x: 828, y: 102 }),
      Object.freeze({ x: 132, y: 438 }),
      Object.freeze({ x: 828, y: 438 })
    ]),
    platformShadows: Object.freeze([
      Object.freeze({ x: 116, y: 186, width: 128, height: 184 }),
      Object.freeze({ x: 732, y: 186, width: 128, height: 184 })
    ]),
    pillarShadows: Object.freeze([
      Object.freeze({ x: 120, y: 92, width: 38, height: 38 }),
      Object.freeze({ x: 816, y: 92, width: 38, height: 38 }),
      Object.freeze({ x: 120, y: 428, width: 38, height: 38 }),
      Object.freeze({ x: 816, y: 428, width: 38, height: 38 })
    ])
  }),
  atmosphere: Object.freeze({
    fogOpacity: 0.22,
    fogSpeed: 12,
    particleCount: 32,
    seed: 9021,
    bounds: Object.freeze({ minX: 0, minY: 0, maxX: 960, maxY: 540 })
  }),
  foreground: Object.freeze({
    cornerTrusses: true
  })
});

function deriveWalkableFallback(worldBounds) {
  const w = worldBounds.maxX - worldBounds.minX;
  const h = worldBounds.maxY - worldBounds.minY;
  const marginX = w > 112 ? 56 : Math.max(0, Math.floor(w * 0.1));
  const marginY = h > 88 ? 44 : Math.max(0, Math.floor(h * 0.1));
  return Object.freeze({
    minX: worldBounds.minX + marginX,
    minY: worldBounds.minY + marginY,
    maxX: worldBounds.maxX - marginX,
    maxY: worldBounds.maxY - marginY
  });
}

/**
 * Validates and normalizes a level world layout descriptor, filling omitted sections
 * from `DEFAULT_WORLD_LAYOUT` while rejecting unknown keys or invalid geometry.
 */
export function normalizeWorldLayout(rawLayout = {}) {
  if (rawLayout === undefined || rawLayout === null) {
    return DEFAULT_WORLD_LAYOUT;
  }
  const src = rawLayout;
  assertPlainObject(src, 'World layout');
  assertAllowedKeys(src, TOP_LEVEL_KEYS, 'world layout');

  const id = src.id ?? DEFAULT_WORLD_LAYOUT.id;
  if (typeof id !== 'string' || id.length === 0) {
    throw new TypeError('World layout id must be a non-empty string.');
  }

  const worldBounds = normalizeBounds(
    src.worldBounds,
    DEFAULT_WORLD_LAYOUT.worldBounds,
    'worldLayout.worldBounds'
  );
  const walkableFallback = src.worldBounds
    ? deriveWalkableFallback(worldBounds)
    : DEFAULT_WORLD_LAYOUT.walkableBounds;
  const walkableBounds = normalizeBounds(
    src.walkableBounds,
    walkableFallback,
    'worldLayout.walkableBounds'
  );
  if (
    walkableBounds.minX < worldBounds.minX ||
    walkableBounds.minY < worldBounds.minY ||
    walkableBounds.maxX > worldBounds.maxX ||
    walkableBounds.maxY > worldBounds.maxY
  ) {
    throw new RangeError('worldLayout.walkableBounds must fit within worldLayout.worldBounds.');
  }

  // Background
  const rawBg = src.background ?? {};
  assertPlainObject(rawBg, 'worldLayout.background');
  assertAllowedKeys(rawBg, BACKGROUND_KEYS, 'worldLayout.background');
  if (rawBg.enableButtresses !== undefined && typeof rawBg.enableButtresses !== 'boolean') {
    throw new TypeError('worldLayout.background.enableButtresses must be a boolean.');
  }
  const buttressSpacingX = rawBg.buttressSpacingX ?? DEFAULT_WORLD_LAYOUT.background.buttressSpacingX;
  const buttressSpacingY = rawBg.buttressSpacingY ?? DEFAULT_WORLD_LAYOUT.background.buttressSpacingY;
  assertPositiveNumber(buttressSpacingX, 'worldLayout.background.buttressSpacingX');
  assertPositiveNumber(buttressSpacingY, 'worldLayout.background.buttressSpacingY');
  const background = Object.freeze({
    enableButtresses: rawBg.enableButtresses ?? DEFAULT_WORLD_LAYOUT.background.enableButtresses,
    buttressSpacingX,
    buttressSpacingY
  });

  // Floor
  const rawFloor = src.floor ?? {};
  assertPlainObject(rawFloor, 'worldLayout.floor');
  assertAllowedKeys(rawFloor, FLOOR_KEYS, 'worldLayout.floor');
  const tileSize = rawFloor.tileSize ?? DEFAULT_WORLD_LAYOUT.floor.tileSize;
  const floorSeed = rawFloor.seed ?? DEFAULT_WORLD_LAYOUT.floor.seed;
  assertPositiveNumber(tileSize, 'worldLayout.floor.tileSize');
  assertFiniteNumber(floorSeed, 'worldLayout.floor.seed');
  const drainageChannels = normalizeRectList(
    rawFloor.drainageChannels ?? DEFAULT_WORLD_LAYOUT.floor.drainageChannels,
    'worldLayout.floor.drainageChannels'
  );
  let turbinePit = null;
  if (rawFloor.turbinePit !== null) {
    const pitSrc = rawFloor.turbinePit ?? DEFAULT_WORLD_LAYOUT.floor.turbinePit;
    assertPlainObject(pitSrc, 'worldLayout.floor.turbinePit');
    assertAllowedKeys(pitSrc, TURBINE_PIT_KEYS, 'worldLayout.floor.turbinePit');
    assertFiniteNumber(pitSrc.x, 'worldLayout.floor.turbinePit.x');
    assertFiniteNumber(pitSrc.y, 'worldLayout.floor.turbinePit.y');
    assertPositiveNumber(pitSrc.radius, 'worldLayout.floor.turbinePit.radius');
    const ringRadiiRaw = pitSrc.ringRadii ?? DEFAULT_WORLD_LAYOUT.floor.turbinePit.ringRadii;
    if (!Array.isArray(ringRadiiRaw)) {
      throw new TypeError('worldLayout.floor.turbinePit.ringRadii must be an array.');
    }
    const ringRadii = Object.freeze(
      ringRadiiRaw.map((r, idx) => {
        assertPositiveNumber(r, `worldLayout.floor.turbinePit.ringRadii[${idx}]`);
        return r;
      })
    );
    const tickCount = pitSrc.tickCount ?? DEFAULT_WORLD_LAYOUT.floor.turbinePit.tickCount;
    assertNonNegativeNumber(tickCount, 'worldLayout.floor.turbinePit.tickCount');
    turbinePit = Object.freeze({
      x: pitSrc.x,
      y: pitSrc.y,
      radius: pitSrc.radius,
      ringRadii,
      tickCount: Math.floor(tickCount)
    });
  }
  const floor = Object.freeze({
    tileSize,
    seed: floorSeed,
    drainageChannels,
    turbinePit
  });

  // Structures
  const rawStructures = src.structures ?? {};
  assertPlainObject(rawStructures, 'worldLayout.structures');
  assertAllowedKeys(rawStructures, STRUCTURES_KEYS, 'worldLayout.structures');
  const wallThickness = rawStructures.wallThickness ?? DEFAULT_WORLD_LAYOUT.structures.wallThickness;
  assertNonNegativeNumber(wallThickness, 'worldLayout.structures.wallThickness');
  const platforms = normalizeRectList(
    rawStructures.platforms ?? DEFAULT_WORLD_LAYOUT.structures.platforms,
    'worldLayout.structures.platforms'
  );
  const pillars = normalizePillars(
    rawStructures.pillars ?? DEFAULT_WORLD_LAYOUT.structures.pillars,
    'worldLayout.structures.pillars'
  );
  const structures = Object.freeze({
    wallThickness,
    platforms,
    pillars
  });

  // Machinery
  const rawMach = src.machinery ?? {};
  assertPlainObject(rawMach, 'worldLayout.machinery');
  assertAllowedKeys(rawMach, MACHINERY_KEYS, 'worldLayout.machinery');
  const pipes = normalizeLines(rawMach.pipes ?? DEFAULT_WORLD_LAYOUT.machinery.pipes, 'worldLayout.machinery.pipes', true);
  const conduits = normalizeLines(rawMach.conduits ?? DEFAULT_WORLD_LAYOUT.machinery.conduits, 'worldLayout.machinery.conduits', false);
  const manifolds = normalizePointList(rawMach.manifolds ?? DEFAULT_WORLD_LAYOUT.machinery.manifolds, 'worldLayout.machinery.manifolds');

  const rawFlanges = rawMach.flanges ?? DEFAULT_WORLD_LAYOUT.machinery.flanges;
  if (!Array.isArray(rawFlanges)) {
    throw new TypeError('worldLayout.machinery.flanges must be an array.');
  }
  const flanges = Object.freeze(
    rawFlanges.map((flange, idx) => {
      assertPlainObject(flange, `worldLayout.machinery.flanges[${idx}]`);
      assertAllowedKeys(flange, FLANGE_KEYS, `worldLayout.machinery.flanges[${idx}]`);
      assertFiniteNumber(flange.x, `worldLayout.machinery.flanges[${idx}].x`);
      assertFiniteNumber(flange.y, `worldLayout.machinery.flanges[${idx}].y`);
      const size = flange.size ?? 16;
      assertPositiveNumber(size, `worldLayout.machinery.flanges[${idx}].size`);
      if (flange.horizontal !== undefined && typeof flange.horizontal !== 'boolean') {
        throw new TypeError(`worldLayout.machinery.flanges[${idx}].horizontal must be a boolean.`);
      }
      return Object.freeze({
        x: flange.x,
        y: flange.y,
        horizontal: flange.horizontal ?? true,
        size
      });
    })
  );

  let stator = null;
  if (rawMach.stator !== null) {
    const statorSrc = rawMach.stator ?? DEFAULT_WORLD_LAYOUT.machinery.stator;
    assertPlainObject(statorSrc, 'worldLayout.machinery.stator');
    assertAllowedKeys(statorSrc, STATOR_KEYS, 'worldLayout.machinery.stator');
    assertFiniteNumber(statorSrc.x, 'worldLayout.machinery.stator.x');
    assertFiniteNumber(statorSrc.y, 'worldLayout.machinery.stator.y');
    assertPositiveNumber(statorSrc.radius, 'worldLayout.machinery.stator.radius');
    const rotorRadius = statorSrc.rotorRadius ?? Math.max(8, statorSrc.radius * (32 / 48));
    const rotorTeeth = statorSrc.rotorTeeth ?? 12;
    const rotorSpeed = statorSrc.rotorSpeed ?? 0.3;
    assertPositiveNumber(rotorRadius, 'worldLayout.machinery.stator.rotorRadius');
    assertPositiveNumber(rotorTeeth, 'worldLayout.machinery.stator.rotorTeeth');
    assertFiniteNumber(rotorSpeed, 'worldLayout.machinery.stator.rotorSpeed');
    stator = Object.freeze({
      x: statorSrc.x,
      y: statorSrc.y,
      radius: statorSrc.radius,
      rotorRadius,
      rotorTeeth: Math.max(3, Math.floor(rotorTeeth)),
      rotorSpeed
    });
  }

  const rawGears = rawMach.gears ?? DEFAULT_WORLD_LAYOUT.machinery.gears;
  if (!Array.isArray(rawGears)) {
    throw new TypeError('worldLayout.machinery.gears must be an array.');
  }
  const gears = Object.freeze(
    rawGears.map((gear, idx) => {
      assertPlainObject(gear, `worldLayout.machinery.gears[${idx}]`);
      assertAllowedKeys(gear, GEAR_KEYS, `worldLayout.machinery.gears[${idx}]`);
      assertFiniteNumber(gear.x, `worldLayout.machinery.gears[${idx}].x`);
      assertFiniteNumber(gear.y, `worldLayout.machinery.gears[${idx}].y`);
      assertPositiveNumber(gear.radius, `worldLayout.machinery.gears[${idx}].radius`);
      const teeth = gear.teeth ?? 10;
      const speed = gear.speed ?? 0.45;
      const phase = gear.phase ?? 0;
      const variant = gear.variant ?? 'brass';
      assertPositiveNumber(teeth, `worldLayout.machinery.gears[${idx}].teeth`);
      assertFiniteNumber(speed, `worldLayout.machinery.gears[${idx}].speed`);
      assertFiniteNumber(phase, `worldLayout.machinery.gears[${idx}].phase`);
      if (variant !== 'brass' && variant !== 'copper') {
        throw new RangeError(`worldLayout.machinery.gears[${idx}].variant must be 'brass' or 'copper'.`);
      }
      return Object.freeze({
        x: gear.x,
        y: gear.y,
        radius: gear.radius,
        teeth: Math.max(3, Math.floor(teeth)),
        speed,
        phase,
        variant
      });
    })
  );

  const rawCoils = rawMach.coils ?? DEFAULT_WORLD_LAYOUT.machinery.coils;
  if (!Array.isArray(rawCoils)) {
    throw new TypeError('worldLayout.machinery.coils must be an array.');
  }
  const coils = Object.freeze(
    rawCoils.map((coil, idx) => {
      assertPlainObject(coil, `worldLayout.machinery.coils[${idx}]`);
      assertAllowedKeys(coil, COIL_KEYS, `worldLayout.machinery.coils[${idx}]`);
      assertFiniteNumber(coil.x, `worldLayout.machinery.coils[${idx}].x`);
      assertFiniteNumber(coil.y, `worldLayout.machinery.coils[${idx}].y`);
      if (coil.invertPulse !== undefined && typeof coil.invertPulse !== 'boolean') {
        throw new TypeError(`worldLayout.machinery.coils[${idx}].invertPulse must be a boolean.`);
      }
      return Object.freeze({
        x: coil.x,
        y: coil.y,
        invertPulse: coil.invertPulse ?? false
      });
    })
  );

  const machinery = Object.freeze({
    pipes,
    flanges,
    manifolds,
    stator,
    conduits,
    gears,
    coils
  });

  // Lighting (derive missing light pools / drop shadows cleanly from structures & machinery when omitted)
  const rawLighting = src.lighting ?? {};
  assertPlainObject(rawLighting, 'worldLayout.lighting');
  assertAllowedKeys(rawLighting, LIGHTING_KEYS, 'worldLayout.lighting');
  if (rawLighting.enableShadows !== undefined && typeof rawLighting.enableShadows !== 'boolean') {
    throw new TypeError('worldLayout.lighting.enableShadows must be a boolean.');
  }
  if (rawLighting.enableLights !== undefined && typeof rawLighting.enableLights !== 'boolean') {
    throw new TypeError('worldLayout.lighting.enableLights must be a boolean.');
  }
  const ambientOpacity = rawLighting.ambientOpacity ?? DEFAULT_WORLD_LAYOUT.lighting.ambientOpacity;
  const glowIntensity = rawLighting.glowIntensity ?? DEFAULT_WORLD_LAYOUT.lighting.glowIntensity;
  assertNonNegativeNumber(ambientOpacity, 'worldLayout.lighting.ambientOpacity');
  assertNonNegativeNumber(glowIntensity, 'worldLayout.lighting.glowIntensity');
  if (ambientOpacity > 1) {
    throw new RangeError('worldLayout.lighting.ambientOpacity must be <= 1.');
  }

  let turbineBlooms;
  if (rawLighting.turbineBlooms !== undefined) {
    if (!Array.isArray(rawLighting.turbineBlooms)) {
      throw new TypeError('worldLayout.lighting.turbineBlooms must be an array.');
    }
    turbineBlooms = Object.freeze(
      rawLighting.turbineBlooms.map((b, idx) => {
        assertPlainObject(b, `worldLayout.lighting.turbineBlooms[${idx}]`);
        assertAllowedKeys(b, BLOOM_KEYS, `worldLayout.lighting.turbineBlooms[${idx}]`);
        assertFiniteNumber(b.x, `worldLayout.lighting.turbineBlooms[${idx}].x`);
        assertFiniteNumber(b.y, `worldLayout.lighting.turbineBlooms[${idx}].y`);
        const size = b.size ?? 240;
        assertPositiveNumber(size, `worldLayout.lighting.turbineBlooms[${idx}].size`);
        return Object.freeze({ x: b.x, y: b.y, size });
      })
    );
  } else if (machinery.stator || floor.turbinePit) {
    const center = machinery.stator ?? floor.turbinePit;
    turbineBlooms = Object.freeze([Object.freeze({ x: center.x, y: center.y, size: 240 })]);
  } else {
    turbineBlooms = Object.freeze([]);
  }

  const coilLights = normalizePointList(
    rawLighting.coilLights ?? coils.map((c) => ({ x: c.x, y: c.y })),
    'worldLayout.lighting.coilLights'
  );
  const sconces = normalizePointList(
    rawLighting.sconces ?? pillars.map((p) => ({ x: p.x, y: p.y })),
    'worldLayout.lighting.sconces'
  );
  const platformShadows = normalizeRectList(
    rawLighting.platformShadows ??
      platforms.map((p) => ({ x: p.x + 8, y: p.y + 8, width: p.width, height: p.height })),
    'worldLayout.lighting.platformShadows'
  );
  const pillarShadows = normalizeRectList(
    rawLighting.pillarShadows ??
      pillars.map((p) => ({ x: p.x - 12, y: p.y - 10, width: p.size + 2, height: p.size + 2 })),
    'worldLayout.lighting.pillarShadows'
  );

  const lighting = Object.freeze({
    enableShadows: rawLighting.enableShadows ?? DEFAULT_WORLD_LAYOUT.lighting.enableShadows,
    enableLights: rawLighting.enableLights ?? DEFAULT_WORLD_LAYOUT.lighting.enableLights,
    ambientOpacity,
    glowIntensity,
    turbineBlooms,
    coilLights,
    sconces,
    platformShadows,
    pillarShadows
  });

  // Atmosphere
  const rawAtmo = src.atmosphere ?? {};
  assertPlainObject(rawAtmo, 'worldLayout.atmosphere');
  assertAllowedKeys(rawAtmo, ATMOSPHERE_KEYS, 'worldLayout.atmosphere');
  const fogOpacity = rawAtmo.fogOpacity ?? DEFAULT_WORLD_LAYOUT.atmosphere.fogOpacity;
  const fogSpeed = rawAtmo.fogSpeed ?? DEFAULT_WORLD_LAYOUT.atmosphere.fogSpeed;
  const particleCount = rawAtmo.particleCount ?? DEFAULT_WORLD_LAYOUT.atmosphere.particleCount;
  const atmoSeed = rawAtmo.seed ?? DEFAULT_WORLD_LAYOUT.atmosphere.seed;
  assertNonNegativeNumber(fogOpacity, 'worldLayout.atmosphere.fogOpacity');
  if (fogOpacity > 1) {
    throw new RangeError('worldLayout.atmosphere.fogOpacity must be <= 1.');
  }
  assertFiniteNumber(fogSpeed, 'worldLayout.atmosphere.fogSpeed');
  assertNonNegativeNumber(particleCount, 'worldLayout.atmosphere.particleCount');
  assertFiniteNumber(atmoSeed, 'worldLayout.atmosphere.seed');
  const atmoBounds = normalizeBounds(rawAtmo.bounds, worldBounds, 'worldLayout.atmosphere.bounds');
  const atmosphere = Object.freeze({
    fogOpacity,
    fogSpeed,
    particleCount: Math.min(64, Math.floor(particleCount)),
    seed: atmoSeed,
    bounds: atmoBounds
  });

  // Foreground
  const rawFg = src.foreground ?? {};
  assertPlainObject(rawFg, 'worldLayout.foreground');
  assertAllowedKeys(rawFg, FOREGROUND_KEYS, 'worldLayout.foreground');
  if (rawFg.cornerTrusses !== undefined && typeof rawFg.cornerTrusses !== 'boolean') {
    throw new TypeError('worldLayout.foreground.cornerTrusses must be a boolean.');
  }
  const foreground = Object.freeze({
    cornerTrusses: rawFg.cornerTrusses ?? DEFAULT_WORLD_LAYOUT.foreground.cornerTrusses
  });

  return Object.freeze({
    id,
    worldBounds,
    walkableBounds,
    background,
    floor,
    structures,
    machinery,
    lighting,
    atmosphere,
    foreground
  });
}

export function attachLayoutAccessors(drawFn, layoutState, ownsLayoutState) {
  drawFn.getLayout = () => layoutState.getLayout();
  drawFn.getLayoutVersion = () => layoutState.getVersion();
  drawFn.setLayout = (nextLayout) => {
    if (!ownsLayoutState) {
      return layoutState.getLayout();
    }
    return layoutState.setLayout(nextLayout);
  };
  return drawFn;
}

/**
 * Shared mutable layout holder used across the 7 world rendering layers so a single
 * `setLayout()` call updates all layers and increments the cache-invalidation version.
 */
export function createWorldLayoutState(initialLayout = DEFAULT_WORLD_LAYOUT) {
  let current = initialLayout === DEFAULT_WORLD_LAYOUT ? DEFAULT_WORLD_LAYOUT : normalizeWorldLayout(initialLayout);
  let version = 1;

  return {
    getLayout: () => current,
    getVersion: () => version,
    setLayout(nextLayout) {
      current = nextLayout === undefined || nextLayout === null
        ? DEFAULT_WORLD_LAYOUT
        : normalizeWorldLayout(nextLayout);
      version += 1;
      return current;
    }
  };
}

/**
 * Paints or replays a world-space offscreen surface keyed by layout version so
 * same-dimension chamber switches never display stale cached pixels.
 */
export function drawCachedWorldSurface(
  targetCtx,
  surfaces,
  cacheKey,
  originX,
  originY,
  width,
  height,
  layoutVersion,
  paintFn
) {
  const cached = surfaces?.getOrCreate?.(cacheKey, width, height);
  const cachedCtx = cached?.getContext?.('2d');
  if (cached && cachedCtx) {
    if (!cached.__painted || cached.__layoutVersion !== layoutVersion) {
      if (cached.__painted) {
        cachedCtx.setTransform?.(1, 0, 0, 1, 0, 0);
        cachedCtx.clearRect?.(0, 0, width, height);
      }
      cachedCtx.save?.();
      if (originX !== 0 || originY !== 0) {
        cachedCtx.translate?.(-originX, -originY);
      }
      paintFn(cachedCtx);
      cachedCtx.restore?.();
      cached.__painted = true;
      cached.__layoutVersion = layoutVersion;
    }
    targetCtx.drawImage(cached, originX, originY, width, height);
    return true;
  }

  paintFn(targetCtx);
  return false;
}
