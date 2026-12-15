import {
  FLYWHEEL_CONFIG,
  GAME_CONFIG,
  PLAYER_CONFIG,
  SHADOW_CONFIG,
  TORQUE_CONFIG,
  WORLD_CONFIG
} from '../core/config.js';
import { GAME_MODES } from '../core/state.js';
import { createGate } from '../entities/gate.js';
import { createInteractable } from '../entities/interactable.js';
import { createSiphon } from '../entities/siphon.js';
import { createWaterVessel } from '../entities/waterVessel.js';
import { normalizePuzzleDefinition, validateTorqueConfig } from '../systems/index.js';
import { DEFAULT_WORLD_LAYOUT, normalizeWorldLayout } from '../ui/worldLayout.js';

function assertPlainObject(value, label) {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    throw new TypeError(`${label} must be a plain object.`);
  }
}

function assertNonEmptyString(value, label) {
  if (typeof value !== 'string' || value.trim().length === 0) {
    throw new TypeError(`${label} must be a non-empty string.`);
  }
}

function assertFiniteNumber(value, label) {
  if (typeof value !== 'number' || !Number.isFinite(value)) {
    throw new TypeError(`${label} must be a finite number, received ${value}.`);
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

function normalizeBounds(bounds, label) {
  if (bounds === null) {
    return null;
  }
  assertPlainObject(bounds, label);
  assertAllowedKeys(bounds, BOUNDS_KEYS, label);
  assertFiniteNumber(bounds.minX, `${label}.minX`);
  assertFiniteNumber(bounds.minY, `${label}.minY`);
  assertFiniteNumber(bounds.maxX, `${label}.maxX`);
  assertFiniteNumber(bounds.maxY, `${label}.maxY`);
  if (bounds.maxX <= bounds.minX || bounds.maxY <= bounds.minY) {
    throw new RangeError(`${label} maxX/maxY must be greater than minX/minY.`);
  }
  return Object.freeze({
    minX: bounds.minX,
    minY: bounds.minY,
    maxX: bounds.maxX,
    maxY: bounds.maxY
  });
}

function freezeSpecCopy(entry) {
  if (Array.isArray(entry)) {
    return Object.freeze(entry.map(freezeSpecCopy));
  }
  if (entry && typeof entry === 'object') {
    const out = {};
    for (const [key, val] of Object.entries(entry)) {
      out[key] = freezeSpecCopy(val);
    }
    return Object.freeze(out);
  }
  return entry;
}

const TOP_LEVEL_KEYS = new Set([
  'number',
  'id',
  'name',
  'subtitle',
  'metadata',
  'worldLayout',
  'obstacles',
  'player',
  'camera',
  'flywheel',
  'torque',
  'shadow',
  'vessels',
  'siphons',
  'gates',
  'interactables',
  'puzzle'
]);
const BOUNDS_KEYS = new Set(['minX', 'minY', 'maxX', 'maxY']);
const OBSTACLE_KEYS = new Set(['id', 'x', 'y', 'width', 'height']);
const PLAYER_KEYS = new Set(['spawnX', 'spawnY', 'x', 'y', 'facingX', 'facingY']);
const CAMERA_KEYS = new Set(['worldBounds']);
const FLYWHEEL_KEYS = new Set(['initialEnergy']);
const SHADOW_KEYS = new Set(['enabled', 'worldBounds']);

/**
 * Derives physical AABB collision obstacles from a normalized WorldLayout's pillars
 * and turbine housing so visuals and collision boundaries remain aligned.
 */
export function deriveWorldObstacles(worldLayout = DEFAULT_WORLD_LAYOUT) {
  const layout =
    worldLayout === DEFAULT_WORLD_LAYOUT ? DEFAULT_WORLD_LAYOUT : normalizeWorldLayout(worldLayout);
  const obstacles = [];

  const pillars = layout.structures.pillars;
  for (let i = 0; i < pillars.length; i += 1) {
    const p = pillars[i];
    const half = p.size * 0.5;
    obstacles.push(
      Object.freeze({
        id: p.id,
        x: p.x - half,
        y: p.y - half,
        width: p.size,
        height: p.size
      })
    );
  }

  const pit = layout.floor.turbinePit;
  if (pit) {
    const size = Math.round(pit.radius * (88 / 51));
    const half = size * 0.5;
    obstacles.push(
      Object.freeze({
        id: 'turbine-core',
        x: pit.x - half,
        y: pit.y - half,
        width: size,
        height: size
      })
    );
  }

  return Object.freeze(obstacles);
}

function normalizeObstacles(rawObstacles, worldLayout) {
  if (rawObstacles === undefined) {
    return worldLayout === DEFAULT_WORLD_LAYOUT
      ? WORLD_CONFIG.obstacles
      : deriveWorldObstacles(worldLayout);
  }
  if (!Array.isArray(rawObstacles)) {
    throw new TypeError('level.obstacles must be an array.');
  }
  const seenIds = new Set();
  return Object.freeze(
    rawObstacles.map((obs, idx) => {
      assertPlainObject(obs, `level.obstacles[${idx}]`);
      assertAllowedKeys(obs, OBSTACLE_KEYS, `level.obstacles[${idx}]`);
      const id = obs.id ?? `obstacle-${idx}`;
      assertNonEmptyString(id, `level.obstacles[${idx}].id`);
      if (seenIds.has(id)) {
        throw new Error(`Duplicate obstacle id: "${id}".`);
      }
      seenIds.add(id);
      assertFiniteNumber(obs.x, `level.obstacles[${idx}].x`);
      assertFiniteNumber(obs.y, `level.obstacles[${idx}].y`);
      assertFiniteNumber(obs.width, `level.obstacles[${idx}].width`);
      assertFiniteNumber(obs.height, `level.obstacles[${idx}].height`);
      if (obs.width <= 0 || obs.height <= 0) {
        throw new RangeError(`level.obstacles[${idx}] width and height must be positive.`);
      }
      return Object.freeze({
        id,
        x: obs.x,
        y: obs.y,
        width: obs.width,
        height: obs.height
      });
    })
  );
}

function normalizePlayerSection(rawPlayer = {}) {
  assertPlainObject(rawPlayer, 'level.player');
  assertAllowedKeys(rawPlayer, PLAYER_KEYS, 'level.player');
  const spawnX = rawPlayer.spawnX ?? rawPlayer.x ?? PLAYER_CONFIG.spawnX;
  const spawnY = rawPlayer.spawnY ?? rawPlayer.y ?? PLAYER_CONFIG.spawnY;
  const facingX = rawPlayer.facingX ?? 0;
  const facingY = rawPlayer.facingY ?? -1;

  assertFiniteNumber(spawnX, 'level.player.spawnX');
  assertFiniteNumber(spawnY, 'level.player.spawnY');
  assertFiniteNumber(facingX, 'level.player.facingX');
  assertFiniteNumber(facingY, 'level.player.facingY');

  const len = Math.hypot(facingX, facingY);
  if (len <= 0) {
    throw new RangeError('level.player facing vector must be non-zero.');
  }

  return Object.freeze({
    spawnX,
    spawnY,
    facingX: facingX / len,
    facingY: facingY / len
  });
}

function validateEntityCollections({ vessels, siphons, gates, interactables }) {
  if (!Array.isArray(vessels)) {
    throw new TypeError('level.vessels must be an array.');
  }
  if (!Array.isArray(siphons)) {
    throw new TypeError('level.siphons must be an array.');
  }
  if (!Array.isArray(gates)) {
    throw new TypeError('level.gates must be an array.');
  }
  if (!Array.isArray(interactables)) {
    throw new TypeError('level.interactables must be an array.');
  }

  const vesselIds = new Set();
  for (let i = 0; i < vessels.length; i += 1) {
    const vessel = createWaterVessel(vessels[i]);
    const id = vessel.getId();
    if (vesselIds.has(id)) {
      throw new Error(`Duplicate water vessel id: "${id}".`);
    }
    vesselIds.add(id);
  }

  const siphonIds = new Set();
  for (let i = 0; i < siphons.length; i += 1) {
    const siphon = createSiphon(siphons[i]);
    const id = siphon.getId();
    if (siphonIds.has(id)) {
      throw new Error(`Duplicate siphon id: "${id}".`);
    }
    if (!vesselIds.has(siphon.getSourceId())) {
      throw new Error(
        `Siphon "${id}" references missing source vessel "${siphon.getSourceId()}".`
      );
    }
    if (!vesselIds.has(siphon.getDestinationId())) {
      throw new Error(
        `Siphon "${id}" references missing destination vessel "${siphon.getDestinationId()}".`
      );
    }
    siphonIds.add(id);
  }

  const gateIds = new Set();
  const claimedSiphons = new Map();
  for (let i = 0; i < gates.length; i += 1) {
    const gate = createGate(gates[i]);
    const id = gate.getId();
    if (gateIds.has(id)) {
      throw new Error(`Duplicate gate id: "${id}".`);
    }
    const controlled = gate.getSiphonIds();
    for (let j = 0; j < controlled.length; j += 1) {
      const sid = controlled[j];
      if (!siphonIds.has(sid)) {
        throw new Error(`Gate "${id}" references missing siphon "${sid}".`);
      }
      if (claimedSiphons.has(sid)) {
        throw new Error(
          `Siphon "${sid}" is already claimed by gate "${claimedSiphons.get(sid)}".`
        );
      }
      claimedSiphons.set(sid, id);
    }
    gateIds.add(id);
  }

  const interactableIds = new Set();
  for (let i = 0; i < interactables.length; i += 1) {
    const item = createInteractable(interactables[i]);
    const id = item.getId();
    if (interactableIds.has(id)) {
      throw new Error(`Duplicate interactable id: "${id}".`);
    }
    if (id.startsWith('gate:') && gateIds.has(id.slice(5))) {
      throw new Error(`Interactable id "${id}" conflicts with auto-registered gate "${id}".`);
    }
    interactableIds.add(id);
  }
}

/**
 * Validates and normalizes a declarative level definition (layout, spawn, camera,
 * flywheel, torque, shadow, registries, and puzzle) before touching live systems.
 */
export function normalizeLevelDefinition(
  rawLevel,
  {
    totalLevels = GAME_CONFIG.totalLevels,
    minFlywheelEnergy = FLYWHEEL_CONFIG.minEnergy,
    maxFlywheelEnergy = FLYWHEEL_CONFIG.maxEnergy
  } = {}
) {
  assertPlainObject(rawLevel, 'Level definition');
  assertAllowedKeys(rawLevel, TOP_LEVEL_KEYS, 'level definition');

  const number = rawLevel.number ?? 1;
  if (!Number.isInteger(number) || number < 1 || number > totalLevels) {
    throw new RangeError(
      `Level number must be an integer within [1, ${totalLevels}], received ${number}.`
    );
  }

  const id = rawLevel.id ?? `level-${number}`;
  assertNonEmptyString(id, 'Level id');

  const name = rawLevel.name ?? id;
  assertNonEmptyString(name, 'Level name');

  if (rawLevel.subtitle !== undefined && typeof rawLevel.subtitle !== 'string') {
    throw new TypeError('Level subtitle must be a string.');
  }
  const subtitle = rawLevel.subtitle ?? '';

  const rawMeta = rawLevel.metadata ?? {};
  assertPlainObject(rawMeta, 'level.metadata');

  const worldLayout = normalizeWorldLayout(rawLevel.worldLayout);
  const obstacles = normalizeObstacles(rawLevel.obstacles, worldLayout);
  const player = normalizePlayerSection(rawLevel.player ?? {});

  const rawCamera = rawLevel.camera ?? {};
  assertPlainObject(rawCamera, 'level.camera');
  assertAllowedKeys(rawCamera, CAMERA_KEYS, 'level.camera');
  const cameraWorldBounds =
    rawCamera.worldBounds === undefined
      ? worldLayout.worldBounds
      : normalizeBounds(rawCamera.worldBounds, 'level.camera.worldBounds');

  const rawFlywheel = rawLevel.flywheel ?? {};
  assertPlainObject(rawFlywheel, 'level.flywheel');
  assertAllowedKeys(rawFlywheel, FLYWHEEL_KEYS, 'level.flywheel');
  const initialEnergy = rawFlywheel.initialEnergy ?? FLYWHEEL_CONFIG.initialEnergy;
  assertFiniteNumber(initialEnergy, 'level.flywheel.initialEnergy');
  if (initialEnergy < minFlywheelEnergy || initialEnergy > maxFlywheelEnergy) {
    throw new RangeError(
      `level.flywheel.initialEnergy (${initialEnergy}) must be within [${minFlywheelEnergy}, ${maxFlywheelEnergy}].`
    );
  }

  const rawTorque = rawLevel.torque ?? {};
  assertPlainObject(rawTorque, 'level.torque');
  const torque = validateTorqueConfig({ ...TORQUE_CONFIG, ...rawTorque });

  const rawShadow = rawLevel.shadow ?? {};
  assertPlainObject(rawShadow, 'level.shadow');
  assertAllowedKeys(rawShadow, SHADOW_KEYS, 'level.shadow');
  if (rawShadow.enabled !== undefined && typeof rawShadow.enabled !== 'boolean') {
    throw new TypeError(`level.shadow.enabled must be a boolean, received ${rawShadow.enabled}.`);
  }
  const shadow = Object.freeze({
    enabled: rawShadow.enabled ?? SHADOW_CONFIG.enabled,
    worldBounds:
      rawShadow.worldBounds === undefined
        ? worldLayout.walkableBounds
        : normalizeBounds(rawShadow.worldBounds, 'level.shadow.worldBounds')
  });

  const vessels = rawLevel.vessels ?? [];
  const siphons = rawLevel.siphons ?? [];
  const gates = rawLevel.gates ?? [];
  const interactables = rawLevel.interactables ?? [];
  validateEntityCollections({ vessels, siphons, gates, interactables });

  let puzzle = null;
  if (rawLevel.puzzle !== undefined && rawLevel.puzzle !== null) {
    puzzle = normalizePuzzleDefinition(rawLevel.puzzle);
  }

  return Object.freeze({
    number,
    id,
    name,
    subtitle,
    metadata: Object.freeze({ ...rawMeta }),
    worldLayout,
    obstacles,
    player,
    camera: Object.freeze({ worldBounds: cameraWorldBounds }),
    flywheel: Object.freeze({ initialEnergy }),
    torque,
    shadow,
    vessels: Object.freeze(vessels.map(freezeSpecCopy)),
    siphons: Object.freeze(siphons.map(freezeSpecCopy)),
    gates: Object.freeze(gates.map(freezeSpecCopy)),
    interactables: Object.freeze(interactables.map(freezeSpecCopy)),
    puzzle
  });
}

/**
 * Coordinates safe runtime hot-swapping across core lifecycle, rendering layout,
 * movement/camera bounds, flywheel/torque/shadow configs, entity registries,
 * puzzles, and sequential progression with rollback recovery on failure.
 */
export function createLevelLoader({
  levels = [],
  initialLevel = null,
  game = null,
  state = null,
  events = null,
  input = null,
  player = null,
  movement = null,
  cameraSystem = null,
  camera = null,
  flywheel = null,
  energyManager = null,
  waterVessels = null,
  siphons = null,
  gates = null,
  interaction = null,
  shadow = null,
  torque = null,
  puzzle = null,
  progression = null,
  worldLayers = null,
  renderer = null,
  setWorldLayout = null,
  uiControllers = [],
  totalLevels = GAME_CONFIG.totalLevels
} = {}) {
  if (!Number.isInteger(totalLevels) || totalLevels < 1) {
    throw new RangeError(`totalLevels must be a positive integer, received ${totalLevels}.`);
  }
  if (!Array.isArray(levels)) {
    throw new TypeError('levels must be an array of level definitions.');
  }

  const minFlywheelEnergy = flywheel?.getMinEnergy?.() ?? FLYWHEEL_CONFIG.minEnergy;
  const maxFlywheelEnergy = flywheel?.getMaxEnergy?.() ?? FLYWHEEL_CONFIG.maxEnergy;

  /** @type {Map<number, ReturnType<typeof normalizeLevelDefinition>>} */
  const levelsByNumber = new Map();
  let activeLevel = null;
  let isLoading = false;

  function validateWithBounds(rawDef) {
    return normalizeLevelDefinition(rawDef, {
      totalLevels,
      minFlywheelEnergy,
      maxFlywheelEnergy
    });
  }

  function registerLevel(rawDef, { replace = false } = {}) {
    const normalized = validateWithBounds(rawDef);
    if (!replace && levelsByNumber.has(normalized.number)) {
      throw new Error(`Level ${normalized.number} is already registered.`);
    }
    levelsByNumber.set(normalized.number, normalized);
    return normalized;
  }

  function registerLevels(rawDefs = [], options = {}) {
    if (!Array.isArray(rawDefs)) {
      throw new TypeError('registerLevels requires an array of level definitions.');
    }
    const staged = [];
    for (let i = 0; i < rawDefs.length; i += 1) {
      const normalized = validateWithBounds(rawDefs[i]);
      if (
        !options.replace &&
        (levelsByNumber.has(normalized.number) ||
          staged.some((entry) => entry.number === normalized.number))
      ) {
        throw new Error(`Duplicate level number registration: ${normalized.number}.`);
      }
      staged.push(normalized);
    }
    for (let i = 0; i < staged.length; i += 1) {
      levelsByNumber.set(staged[i].number, staged[i]);
    }
    return Object.freeze(staged);
  }

  if (levels.length > 0) {
    registerLevels(levels);
  }

  if (initialLevel !== null) {
    activeLevel = validateWithBounds(initialLevel);
    if (!levelsByNumber.has(activeLevel.number)) {
      levelsByNumber.set(activeLevel.number, activeLevel);
    }
  }

  function applyWorldVisualLayout(worldLayout) {
    if (typeof setWorldLayout === 'function') {
      setWorldLayout(worldLayout);
      return;
    }
    if (worldLayers && typeof worldLayers.setLayout === 'function') {
      worldLayers.setLayout(worldLayout);
      const keys = worldLayers.cacheKeys ?? [];
      if (renderer && typeof renderer.invalidateSurface === 'function') {
        for (let i = 0; i < keys.length; i += 1) {
          renderer.invalidateSurface(keys[i]);
        }
      }
    }
  }

  function resetUiControllers(ctx) {
    for (let i = 0; i < uiControllers.length; i += 1) {
      uiControllers[i]?.reset?.(ctx);
    }
  }

  function applyLevelToRuntime(levelDef, ctx) {
    // 1. Clear puzzle and registries in strict reverse-dependency order.
    puzzle?.clearPuzzle?.(ctx);
    gates?.clear?.(ctx);
    siphons?.clear?.(ctx);
    waterVessels?.clear?.(ctx);
    interaction?.clear?.(ctx);

    // 2. Settle active hazards and transient UI feedback cleanly.
    torque?.configure?.({ enabled: false }, ctx);
    resetUiControllers(ctx);

    // 3. Apply world visuals, geometry bounds, and system configurations.
    applyWorldVisualLayout(levelDef.worldLayout);

    movement?.setWorldGeometry?.({
      obstacles: levelDef.obstacles,
      bounds: levelDef.worldLayout.walkableBounds
    });
    torque?.setWorldGeometry?.({
      obstacles: levelDef.obstacles,
      bounds: levelDef.worldLayout.walkableBounds
    });

    if (cameraSystem && typeof cameraSystem.setWorldBounds === 'function') {
      cameraSystem.setWorldBounds(levelDef.camera.worldBounds);
    } else if (camera && typeof camera.setBounds === 'function') {
      camera.setBounds(levelDef.camera.worldBounds);
    }

    player?.setSpawn?.(
      levelDef.player.spawnX,
      levelDef.player.spawnY,
      levelDef.player.facingX,
      levelDef.player.facingY
    );

    flywheel?.setInitialEnergy?.(levelDef.flywheel.initialEnergy);
    shadow?.setEnabled?.(levelDef.shadow.enabled, ctx);
    shadow?.setWorldBounds?.(levelDef.shadow.worldBounds, ctx);
    torque?.configure?.(levelDef.torque, ctx);

    // 4. Populate new entity registries in dependency order.
    waterVessels?.loadMany?.(levelDef.vessels, { replace: false, ctx });
    siphons?.loadMany?.(levelDef.siphons, { replace: false, ctx });
    gates?.loadMany?.(levelDef.gates, { replace: false, ctx });
    interaction?.loadMany?.(levelDef.interactables, { replace: false, ctx });

    // 5. Reset chamber systems so entities start cleanly at initial spawn & energy.
    movement?.reset?.(ctx);
    if (cameraSystem && typeof cameraSystem.reset === 'function') {
      cameraSystem.reset(ctx);
    } else {
      camera?.resetShake?.();
      camera?.setPosition?.(levelDef.player.spawnX, levelDef.player.spawnY);
    }
    waterVessels?.reset?.(ctx);
    siphons?.reset?.(ctx);
    gates?.reset?.(ctx);
    flywheel?.reset?.(ctx);
    energyManager?.reset?.({ resetFlywheel: false }, ctx);
    torque?.reset?.(ctx);
    interaction?.reset?.(ctx);
    shadow?.reset?.(ctx);
    resetUiControllers(ctx);

    // 6. Load new puzzle after systems are reset so initial conditions reflect chamber entry.
    if (levelDef.puzzle) {
      puzzle?.loadPuzzle?.(levelDef.puzzle, ctx);
    } else {
      puzzle?.clearPuzzle?.(ctx);
    }

    // 7. Reset simulation timer while keeping campaign progression intact.
    state?.reset?.({ resetProgression: false });
  }

  function buildContext() {
    return Object.freeze({
      config: GAME_CONFIG,
      state,
      events,
      input
    });
  }

  function restoreModeAfterStop(targetMode, wasLoopRunning) {
    if (!state) {
      return;
    }
    if (targetMode === GAME_MODES.RUNNING || targetMode === GAME_MODES.COMPLETE) {
      if (game && typeof game.start === 'function') {
        game.start({ startLoop: wasLoopRunning });
      } else {
        state.setMode(GAME_MODES.RUNNING);
      }
    } else if (targetMode === GAME_MODES.PAUSED) {
      if (game && typeof game.start === 'function') {
        game.start({ startLoop: false });
        game.pause?.();
      } else {
        state.setMode(GAME_MODES.PAUSED);
      }
    }
  }

  function getSnapshot() {
    return Object.freeze({
      currentLevel: activeLevel?.number ?? state?.getSnapshot?.().progression?.currentLevel ?? null,
      levelId: activeLevel?.id ?? null,
      levelName: activeLevel?.name ?? null,
      registeredLevels: Object.freeze([...levelsByNumber.keys()].sort((a, b) => a - b)),
      loading: isLoading
    });
  }

  function loadLevel(levelOrNumber, options = {}) {
    if (isLoading) {
      throw new Error('Level loader is already switching levels.');
    }

    let targetDef;
    if (typeof levelOrNumber === 'number') {
      if (!Number.isInteger(levelOrNumber) || levelOrNumber < 1 || levelOrNumber > totalLevels) {
        throw new RangeError(
          `Level ${levelOrNumber} is outside valid bounds [1, ${totalLevels}].`
        );
      }
      targetDef = levelsByNumber.get(levelOrNumber);
      if (!targetDef) {
        throw new Error(`Level ${levelOrNumber} is not registered.`);
      }
    } else {
      targetDef = validateWithBounds(levelOrNumber);
    }

    if (!options.bypassProgression && progression) {
      if (!progression.canSelectLevel(targetDef.number)) {
        const progSnap = progression.getSnapshot();
        throw new RangeError(
          `Level ${targetDef.number} is locked (unlocked up to ${progSnap.unlockedLevel}).`
        );
      }
    }

    const previousLevel = activeLevel;
    const previousMode = state?.getMode?.() ?? null;
    const wasLoopRunning = Boolean(game?.isLoopRunning?.());
    const previousLevelNumber =
      progression?.getSnapshot?.().currentLevel ??
      state?.getSnapshot?.().progression?.currentLevel ??
      1;
    const ctx = buildContext();

    isLoading = true;
    try {
      if (
        game &&
        (previousMode === GAME_MODES.RUNNING ||
          previousMode === GAME_MODES.PAUSED ||
          previousMode === GAME_MODES.COMPLETE)
      ) {
        game.stop();
      }
      input?.reset?.();

      events?.emit('level:loading', {
        fromLevel: previousLevelNumber,
        toLevel: targetDef.number,
        levelId: targetDef.id
      });

      try {
        applyLevelToRuntime(targetDef, ctx);

        if (progression && !options.bypassProgression) {
          progression.selectLevel(targetDef.number, ctx);
        } else if (progression && progression.canSelectLevel(targetDef.number)) {
          progression.selectLevel(targetDef.number, ctx);
        }
      } catch (loadError) {
        if (previousLevel) {
          try {
            applyLevelToRuntime(previousLevel, ctx);
            if (progression && progression.canSelectLevel(previousLevelNumber)) {
              progression.selectLevel(previousLevelNumber, ctx);
            }
            restoreModeAfterStop(previousMode, wasLoopRunning);
            game?.render?.(0);
          } catch {
            // Preserve original failure diagnostic if rollback also encounters an error.
          }
        }
        events?.emit('level:loadFailed', {
          fromLevel: previousLevelNumber,
          toLevel: targetDef.number,
          levelId: targetDef.id,
          error: loadError?.message ?? String(loadError)
        });
        throw loadError;
      }

      activeLevel = targetDef;
      if (options.register !== false && !levelsByNumber.has(targetDef.number)) {
        levelsByNumber.set(targetDef.number, targetDef);
      }

      const shouldStart =
        options.start !== undefined
          ? Boolean(options.start)
          : previousMode === GAME_MODES.RUNNING ||
            previousMode === GAME_MODES.COMPLETE ||
            Boolean(options.autoStart);

      if (shouldStart) {
        if (game && typeof game.start === 'function') {
          game.start({ startLoop: options.startLoop ?? wasLoopRunning });
        } else if (state) {
          state.setMode(GAME_MODES.RUNNING);
        }
      } else if (previousMode === GAME_MODES.PAUSED && options.preservePaused) {
        restoreModeAfterStop(GAME_MODES.PAUSED, false);
      }

      game?.render?.(0);

      const snapshot = getSnapshot();
      events?.emit('level:loaded', {
        fromLevel: previousLevelNumber,
        level: targetDef.number,
        levelId: targetDef.id,
        levelName: targetDef.name,
        snapshot
      });
      return snapshot;
    } finally {
      isLoading = false;
    }
  }

  return Object.freeze({
    registerLevel,
    registerLevels,
    hasLevel: (levelNumber) => levelsByNumber.has(levelNumber),
    getLevel: (levelNumber) => levelsByNumber.get(levelNumber) ?? null,
    listLevels: () =>
      Object.freeze(
        [...levelsByNumber.values()].sort((a, b) => a.number - b.number)
      ),
    loadLevel,
    getCurrentLevel: () => activeLevel,
    getCurrentLevelNumber: () =>
      activeLevel?.number ?? state?.getSnapshot?.().progression?.currentLevel ?? null,
    getSnapshot
  });
}
