import {
  FLYWHEEL_CONFIG,
  GAME_CONFIG,
  PLAYER_CONFIG,
  PUZZLE_CONFIG,
  SHADOW_CONFIG,
  TORQUE_CONFIG,
  WORLD_CONFIG
} from '../core/config.js';
import { GAME_MODES } from '../core/state.js';
import { createGate } from '../entities/gate.js';
import { createInteractable } from '../entities/interactable.js';
import { createSiphon } from '../entities/siphon.js';
import { createWaterVessel } from '../entities/waterVessel.js';
import { DEFAULT_CONDITION_EVALUATORS, normalizePuzzleDefinition } from '../systems/puzzle.js';
import { validateTorqueConfig } from '../systems/torque.js';
import { DEFAULT_WORLD_LAYOUT, normalizeWorldLayout } from '../ui/worldLayout.js';

const LEVEL_KEYS = new Set([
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
const PLAYER_KEYS = new Set(['spawnX', 'spawnY', 'facingX', 'facingY']);
const CAMERA_KEYS = new Set(['worldBounds']);
const FLYWHEEL_KEYS = new Set(['initialEnergy']);
const SHADOW_KEYS = new Set(['enabled', 'worldBounds']);
const BOUNDS_KEYS = new Set(['minX', 'minY', 'maxX', 'maxY']);
const OBSTACLE_KEYS = new Set(['id', 'x', 'y', 'width', 'height']);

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

function formatErrorMessage(err) {
  if (err instanceof Error && typeof err.message === 'string' && err.message.length > 0) {
    return err.message;
  }
  if (typeof err === 'string') {
    return err;
  }
  if (err && typeof err === 'object' && typeof err.message === 'string' && err.message.length > 0) {
    return err.message;
  }
  return String(err);
}

function transitionStateModeSafely(targetState, targetMode) {
  if (!targetState || !targetMode) {
    return;
  }
  const current = targetState.getMode();
  if (current === targetMode) {
    return;
  }
  if (current === GAME_MODES.BOOT && targetMode !== GAME_MODES.BOOT) {
    targetState.setMode(GAME_MODES.READY);
  }
  const afterBoot = targetState.getMode();
  if (afterBoot === targetMode) {
    return;
  }
  if (targetMode === GAME_MODES.READY) {
    if (
      afterBoot === GAME_MODES.RUNNING ||
      afterBoot === GAME_MODES.PAUSED ||
      afterBoot === GAME_MODES.COMPLETE ||
      afterBoot === GAME_MODES.MENU
    ) {
      targetState.setMode(GAME_MODES.READY);
    }
    return;
  }
  if (targetMode === GAME_MODES.MENU) {
    if (
      afterBoot === GAME_MODES.READY ||
      afterBoot === GAME_MODES.RUNNING ||
      afterBoot === GAME_MODES.PAUSED ||
      afterBoot === GAME_MODES.COMPLETE
    ) {
      targetState.setMode(GAME_MODES.MENU);
    }
    return;
  }
  if (targetMode === GAME_MODES.RUNNING) {
    if (
      afterBoot === GAME_MODES.READY ||
      afterBoot === GAME_MODES.PAUSED ||
      afterBoot === GAME_MODES.COMPLETE ||
      afterBoot === GAME_MODES.MENU
    ) {
      targetState.setMode(GAME_MODES.RUNNING);
    }
    return;
  }
  if (targetMode === GAME_MODES.PAUSED) {
    if (afterBoot === GAME_MODES.COMPLETE) {
      targetState.setMode(GAME_MODES.READY);
    }
    if (targetState.getMode() !== GAME_MODES.PAUSED) {
      targetState.setMode(GAME_MODES.PAUSED);
    }
    return;
  }
  if (targetMode === GAME_MODES.COMPLETE) {
    if (afterBoot === GAME_MODES.READY || afterBoot === GAME_MODES.PAUSED) {
      targetState.setMode(GAME_MODES.RUNNING);
    }
    if (targetState.getMode() === GAME_MODES.RUNNING) {
      targetState.setMode(GAME_MODES.COMPLETE);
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

function deriveObstaclesFromLayout(worldLayout) {
  const derived = [];
  const pillars = worldLayout.structures.pillars;
  for (let i = 0; i < pillars.length; i += 1) {
    const p = pillars[i];
    const half = p.size * 0.5;
    derived.push(
      Object.freeze({
        id: p.id ?? `pillar-${i}`,
        x: p.x - half,
        y: p.y - half,
        width: p.size,
        height: p.size
      })
    );
  }
  const pit = worldLayout.floor.turbinePit;
  if (pit) {
    const half = pit.radius === 51 ? 44 : Math.max(16, Math.round(pit.radius * 0.86));
    derived.push(
      Object.freeze({
        id: 'turbine-core',
        x: pit.x - half,
        y: pit.y - half,
        width: half * 2,
        height: half * 2
      })
    );
  }
  return Object.freeze(derived);
}

function normalizeObstacles(rawObstacles, worldLayout, hasCustomLayout) {
  if (rawObstacles === undefined) {
    return hasCustomLayout ? deriveObstaclesFromLayout(worldLayout) : WORLD_CONFIG.obstacles;
  }
  if (!Array.isArray(rawObstacles)) {
    throw new TypeError('level.obstacles must be an array.');
  }
  return Object.freeze(
    rawObstacles.map((obs, idx) => {
      assertPlainObject(obs, `level.obstacles[${idx}]`);
      assertAllowedKeys(obs, OBSTACLE_KEYS, `level.obstacles[${idx}]`);
      assertFiniteNumber(obs.x, `level.obstacles[${idx}].x`);
      assertFiniteNumber(obs.y, `level.obstacles[${idx}].y`);
      assertFiniteNumber(obs.width, `level.obstacles[${idx}].width`);
      assertFiniteNumber(obs.height, `level.obstacles[${idx}].height`);
      if (obs.width <= 0 || obs.height <= 0) {
        throw new RangeError(`level.obstacles[${idx}] width and height must be > 0.`);
      }
      const id = obs.id ?? `obstacle-${idx}`;
      assertNonEmptyString(id, `level.obstacles[${idx}].id`);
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

function validateTorqueOptions(rawTorque) {
  if (rawTorque === undefined) {
    return Object.freeze({ enabled: TORQUE_CONFIG.enabled });
  }
  assertPlainObject(rawTorque, 'level.torque');
  if (rawTorque.enabled !== undefined && typeof rawTorque.enabled !== 'boolean') {
    throw new TypeError(`level.torque.enabled must be a boolean, received ${rawTorque.enabled}.`);
  }
  const validated = validateTorqueConfig({ ...TORQUE_CONFIG, ...rawTorque });
  return Object.freeze({ ...rawTorque, enabled: validated.enabled });
}

function assertEntityExists(id, idSet, entityLabel, conditionType, contextLabel, levelId) {
  assertNonEmptyString(
    id,
    `Puzzle condition "${conditionType}" in ${contextLabel} of level "${levelId}" ${entityLabel} id`
  );
  if (!idSet.has(id)) {
    throw new Error(
      `Puzzle condition "${conditionType}" in ${contextLabel} of level "${levelId}" references missing ${entityLabel} "${id}".`
    );
  }
}

function assertEntityIdList(ids, idSet, entityLabel, conditionType, contextLabel, levelId) {
  if (!Array.isArray(ids) || ids.length === 0) {
    throw new TypeError(
      `Puzzle condition "${conditionType}" in ${contextLabel} of level "${levelId}" ${entityLabel}Ids must be a non-empty array.`
    );
  }
  for (let i = 0; i < ids.length; i += 1) {
    assertEntityExists(ids[i], idSet, entityLabel, conditionType, contextLabel, levelId);
  }
}

function validateConditionEntityReferences(condition, contextLabel, levelId, registryIds) {
  switch (condition.type) {
    case 'vesselLevel':
      assertEntityExists(
        condition.vesselId,
        registryIds.vesselIds,
        'vessel',
        condition.type,
        contextLabel,
        levelId
      );
      break;
    case 'vesselSynchronized':
      if (condition.vesselIds === undefined && condition.vesselId === undefined) {
        throw new TypeError(
          `Puzzle condition "${condition.type}" in ${contextLabel} of level "${levelId}" requires vesselId or vesselIds.`
        );
      }
      if (condition.vesselIds !== undefined) {
        assertEntityIdList(
          condition.vesselIds,
          registryIds.vesselIds,
          'vessel',
          condition.type,
          contextLabel,
          levelId
        );
      }
      if (condition.vesselId !== undefined) {
        assertEntityExists(
          condition.vesselId,
          registryIds.vesselIds,
          'vessel',
          condition.type,
          contextLabel,
          levelId
        );
      }
      break;
    case 'allVesselsSynchronized':
      if (condition.vesselIds !== undefined && condition.vesselIds !== null) {
        assertEntityIdList(
          condition.vesselIds,
          registryIds.vesselIds,
          'vessel',
          condition.type,
          contextLabel,
          levelId
        );
      }
      break;
    case 'siphonEnabled':
    case 'siphonState':
      assertEntityExists(
        condition.siphonId,
        registryIds.siphonIds,
        'siphon',
        condition.type,
        contextLabel,
        levelId
      );
      break;
    case 'gateState':
      assertEntityExists(
        condition.gateId,
        registryIds.gateIds,
        'gate',
        condition.type,
        contextLabel,
        levelId
      );
      break;
    case 'interactionTriggered':
      assertEntityExists(
        condition.interactableId,
        registryIds.interactableIds,
        'interactable',
        condition.type,
        contextLabel,
        levelId
      );
      break;
    default:
      break;
  }

  if (Array.isArray(condition.conditions)) {
    for (let i = 0; i < condition.conditions.length; i += 1) {
      validateConditionEntityReferences(
        condition.conditions[i],
        contextLabel,
        levelId,
        registryIds
      );
    }
  }
}

function validatePuzzleEntityReferences(normalizedPuzzle, levelId, registryIds) {
  const { objectives, failureConditions } = normalizedPuzzle;
  for (let i = 0; i < objectives.length; i += 1) {
    const obj = objectives[i];
    const contextLabel = `objective "${obj.id}"`;
    for (let j = 0; j < obj.conditions.length; j += 1) {
      validateConditionEntityReferences(obj.conditions[j], contextLabel, levelId, registryIds);
    }
  }
  for (let i = 0; i < failureConditions.length; i += 1) {
    const contextLabel = `failureConditions[${i}]`;
    validateConditionEntityReferences(
      failureConditions[i],
      contextLabel,
      levelId,
      registryIds
    );
  }
}

function validateRegistryPayloads(level) {
  const vesselIds = new Set();
  for (let i = 0; i < level.vessels.length; i += 1) {
    const entity = createWaterVessel(level.vessels[i]);
    const vid = entity.getId();
    if (vesselIds.has(vid)) {
      throw new Error(`Duplicate water vessel id in level "${level.id}": "${vid}".`);
    }
    vesselIds.add(vid);
  }

  const siphonIds = new Set();
  for (let i = 0; i < level.siphons.length; i += 1) {
    const entity = createSiphon(level.siphons[i]);
    const sid = entity.getId();
    if (siphonIds.has(sid)) {
      throw new Error(`Duplicate siphon id in level "${level.id}": "${sid}".`);
    }
    if (!vesselIds.has(entity.getSourceId())) {
      throw new Error(
        `Siphon "${sid}" in level "${level.id}" references missing source vessel "${entity.getSourceId()}".`
      );
    }
    if (!vesselIds.has(entity.getDestinationId())) {
      throw new Error(
        `Siphon "${sid}" in level "${level.id}" references missing destination vessel "${entity.getDestinationId()}".`
      );
    }
    siphonIds.add(sid);
  }

  const interactableIds = new Set();
  for (let i = 0; i < level.interactables.length; i += 1) {
    const entity = createInteractable(level.interactables[i]);
    const iid = entity.getId();
    if (interactableIds.has(iid)) {
      throw new Error(`Duplicate interactable id in level "${level.id}": "${iid}".`);
    }
    interactableIds.add(iid);
  }

  const gateIds = new Set();
  const claimedSiphons = new Map();
  for (let i = 0; i < level.gates.length; i += 1) {
    const entity = createGate(level.gates[i]);
    const gid = entity.getId();
    if (gateIds.has(gid)) {
      throw new Error(`Duplicate gate id in level "${level.id}": "${gid}".`);
    }
    if (interactableIds.has(`gate:${gid}`)) {
      throw new Error(
        `Gate interactable id "gate:${gid}" conflicts with an explicit interactable in level "${level.id}".`
      );
    }
    const controlled = entity.getSiphonIds();
    for (let j = 0; j < controlled.length; j += 1) {
      const sid = controlled[j];
      if (!siphonIds.has(sid)) {
        throw new Error(
          `Gate "${gid}" in level "${level.id}" references missing siphon "${sid}".`
        );
      }
      if (claimedSiphons.has(sid)) {
        throw new Error(
          `Siphon "${sid}" in level "${level.id}" is claimed by multiple gates ("${claimedSiphons.get(sid)}" and "${gid}").`
        );
      }
      claimedSiphons.set(sid, gid);
    }
    gateIds.add(gid);
  }

  if (level.puzzle !== null) {
    const normalizedPuzzle = normalizePuzzleDefinition(
      level.puzzle,
      DEFAULT_CONDITION_EVALUATORS,
      PUZZLE_CONFIG
    );
    const effectiveInteractableIds = new Set(interactableIds);
    for (const gid of gateIds) {
      effectiveInteractableIds.add(`gate:${gid}`);
    }
    validatePuzzleEntityReferences(normalizedPuzzle, level.id, {
      vesselIds,
      siphonIds,
      gateIds,
      interactableIds: effectiveInteractableIds
    });
  }
}

/**
 * Validates and normalizes a playable chamber definition without touching live state.
 */
export function normalizeLevelDefinition(rawLevel, { totalLevels = GAME_CONFIG.totalLevels } = {}) {
  assertPlainObject(rawLevel, 'Level definition');
  assertAllowedKeys(rawLevel, LEVEL_KEYS, 'level definition');

  if (!Number.isInteger(rawLevel.number)) {
    throw new TypeError(`Level number must be an integer, received ${rawLevel.number}.`);
  }
  if (rawLevel.number < 1 || rawLevel.number > totalLevels) {
    throw new RangeError(
      `Level number (${rawLevel.number}) must lie within [1, ${totalLevels}].`
    );
  }

  assertNonEmptyString(rawLevel.id, 'level.id');
  const name = rawLevel.name !== undefined ? rawLevel.name : rawLevel.id;
  assertNonEmptyString(name, 'level.name');
  const subtitle = rawLevel.subtitle !== undefined ? rawLevel.subtitle : '';
  if (typeof subtitle !== 'string') {
    throw new TypeError('level.subtitle must be a string.');
  }

  if (rawLevel.metadata !== undefined) {
    assertPlainObject(rawLevel.metadata, 'level.metadata');
  }
  const metadata = Object.freeze({ ...(rawLevel.metadata ?? {}) });

  const hasCustomLayout = rawLevel.worldLayout !== undefined && rawLevel.worldLayout !== null;
  const worldLayout = hasCustomLayout
    ? normalizeWorldLayout(rawLevel.worldLayout)
    : DEFAULT_WORLD_LAYOUT;

  const obstacles = normalizeObstacles(rawLevel.obstacles, worldLayout, hasCustomLayout);

  // Player spawn & facing
  const rawPlayer = rawLevel.player ?? {};
  assertPlainObject(rawPlayer, 'level.player');
  assertAllowedKeys(rawPlayer, PLAYER_KEYS, 'level.player');
  const spawnX = rawPlayer.spawnX ?? PLAYER_CONFIG.spawnX;
  const spawnY = rawPlayer.spawnY ?? PLAYER_CONFIG.spawnY;
  const facingX = rawPlayer.facingX ?? 0;
  const facingY = rawPlayer.facingY ?? -1;
  assertFiniteNumber(spawnX, 'level.player.spawnX');
  assertFiniteNumber(spawnY, 'level.player.spawnY');
  assertFiniteNumber(facingX, 'level.player.facingX');
  assertFiniteNumber(facingY, 'level.player.facingY');
  const facingLen = Math.hypot(facingX, facingY);
  if (facingLen <= 0) {
    throw new RangeError('level.player facing vector must be non-zero.');
  }
  const player = Object.freeze({
    spawnX,
    spawnY,
    facingX: facingX / facingLen,
    facingY: facingY / facingLen
  });

  // Camera bounds
  const rawCamera = rawLevel.camera ?? {};
  assertPlainObject(rawCamera, 'level.camera');
  assertAllowedKeys(rawCamera, CAMERA_KEYS, 'level.camera');
  const cameraWorldBounds =
    rawCamera.worldBounds !== undefined
      ? normalizeBounds(rawCamera.worldBounds, 'level.camera.worldBounds')
      : worldLayout.worldBounds;
  const camera = Object.freeze({ worldBounds: cameraWorldBounds });

  // Flywheel initial energy
  const rawFlywheel = rawLevel.flywheel ?? {};
  assertPlainObject(rawFlywheel, 'level.flywheel');
  assertAllowedKeys(rawFlywheel, FLYWHEEL_KEYS, 'level.flywheel');
  const initialEnergy = rawFlywheel.initialEnergy ?? FLYWHEEL_CONFIG.initialEnergy;
  assertFiniteNumber(initialEnergy, 'level.flywheel.initialEnergy');
  if (initialEnergy < FLYWHEEL_CONFIG.minEnergy || initialEnergy > FLYWHEEL_CONFIG.maxEnergy) {
    throw new RangeError(
      `level.flywheel.initialEnergy (${initialEnergy}) must lie within [${FLYWHEEL_CONFIG.minEnergy}, ${FLYWHEEL_CONFIG.maxEnergy}].`
    );
  }
  const flywheel = Object.freeze({ initialEnergy });

  // Torque
  const torque = validateTorqueOptions(rawLevel.torque);

  // Shadow
  const rawShadow = rawLevel.shadow ?? {};
  assertPlainObject(rawShadow, 'level.shadow');
  assertAllowedKeys(rawShadow, SHADOW_KEYS, 'level.shadow');
  if (rawShadow.enabled !== undefined && typeof rawShadow.enabled !== 'boolean') {
    throw new TypeError('level.shadow.enabled must be a boolean.');
  }
  const shadowBounds =
    rawShadow.worldBounds !== undefined
      ? normalizeBounds(rawShadow.worldBounds, 'level.shadow.worldBounds')
      : worldLayout.walkableBounds;
  const shadow = Object.freeze({
    enabled: rawShadow.enabled ?? SHADOW_CONFIG.enabled,
    worldBounds: shadowBounds
  });

  // Registries
  const vessels = rawLevel.vessels ?? [];
  const siphons = rawLevel.siphons ?? [];
  const gates = rawLevel.gates ?? [];
  const interactables = rawLevel.interactables ?? [];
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

  const puzzle = rawLevel.puzzle === undefined ? null : rawLevel.puzzle;

  const normalized = Object.freeze({
    number: rawLevel.number,
    id: rawLevel.id,
    name,
    subtitle,
    metadata,
    worldLayout,
    obstacles,
    player,
    camera,
    flywheel,
    torque,
    shadow,
    vessels: Object.freeze([...vessels]),
    siphons: Object.freeze([...siphons]),
    gates: Object.freeze([...gates]),
    interactables: Object.freeze([...interactables]),
    puzzle
  });

  validateRegistryPayloads(normalized);
  return normalized;
}

/**
 * Coordinates safe runtime level loading, dependency-ordered teardown and population,
 * pre-flight validation, progression enforcement, and rollback on partial failure.
 */
export function createLevelLoader({
  levels = [],
  initialLevelNumber = 1,
  totalLevels = GAME_CONFIG.totalLevels,
  game = null,
  state = null,
  events = null,
  progression = null,
  player = null,
  movement = null,
  cameraSystem = null,
  flywheel = null,
  energyManager = null,
  waterVessels = null,
  siphons = null,
  gates = null,
  interaction = null,
  torque = null,
  shadow = null,
  puzzle = null,
  setWorldLayout = null,
  resetControllers = null
} = {}) {
  if (!Number.isInteger(totalLevels) || totalLevels < 1) {
    throw new RangeError(`totalLevels must be a positive integer, received ${totalLevels}.`);
  }

  /** @type {Map<number, ReturnType<typeof normalizeLevelDefinition>>} */
  const levelsByNumber = new Map();
  let activeLevel = null;
  let isLoading = false;

  function registerLevel(rawLevel) {
    const normalized = normalizeLevelDefinition(rawLevel, { totalLevels });
    if (levelsByNumber.has(normalized.number)) {
      throw new Error(`Duplicate level number registered: ${normalized.number}.`);
    }
    levelsByNumber.set(normalized.number, normalized);
    if (normalized.number === initialLevelNumber && activeLevel === null) {
      activeLevel = normalized;
    }
    return normalized;
  }

  if (Array.isArray(levels)) {
    for (let i = 0; i < levels.length; i += 1) {
      registerLevel(levels[i]);
    }
  }

  function buildContext() {
    if (!state && !events) {
      return null;
    }
    return { config: GAME_CONFIG, state, events };
  }

  function clearRegistriesInOrder(ctx) {
    puzzle?.clearPuzzle?.(ctx);
    gates?.clear?.(ctx);
    siphons?.clear?.(ctx);
    waterVessels?.clear?.(ctx);
    interaction?.clear?.(ctx);
  }

  function resetChamberForLoadedLevel(ctx) {
    movement?.reset?.(ctx);
    cameraSystem?.reset?.(ctx);
    waterVessels?.reset?.(ctx);
    siphons?.reset?.(ctx);
    gates?.reset?.(ctx);
    flywheel?.reset?.(ctx);
    energyManager?.reset?.({ resetFlywheel: false }, ctx);
    torque?.reset?.(ctx);
    interaction?.reset?.(ctx);
    shadow?.reset?.(ctx);
    puzzle?.reset?.(ctx);
    resetControllers?.(ctx);
  }

  function validateProgressionSelection(levelDef, enforceProgression) {
    if (progression) {
      if (progression.canSelectLevel(levelDef.number)) {
        return;
      }
      const snap = progression.getSnapshot();
      if (!enforceProgression) {
        throw new RangeError(
          `Cannot bypass progression to load locked level ${levelDef.number} (unlocked up to ${snap.unlockedLevel}): progression currentLevel cannot exceed unlockedLevel.`
        );
      }
      throw new RangeError(
        `Level ${levelDef.number} is locked (unlocked up to ${snap.unlockedLevel}).`
      );
    }

    if (state) {
      const prog = state.getSnapshot().progression;
      if (levelDef.number > prog.unlockedLevel) {
        if (!enforceProgression) {
          throw new RangeError(
            `Cannot bypass progression to load locked level ${levelDef.number} (unlocked up to ${prog.unlockedLevel}): state currentLevel cannot exceed unlockedLevel.`
          );
        }
        throw new RangeError(
          `Level ${levelDef.number} is locked (unlocked up to ${prog.unlockedLevel}).`
        );
      }
    }
  }

  function validateFlywheelEnergyBounds(levelDef) {
    if (!flywheel) {
      return;
    }
    const min = flywheel.getMinEnergy();
    const max = flywheel.getMaxEnergy();
    if (levelDef.flywheel.initialEnergy < min || levelDef.flywheel.initialEnergy > max) {
      throw new RangeError(
        `level.flywheel.initialEnergy (${levelDef.flywheel.initialEnergy}) must lie within flywheel capacity [${min}, ${max}].`
      );
    }
  }

  function applyLevelToSystems(levelDef, ctx) {
    // 1. Tear down prior chamber entities & hazard timers safely.
    clearRegistriesInOrder(ctx);
    if (torque) {
      torque.configure({ enabled: false }, ctx);
    }
    resetControllers?.(ctx);

    // 2. Apply world geometry, layout, and system configurations.
    setWorldLayout?.(levelDef.worldLayout);
    movement?.setWorldGeometry?.({
      obstacles: levelDef.obstacles,
      bounds: levelDef.worldLayout.walkableBounds
    });
    torque?.setWorldGeometry?.({
      obstacles: levelDef.obstacles,
      bounds: levelDef.worldLayout.walkableBounds
    });
    cameraSystem?.setWorldBounds?.(levelDef.camera.worldBounds);

    if (shadow) {
      shadow.setEnabled(levelDef.shadow.enabled, ctx);
      shadow.setWorldBounds(levelDef.shadow.worldBounds, ctx);
    }

    if (flywheel) {
      flywheel.setInitialEnergy(levelDef.flywheel.initialEnergy);
    }

    if (torque) {
      torque.configure({ ...TORQUE_CONFIG, ...levelDef.torque }, ctx);
    }

    player?.setSpawn?.({
      x: levelDef.player.spawnX,
      y: levelDef.player.spawnY,
      facingX: levelDef.player.facingX,
      facingY: levelDef.player.facingY
    });
    movement?.reset?.(ctx);

    // 3. Populate new level registries in strict dependency order.
    waterVessels?.loadMany?.(levelDef.vessels, ctx);
    siphons?.loadMany?.(levelDef.siphons, ctx);
    gates?.loadMany?.(levelDef.gates, ctx);
    interaction?.loadMany?.(levelDef.interactables, { replace: false, ctx });
    if (puzzle) {
      if (levelDef.puzzle !== null) {
        puzzle.loadPuzzle(levelDef.puzzle, ctx);
      } else {
        puzzle.clearPuzzle(ctx);
      }
    }

    // 4. Reset runtime snapshots & timers to clean entry state.
    resetChamberForLoadedLevel(ctx);

    const targetState = ctx?.state ?? state;
    targetState?.setSystemSlice?.(
      'chamber',
      Object.freeze({
        number: levelDef.number,
        id: levelDef.id,
        name: levelDef.name,
        subtitle: levelDef.subtitle,
        ...(levelDef.metadata?.audioProfile !== undefined
          ? { audioProfile: levelDef.metadata.audioProfile }
          : {})
      })
    );
  }

  function resolveTargetDefinition(levelNumberOrDef) {
    if (typeof levelNumberOrDef === 'number') {
      if (!Number.isInteger(levelNumberOrDef) || levelNumberOrDef < 1 || levelNumberOrDef > totalLevels) {
        throw new RangeError(`Level number (${levelNumberOrDef}) must lie within [1, ${totalLevels}].`);
      }
      const found = levelsByNumber.get(levelNumberOrDef);
      if (!found) {
        throw new Error(`No level definition registered for level ${levelNumberOrDef}.`);
      }
      return found;
    }
    return normalizeLevelDefinition(levelNumberOrDef, { totalLevels });
  }

  function resolveShouldStart(startOption, prevMode) {
    if (startOption === true || startOption === false) {
      return startOption;
    }
    return (
      prevMode === GAME_MODES.RUNNING ||
      prevMode === GAME_MODES.PAUSED ||
      prevMode === GAME_MODES.COMPLETE ||
      prevMode === GAME_MODES.MENU
    );
  }

  function loadLevel(
    levelNumberOrDef,
    { enforceProgression = true, start = 'auto', startLoop } = {}
  ) {
    if (isLoading) {
      throw new Error('Concurrent level loading is not supported.');
    }

    // Pre-flight validation (zero live mutations).
    const targetLevel = resolveTargetDefinition(levelNumberOrDef);

    validateProgressionSelection(targetLevel, enforceProgression);
    validateFlywheelEnergyBounds(targetLevel);

    const ctx = buildContext();
    const previousLevel = activeLevel;
    const previousMode = state?.getMode?.() ?? null;
    const wasLoopRunning = Boolean(game?.isLoopRunning?.());
    const useStartLoop = startLoop !== undefined ? Boolean(startLoop) : wasLoopRunning;
    const previousProgLevel = progression?.getSnapshot?.()?.currentLevel ?? null;

    isLoading = true;
    try {
      if (
        game &&
        (previousMode === GAME_MODES.RUNNING ||
          previousMode === GAME_MODES.PAUSED ||
          previousMode === GAME_MODES.COMPLETE ||
          previousMode === GAME_MODES.MENU)
      ) {
        game.stop();
      }

      try {
        applyLevelToSystems(targetLevel, ctx);

        if (progression) {
          progression.selectLevel(targetLevel.number, ctx);
        } else if (state) {
          state.setCurrentLevel(targetLevel.number);
        }

        state?.reset?.({ resetProgression: false });
        activeLevel = targetLevel;

        if (game && resolveShouldStart(start, previousMode)) {
          game.start({ startLoop: useStartLoop });
        } else if (!game && state && resolveShouldStart(start, previousMode)) {
          if (state.getMode() !== GAME_MODES.RUNNING) {
            state.setMode(GAME_MODES.RUNNING);
          }
        }
        game?.render?.(0);

        const loadedSnapshot = Object.freeze({
          number: targetLevel.number,
          id: targetLevel.id,
          name: targetLevel.name,
          subtitle: targetLevel.subtitle
        });
        events?.emit('level:loaded', {
          level: loadedSnapshot,
          previousLevelNumber: previousProgLevel
        });
        return targetLevel;
      } catch (loadError) {
        let rolledBack = false;
        let rollbackError = null;
        if (previousLevel) {
          try {
            applyLevelToSystems(previousLevel, ctx);
            if (progression && previousProgLevel !== null && progression.canSelectLevel(previousProgLevel)) {
              progression.selectLevel(previousProgLevel, ctx);
            }
            state?.reset?.({ resetProgression: false });
            if (game) {
              if (previousMode === GAME_MODES.RUNNING) {
                game.start({ startLoop: wasLoopRunning });
              } else if (previousMode === GAME_MODES.PAUSED) {
                game.start({ startLoop: wasLoopRunning });
                game.pause();
              } else if (previousMode === GAME_MODES.COMPLETE) {
                game.start({ startLoop: wasLoopRunning });
                transitionStateModeSafely(state, GAME_MODES.COMPLETE);
              } else if (previousMode === GAME_MODES.MENU) {
                if (typeof game.enterMenu === 'function') {
                  game.enterMenu({ startLoop: wasLoopRunning });
                } else {
                  transitionStateModeSafely(state, GAME_MODES.MENU);
                }
              }
            } else if (state) {
              transitionStateModeSafely(state, previousMode);
            }
            game?.render?.(0);
            rolledBack = true;
          } catch (err) {
            rolledBack = false;
            rollbackError = err;
          }
        }

        events?.emit('level:loadFailed', {
          levelNumber: targetLevel.number,
          levelId: targetLevel.id,
          error: formatErrorMessage(loadError),
          rolledBack,
          rollbackError: rollbackError !== null ? formatErrorMessage(rollbackError) : null
        });
        throw loadError;
      }
    } finally {
      isLoading = false;
    }
  }

  return Object.freeze({
    registerLevel,
    getLevel: (levelNumber) => levelsByNumber.get(levelNumber) ?? null,
    hasLevel: (levelNumber) => levelsByNumber.has(levelNumber),
    getRegisteredLevels: () =>
      Object.freeze([...levelsByNumber.values()].sort((a, b) => a.number - b.number)),
    getCurrentLevel: () => activeLevel,
    loadLevel
  });
}
