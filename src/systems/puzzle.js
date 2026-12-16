import { PUZZLE_CONFIG } from '../core/config.js';
import { TORQUE_STATES } from './torque.js';

export const PUZZLE_STATUS = Object.freeze({
  IDLE: 'idle',
  ACTIVE: 'active',
  COMPLETED: 'completed',
  FAILED: 'failed'
});

export const OBJECTIVE_STATUS = Object.freeze({
  LOCKED: 'locked',
  ACTIVE: 'active',
  COMPLETED: 'completed'
});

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

const VALID_COMPARISON_OPERATORS = new Set(['>', '>=', '<', '<=', '===', '==', '!==', '!=']);
const VALID_TORQUE_STATES = new Set(Object.values(TORQUE_STATES));

function assertValidOperator(operator, label) {
  if (operator === undefined) {
    return '>=';
  }
  if (typeof operator !== 'string') {
    throw new TypeError(`${label} operator must be a string.`);
  }
  if (!VALID_COMPARISON_OPERATORS.has(operator)) {
    throw new RangeError(`Unsupported ${label} comparison operator: "${operator}".`);
  }
  return operator;
}

function compareNumeric(actual, operator, expected) {
  if (typeof actual !== 'number' || !Number.isFinite(actual)) {
    return false;
  }
  switch (operator) {
    case '>':
      return actual > expected;
    case '>=':
      return actual >= expected;
    case '<':
      return actual < expected;
    case '<=':
      return actual <= expected;
    case '===':
    case '==':
      return actual === expected;
    case '!==':
    case '!=':
      return actual !== expected;
    default:
      return false;
  }
}

function getActiveTorqueSnapshot(systems) {
  const torqueSystem = systems?.torque;
  if (!torqueSystem) {
    return null;
  }
  const snap = torqueSystem.getSnapshot?.();
  if (!snap || !snap.enabled) {
    return null;
  }
  return snap;
}

function evaluateVesselLevel(condition, { systems }) {
  const vessel = systems.waterVessels?.get?.(condition.vesselId);
  if (!vessel) {
    return false;
  }
  if (condition.requireEnabled && !vessel.isEnabled()) {
    return false;
  }
  const level = vessel.getLevel();
  if (condition.minLevel !== undefined && level < condition.minLevel) {
    return false;
  }
  if (condition.maxLevel !== undefined && level > condition.maxLevel) {
    return false;
  }
  if (condition.targetLevel !== undefined) {
    const tol = condition.tolerance ?? 0;
    if (Math.abs(level - condition.targetLevel) > tol) {
      return false;
    }
  }
  return true;
}

function evaluateVesselSynchronized(condition, { systems }) {
  const waterVessels = systems.waterVessels;
  if (!waterVessels) {
    return false;
  }
  const requireEnabled = condition.requireEnabled ?? true;
  const ids = condition.vesselIds ?? (condition.vesselId ? [condition.vesselId] : []);
  if (ids.length === 0) {
    return false;
  }

  for (let i = 0; i < ids.length; i += 1) {
    const vessel = waterVessels.get?.(ids[i]);
    if (!vessel) {
      return false;
    }
    if (requireEnabled && !vessel.isEnabled()) {
      return false;
    }
    if (!vessel.isSynchronized()) {
      return false;
    }
  }
  return true;
}

function evaluateAllVesselsSynchronized(condition, { systems }) {
  const waterVessels = systems.waterVessels;
  if (!waterVessels || typeof waterVessels.list !== 'function') {
    return false;
  }
  const requireEnabled = condition.requireEnabled ?? true;
  const targetIds = condition.vesselIds ? new Set(condition.vesselIds) : null;
  const all = waterVessels.list();

  let checked = 0;
  for (let i = 0; i < all.length; i += 1) {
    const snap = all[i];
    if (targetIds && !targetIds.has(snap.id)) {
      continue;
    }
    if (!targetIds && requireEnabled && !snap.enabled) {
      continue;
    }
    if (targetIds && requireEnabled && !snap.enabled) {
      return false;
    }
    checked += 1;
    if (!snap.synchronized) {
      return false;
    }
  }

  if (targetIds && checked !== targetIds.size) {
    return false;
  }
  return checked > 0;
}

function evaluateSiphonEnabled(condition, { systems }) {
  const siphon = systems.siphons?.get?.(condition.siphonId);
  if (!siphon) {
    return false;
  }
  const expected = condition.enabled ?? true;
  return siphon.isEnabled() === Boolean(expected);
}

function evaluateSiphonState(condition, { systems }) {
  const siphon = systems.siphons?.get?.(condition.siphonId);
  if (!siphon) {
    return false;
  }
  return siphon.getState() === condition.state;
}

function evaluateGateState(condition, { systems }) {
  const gate = systems.gates?.get?.(condition.gateId);
  if (!gate) {
    return false;
  }
  if (condition.requireEnabled && !gate.isEnabled()) {
    return false;
  }
  const expectedOpen = condition.open ?? true;
  return gate.isOpen() === Boolean(expectedOpen);
}

function evaluateFlywheelEnergy(condition, { systems }) {
  const snap = systems.flywheel?.getSnapshot?.();
  if (!snap) {
    return false;
  }
  if (condition.minEnergy !== undefined && snap.energy < condition.minEnergy) {
    return false;
  }
  if (condition.minPercentage !== undefined && snap.percentage < condition.minPercentage) {
    return false;
  }
  if (condition.fullyCharged === true && !snap.fullyCharged) {
    return false;
  }
  return true;
}

function evaluatePlayerInZone(condition, { systems }) {
  const pos = systems.player?.getPosition?.();
  if (!pos) {
    return false;
  }
  if (condition.radius !== undefined) {
    return Math.hypot(pos.x - condition.x, pos.y - condition.y) <= condition.radius;
  }
  const halfW = (condition.width ?? 0) * 0.5;
  const halfH = (condition.height ?? 0) * 0.5;
  return (
    pos.x >= condition.x - halfW &&
    pos.x <= condition.x + halfW &&
    pos.y >= condition.y - halfH &&
    pos.y <= condition.y + halfH
  );
}

function evaluateInteractionTriggered(condition, { triggeredInteractions }) {
  return triggeredInteractions.has(condition.interactableId);
}

function evaluateShadowCaught(_condition, { systems }) {
  const shadowSystem = systems.shadow;
  if (!shadowSystem) {
    return false;
  }
  const snap = shadowSystem.getSnapshot?.();
  if (!snap) {
    return Boolean(shadowSystem.isEnabled?.() && shadowSystem.getShadow?.()?.isCaught?.());
  }
  return Boolean(snap.enabled && snap.caught);
}

function evaluateTorqueInstability(condition, { systems }) {
  const snap = getActiveTorqueSnapshot(systems);
  if (!snap) {
    return false;
  }
  const target = condition.value ?? condition.threshold;
  const operator = condition.operator ?? '>=';
  return compareNumeric(snap.instability, operator, target);
}

function evaluateTorqueState(condition, { systems }) {
  const snap = getActiveTorqueSnapshot(systems);
  if (!snap) {
    return false;
  }
  const expectedState = condition.value ?? condition.state;
  return snap.state === expectedState;
}

function evaluateTorqueSpikeCount(condition, { systems }) {
  const snap = getActiveTorqueSnapshot(systems);
  if (!snap) {
    return false;
  }
  const target = condition.value ?? condition.count;
  const operator = condition.operator ?? '>=';
  return compareNumeric(snap.spikeCount, operator, target);
}

function evaluateTorqueRecovered(condition, { systems }) {
  const snap = getActiveTorqueSnapshot(systems);
  if (!snap) {
    return false;
  }
  const minCount = condition.minCount ?? condition.value ?? 1;
  return Boolean(snap.recovered && (snap.recoveredCount ?? 0) >= minCount);
}

function evaluateTorqueSpikeLimit(condition, { systems }) {
  const snap = getActiveTorqueSnapshot(systems);
  if (!snap) {
    return false;
  }
  const limit = condition.value ?? condition.limit ?? condition.maxSpikes;
  const operator = condition.operator ?? '>=';
  return compareNumeric(snap.spikeCount, operator, limit);
}

function evaluateCustom(condition, payload) {
  return Boolean(condition.predicate(payload));
}

export const DEFAULT_CONDITION_EVALUATORS = Object.freeze({
  vesselLevel: evaluateVesselLevel,
  vesselSynchronized: evaluateVesselSynchronized,
  allVesselsSynchronized: evaluateAllVesselsSynchronized,
  siphonEnabled: evaluateSiphonEnabled,
  siphonState: evaluateSiphonState,
  gateState: evaluateGateState,
  flywheelEnergy: evaluateFlywheelEnergy,
  playerInZone: evaluatePlayerInZone,
  interactionTriggered: evaluateInteractionTriggered,
  shadowCaught: evaluateShadowCaught,
  torqueInstability: evaluateTorqueInstability,
  torqueState: evaluateTorqueState,
  torqueSpikeCount: evaluateTorqueSpikeCount,
  torqueRecovered: evaluateTorqueRecovered,
  torqueSpikeLimit: evaluateTorqueSpikeLimit,
  custom: evaluateCustom
});

const DEFAULT_FAILURE_REASONS = Object.freeze({
  shadowCaught: 'Caught by the trailing shadow.',
  torqueSpikeLimit: 'Backspin torque exceeded safe limits.'
});

function sortTopologically(objectives, byId) {
  const visiting = new Set();
  const visited = new Set();
  const ordered = [];

  function visit(obj) {
    if (visited.has(obj.id)) {
      return;
    }
    if (visiting.has(obj.id)) {
      throw new Error(`Circular objective dependency detected at "${obj.id}".`);
    }
    visiting.add(obj.id);
    for (let i = 0; i < obj.dependsOn.length; i += 1) {
      const depId = obj.dependsOn[i];
      const dep = byId.get(depId);
      if (!dep) {
        throw new Error(`Objective "${obj.id}" depends on unknown objective "${depId}".`);
      }
      visit(dep);
    }
    visiting.delete(obj.id);
    visited.add(obj.id);
    ordered.push(obj);
  }

  for (let i = 0; i < objectives.length; i += 1) {
    visit(objectives[i]);
  }
  return ordered;
}

function normalizeCondition(condition, evaluators) {
  if (!condition || typeof condition !== 'object') {
    throw new TypeError('Condition must be an object.');
  }
  assertNonEmptyString(condition.type, 'Condition type');
  if (!evaluators[condition.type]) {
    throw new Error(`Unknown puzzle condition type: "${condition.type}".`);
  }
  if (condition.type === 'custom' && typeof condition.predicate !== 'function') {
    throw new TypeError('Custom condition requires a predicate function.');
  }
  if (condition.type === 'torqueInstability') {
    assertValidOperator(condition.operator, 'torqueInstability');
    const threshold = condition.value ?? condition.threshold;
    assertFiniteNumber(threshold, 'torqueInstability threshold');
    if (threshold < 0) {
      throw new RangeError('torqueInstability threshold must be non-negative.');
    }
  } else if (condition.type === 'torqueState') {
    const targetState = condition.value ?? condition.state;
    assertNonEmptyString(targetState, 'torqueState value');
    if (!VALID_TORQUE_STATES.has(targetState)) {
      throw new RangeError(`Invalid torqueState value: "${targetState}".`);
    }
  } else if (condition.type === 'torqueSpikeCount') {
    assertValidOperator(condition.operator, 'torqueSpikeCount');
    const count = condition.value ?? condition.count;
    assertFiniteNumber(count, 'torqueSpikeCount value');
    if (count < 0) {
      throw new RangeError('torqueSpikeCount value must be non-negative.');
    }
  } else if (condition.type === 'torqueRecovered') {
    const minCount = condition.minCount ?? condition.value;
    if (minCount !== undefined) {
      assertFiniteNumber(minCount, 'torqueRecovered minCount');
      if (minCount < 1) {
        throw new RangeError('torqueRecovered minCount must be at least 1.');
      }
    }
  } else if (condition.type === 'torqueSpikeLimit') {
    assertValidOperator(condition.operator, 'torqueSpikeLimit');
    const limit = condition.value ?? condition.limit ?? condition.maxSpikes;
    assertFiniteNumber(limit, 'torqueSpikeLimit value');
    if (limit < 1) {
      throw new RangeError('torqueSpikeLimit value must be at least 1.');
    }
  }
  return Object.freeze({ ...condition });
}

export function normalizePuzzleDefinition(
  def,
  evaluators = DEFAULT_CONDITION_EVALUATORS,
  config = PUZZLE_CONFIG
) {
  if (!def || typeof def !== 'object') {
    throw new TypeError('Puzzle definition must be an object.');
  }
  assertNonEmptyString(def.id, 'Puzzle id');
  const name = def.name !== undefined ? def.name : def.id;
  assertNonEmptyString(name, 'Puzzle name');

  if (!Array.isArray(def.objectives) || def.objectives.length === 0) {
    throw new TypeError('Puzzle definition must include a non-empty objectives array.');
  }

  const seenIds = new Set();
  const byId = new Map();
  const objectives = [];

  for (let i = 0; i < def.objectives.length; i += 1) {
    const raw = def.objectives[i];
    if (!raw || typeof raw !== 'object') {
      throw new TypeError(`Objective at index ${i} must be an object.`);
    }
    assertNonEmptyString(raw.id, `Objective[${i}].id`);
    if (seenIds.has(raw.id)) {
      throw new Error(`Duplicate objective id: "${raw.id}".`);
    }
    seenIds.add(raw.id);

    const title = raw.title !== undefined ? raw.title : raw.id;
    assertNonEmptyString(title, `Objective "${raw.id}" title`);

    const conditionMode = raw.conditionMode ?? config.defaultConditionMode ?? 'all';
    if (conditionMode !== 'all' && conditionMode !== 'any') {
      throw new RangeError(`Invalid conditionMode "${conditionMode}" on objective "${raw.id}".`);
    }

    if (!Array.isArray(raw.conditions) || raw.conditions.length === 0) {
      throw new TypeError(`Objective "${raw.id}" must include a non-empty conditions array.`);
    }

    const dependsOn = raw.dependsOn ?? [];
    if (!Array.isArray(dependsOn)) {
      throw new TypeError(`Objective "${raw.id}" dependsOn must be an array.`);
    }

    const normalized = {
      id: raw.id,
      title,
      description: typeof raw.description === 'string' ? raw.description : '',
      required: raw.required !== undefined ? Boolean(raw.required) : config.defaultRequired ?? true,
      sticky: raw.sticky !== undefined ? Boolean(raw.sticky) : config.defaultSticky ?? false,
      hiddenUntilUnlocked: Boolean(raw.hiddenUntilUnlocked),
      conditionMode,
      dependsOn: Object.freeze([...dependsOn]),
      conditions: Object.freeze(raw.conditions.map((c) => normalizeCondition(c, evaluators)))
    };

    objectives.push(normalized);
    byId.set(normalized.id, normalized);
  }

  const evaluationOrder = sortTopologically(objectives, byId);
  const failureConditions = Array.isArray(def.failureConditions)
    ? Object.freeze(def.failureConditions.map((c) => normalizeCondition(c, evaluators)))
    : Object.freeze([]);

  return Object.freeze({
    id: def.id,
    name,
    description: typeof def.description === 'string' ? def.description : '',
    lockOnComplete:
      def.lockOnComplete !== undefined
        ? Boolean(def.lockOnComplete)
        : config.lockOnComplete ?? PUZZLE_CONFIG.lockOnComplete,
    objectives: Object.freeze(objectives),
    evaluationOrder: Object.freeze(evaluationOrder),
    failureConditions,
    metadata: Object.freeze({ ...(def.metadata ?? {}) })
  });
}

const REEVALUATION_EVENTS = Object.freeze([
  'vessel:levelChanged',
  'vessel:targetChanged',
  'vessel:synchronized',
  'vessel:unsynchronized',
  'vessel:enabledChanged',
  'vessel:reset',
  'waterFlow:started',
  'waterFlow:stopped',
  'waterFlow:blocked',
  'waterFlow:completed',
  'siphon:enabledChanged',
  'siphon:reset',
  'gate:opened',
  'gate:closed',
  'gate:enabledChanged',
  'gate:reset',
  'flywheel:energyChanged',
  'flywheel:fullyCharged',
  'flywheel:reset',
  'energy:consumed',
  'energy:low',
  'energy:restored',
  'shadow:caught',
  'shadow:reset',
  'torque:warningStarted',
  'torque:warningEnded',
  'torque:spikeTriggered',
  'torque:recovered',
  'torque:reset'
]);

/**
 * Modular Puzzle & Objective System coordinating existing gameplay systems
 * without duplicating vessel, siphon, gate, or energy state.
 */
export function createPuzzleSystem({
  puzzle = null,
  systems = {},
  conditionEvaluators = {},
  config = PUZZLE_CONFIG,
  events: fallbackEvents = null
} = {}) {
  const evaluators = Object.freeze({
    ...DEFAULT_CONDITION_EVALUATORS,
    ...conditionEvaluators
  });

  let currentPuzzle = null;
  let puzzleStatus = PUZZLE_STATUS.IDLE;
  let failureReason = null;
  let completionEmitted = false;
  let failureEmitted = false;
  let lastContext = null;
  let unbindBusListeners = null;

  /** @type {Map<string, { status: string, satisfiedCount: number, progress: number, latched: boolean }>} */
  const runtimeById = new Map();
  const triggeredInteractions = new Set();
  const observers = new Set();

  function addObserver(observer) {
    if (typeof observer !== 'function') {
      return () => {};
    }
    observers.add(observer);
    return () => {
      observers.delete(observer);
    };
  }

  function notifyObservers(eventName, payload, snapshot) {
    for (const observer of observers) {
      observer(eventName, payload, snapshot);
    }
  }

  function resolveEvents(ctxOverride) {
    return ctxOverride?.events ?? lastContext?.events ?? fallbackEvents;
  }

  function resolveState(ctxOverride) {
    return ctxOverride?.state ?? lastContext?.state ?? null;
  }

  function evaluateCondition(condition, ctx) {
    const fn = evaluators[condition.type];
    return Boolean(
      fn(condition, {
        systems,
        state: resolveState(ctx),
        ctx,
        triggeredInteractions
      })
    );
  }

  function computeObjectiveSatisfied(obj, ctx) {
    const conditions = obj.conditions;
    let satisfiedCount = 0;

    for (let i = 0; i < conditions.length; i += 1) {
      if (evaluateCondition(conditions[i], ctx)) {
        satisfiedCount += 1;
      }
    }

    const total = conditions.length;
    const isMet = obj.conditionMode === 'any' ? satisfiedCount > 0 : satisfiedCount === total;
    const progress =
      obj.conditionMode === 'any' ? (satisfiedCount > 0 ? 1 : 0) : satisfiedCount / total;

    return { satisfiedCount, total, isMet, progress };
  }

  function initializeRuntimeStates() {
    runtimeById.clear();
    triggeredInteractions.clear();
    failureReason = null;
    completionEmitted = false;
    failureEmitted = false;

    if (!currentPuzzle) {
      puzzleStatus = PUZZLE_STATUS.IDLE;
      return;
    }

    puzzleStatus = PUZZLE_STATUS.ACTIVE;
    for (let i = 0; i < currentPuzzle.objectives.length; i += 1) {
      const obj = currentPuzzle.objectives[i];
      const unlocked = obj.dependsOn.length === 0;
      runtimeById.set(obj.id, {
        status: unlocked ? OBJECTIVE_STATUS.ACTIVE : OBJECTIVE_STATUS.LOCKED,
        satisfiedCount: 0,
        progress: 0,
        latched: false
      });
    }
  }

  function buildObjectiveSnapshot(obj) {
    const rt = runtimeById.get(obj.id);
    return Object.freeze({
      id: obj.id,
      title: obj.title,
      description: obj.description,
      required: obj.required,
      sticky: obj.sticky,
      hiddenUntilUnlocked: obj.hiddenUntilUnlocked,
      dependsOn: obj.dependsOn,
      conditionMode: obj.conditionMode,
      status: rt.status,
      completed: rt.status === OBJECTIVE_STATUS.COMPLETED,
      satisfiedCount: rt.satisfiedCount,
      totalConditions: obj.conditions.length,
      progress: rt.progress
    });
  }

  function getSnapshot() {
    if (!currentPuzzle) {
      return Object.freeze({
        hasPuzzle: false,
        id: null,
        name: null,
        description: '',
        status: PUZZLE_STATUS.IDLE,
        completed: false,
        failed: false,
        failureReason: null,
        requiredCount: 0,
        completedRequiredCount: 0,
        optionalCount: 0,
        completedOptionalCount: 0,
        currentObjective: null,
        activeObjectiveIds: Object.freeze([]),
        objectives: Object.freeze([]),
        byId: Object.freeze({})
      });
    }

    const snapshots = [];
    const byId = {};
    const activeObjectiveIds = [];
    let requiredCount = 0;
    let completedRequiredCount = 0;
    let optionalCount = 0;
    let completedOptionalCount = 0;
    let currentObjective = null;

    for (let i = 0; i < currentPuzzle.objectives.length; i += 1) {
      const snap = buildObjectiveSnapshot(currentPuzzle.objectives[i]);
      snapshots.push(snap);
      byId[snap.id] = snap;

      if (snap.status === OBJECTIVE_STATUS.ACTIVE) {
        activeObjectiveIds.push(snap.id);
        if (!currentObjective && snap.required) {
          currentObjective = snap;
        }
      }

      if (snap.required) {
        requiredCount += 1;
        if (snap.completed) {
          completedRequiredCount += 1;
        }
      } else {
        optionalCount += 1;
        if (snap.completed) {
          completedOptionalCount += 1;
        }
      }
    }

    if (!currentObjective && activeObjectiveIds.length > 0) {
      currentObjective = byId[activeObjectiveIds[0]];
    }

    return Object.freeze({
      hasPuzzle: true,
      id: currentPuzzle.id,
      name: currentPuzzle.name,
      description: currentPuzzle.description,
      status: puzzleStatus,
      completed: puzzleStatus === PUZZLE_STATUS.COMPLETED,
      failed: puzzleStatus === PUZZLE_STATUS.FAILED,
      failureReason,
      requiredCount,
      completedRequiredCount,
      optionalCount,
      completedOptionalCount,
      currentObjective,
      activeObjectiveIds: Object.freeze(activeObjectiveIds),
      objectives: Object.freeze(snapshots),
      byId: Object.freeze(byId)
    });
  }

  function syncSlice(ctxOverride = lastContext) {
    resolveState(ctxOverride)?.setSystemSlice?.('puzzle', getSnapshot());
  }

  function evaluate(ctxOverride = lastContext, { emitEvents = true } = {}) {
    if (!currentPuzzle) {
      syncSlice(ctxOverride);
      return getSnapshot();
    }

    if (
      puzzleStatus === PUZZLE_STATUS.FAILED ||
      (puzzleStatus === PUZZLE_STATUS.COMPLETED && currentPuzzle.lockOnComplete)
    ) {
      syncSlice(ctxOverride);
      return getSnapshot();
    }

    const events = emitEvents ? resolveEvents(ctxOverride) : null;

    // 1. Check optional failure conditions first.
    for (let i = 0; i < currentPuzzle.failureConditions.length; i += 1) {
      const fc = currentPuzzle.failureConditions[i];
      if (evaluateCondition(fc, ctxOverride)) {
        puzzleStatus = PUZZLE_STATUS.FAILED;
        failureReason = fc.reason ?? DEFAULT_FAILURE_REASONS[fc.type] ?? fc.type;
        syncSlice(ctxOverride);
        if (!failureEmitted) {
          failureEmitted = true;
          const failPayload = {
            puzzleId: currentPuzzle.id,
            reason: failureReason
          };
          events?.emit('puzzle:failed', failPayload);
          notifyObservers('puzzle:failed', failPayload, getSnapshot());
        }
        return getSnapshot();
      }
    }

    // 2. Evaluate objectives in topological order (prerequisites before dependents).
    for (let i = 0; i < currentPuzzle.evaluationOrder.length; i += 1) {
      const obj = currentPuzzle.evaluationOrder[i];
      const rt = runtimeById.get(obj.id);
      const previousStatus = rt.status;

      const prerequisitesMet = obj.dependsOn.every(
        (depId) => runtimeById.get(depId)?.status === OBJECTIVE_STATUS.COMPLETED
      );

      if (!prerequisitesMet) {
        rt.status = OBJECTIVE_STATUS.LOCKED;
        if (!obj.sticky) {
          rt.latched = false;
        }
        const check = computeObjectiveSatisfied(obj, ctxOverride);
        rt.satisfiedCount = check.satisfiedCount;
        rt.progress = check.progress;

        if (previousStatus === OBJECTIVE_STATUS.COMPLETED) {
          events?.emit('puzzle:objectiveReverted', {
            puzzleId: currentPuzzle.id,
            objectiveId: obj.id,
            objective: buildObjectiveSnapshot(obj)
          });
        }
        continue;
      }

      if (previousStatus === OBJECTIVE_STATUS.LOCKED) {
        rt.status = OBJECTIVE_STATUS.ACTIVE;
        events?.emit('puzzle:objectiveUnlocked', {
          puzzleId: currentPuzzle.id,
          objectiveId: obj.id,
          objective: buildObjectiveSnapshot(obj)
        });
      }

      const check = computeObjectiveSatisfied(obj, ctxOverride);
      rt.satisfiedCount = check.satisfiedCount;
      rt.progress = rt.latched ? 1 : check.progress;

      if (rt.latched || check.isMet) {
        if (obj.sticky) {
          rt.latched = true;
          rt.progress = 1;
        }
        rt.status = OBJECTIVE_STATUS.COMPLETED;
        if (previousStatus !== OBJECTIVE_STATUS.COMPLETED) {
          events?.emit('puzzle:objectiveCompleted', {
            puzzleId: currentPuzzle.id,
            objectiveId: obj.id,
            required: obj.required,
            objective: buildObjectiveSnapshot(obj)
          });
        }
      } else {
        rt.status = OBJECTIVE_STATUS.ACTIVE;
        if (previousStatus === OBJECTIVE_STATUS.COMPLETED) {
          events?.emit('puzzle:objectiveReverted', {
            puzzleId: currentPuzzle.id,
            objectiveId: obj.id,
            objective: buildObjectiveSnapshot(obj)
          });
        }
      }
    }

    // 3. Check overall puzzle completion across required objectives.
    const allRequiredDone = currentPuzzle.objectives.every(
      (obj) => !obj.required || runtimeById.get(obj.id)?.status === OBJECTIVE_STATUS.COMPLETED
    );

    if (allRequiredDone) {
      puzzleStatus = PUZZLE_STATUS.COMPLETED;
      const snap = getSnapshot();
      syncSlice(ctxOverride);
      if (!completionEmitted) {
        completionEmitted = true;
        const completePayload = {
          puzzleId: currentPuzzle.id,
          completedRequiredCount: snap.completedRequiredCount,
          completedOptionalCount: snap.completedOptionalCount
        };
        events?.emit('puzzle:completed', completePayload);
        notifyObservers('puzzle:completed', completePayload, snap);
      }
      return snap;
    }

    puzzleStatus = PUZZLE_STATUS.ACTIVE;
    const snap = getSnapshot();
    syncSlice(ctxOverride);
    return snap;
  }

  function loadPuzzle(def, ctxOverride = lastContext) {
    currentPuzzle = normalizePuzzleDefinition(def, evaluators, config);
    initializeRuntimeStates();
    evaluate(ctxOverride, { emitEvents: false });

    const snap = getSnapshot();
    resolveEvents(ctxOverride)?.emit('puzzle:loaded', {
      puzzleId: currentPuzzle.id,
      objectiveCount: currentPuzzle.objectives.length,
      puzzle: snap
    });
    return snap;
  }

  function clearPuzzle(ctxOverride = lastContext) {
    currentPuzzle = null;
    initializeRuntimeStates();
    syncSlice(ctxOverride);
  }

  function isWatchingActiveInteraction(interactableId) {
    if (!currentPuzzle || !interactableId) {
      return false;
    }
    for (let i = 0; i < currentPuzzle.objectives.length; i += 1) {
      const obj = currentPuzzle.objectives[i];
      const rt = runtimeById.get(obj.id);
      if (rt?.status !== OBJECTIVE_STATUS.ACTIVE) {
        continue;
      }
      if (
        obj.conditions.some(
          (c) => c.type === 'interactionTriggered' && c.interactableId === interactableId
        )
      ) {
        return true;
      }
    }
    return false;
  }

  function bindEventListeners(events) {
    if (unbindBusListeners) {
      unbindBusListeners();
      unbindBusListeners = null;
    }
    if (!events || typeof events.on !== 'function') {
      return;
    }

    const unsubs = REEVALUATION_EVENTS.map((eventName) =>
      events.on(eventName, () => {
        if (!currentPuzzle || !lastContext?.state?.isRunning?.()) {
          return;
        }
        evaluate(lastContext);
      })
    );

    unsubs.push(
      events.on('interaction:completed', (payload) => {
        const targetId = payload?.target?.id;
        if (!currentPuzzle || !lastContext?.state?.isRunning?.()) {
          return;
        }
        if (isWatchingActiveInteraction(targetId)) {
          triggeredInteractions.add(targetId);
          evaluate(lastContext);
        }
      })
    );

    unbindBusListeners = () => {
      for (let i = 0; i < unsubs.length; i += 1) {
        unsubs[i]();
      }
    };
  }

  if (puzzle !== null) {
    loadPuzzle(puzzle);
  }

  function init(ctx) {
    lastContext = ctx ?? null;
    bindEventListeners(resolveEvents(ctx));
    evaluate(ctx, { emitEvents: false });
  }

  function update(_dt, ctx) {
    lastContext = ctx ?? null;
    if (!ctx?.state?.isRunning?.()) {
      syncSlice(ctx);
      return;
    }
    evaluate(ctx);
  }

  function reset(ctxOverride = lastContext) {
    initializeRuntimeStates();
    if (currentPuzzle) {
      evaluate(ctxOverride, { emitEvents: false });
    } else {
      syncSlice(ctxOverride);
    }
    resolveEvents(ctxOverride)?.emit('puzzle:reset', {
      puzzleId: currentPuzzle?.id ?? null
    });
  }

  function destroy(ctxOverride = lastContext) {
    observers.clear();
    if (unbindBusListeners) {
      unbindBusListeners();
      unbindBusListeners = null;
    }
    syncSlice(ctxOverride);
  }

  return Object.freeze({
    name: 'puzzle',
    init,
    update,
    destroy,
    addObserver,
    loadPuzzle,
    clearPuzzle,
    evaluate,
    reset,
    getSnapshot,
    getObjective: (id) => getSnapshot().byId[id] ?? null,
    isCompleted: () => puzzleStatus === PUZZLE_STATUS.COMPLETED,
    isFailed: () => puzzleStatus === PUZZLE_STATUS.FAILED,
    isObjectiveCompleted: (id) =>
      runtimeById.get(id)?.status === OBJECTIVE_STATUS.COMPLETED
  });
}
