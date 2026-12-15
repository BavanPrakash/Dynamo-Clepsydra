export const PASS_SPACE = Object.freeze({
  WORLD: 'world',
  SCREEN: 'screen'
});

export const RENDER_PASSES = Object.freeze([
  Object.freeze({ id: 'backdrop', space: PASS_SPACE.SCREEN }),
  Object.freeze({ id: 'floor', space: PASS_SPACE.WORLD }),
  Object.freeze({ id: 'structures', space: PASS_SPACE.WORLD }),
  Object.freeze({ id: 'water', space: PASS_SPACE.WORLD }),
  Object.freeze({ id: 'machinery', space: PASS_SPACE.WORLD }),
  Object.freeze({ id: 'entities', space: PASS_SPACE.WORLD }),
  Object.freeze({ id: 'lighting', space: PASS_SPACE.WORLD }),
  Object.freeze({ id: 'atmosphere', space: PASS_SPACE.WORLD }),
  Object.freeze({ id: 'foreground', space: PASS_SPACE.WORLD }),
  Object.freeze({ id: 'ui', space: PASS_SPACE.SCREEN })
]);

const PASS_ALIASES = Object.freeze({
  environment: 'floor',
  fx: 'atmosphere'
});

const PASS_BY_ID = new Map(RENDER_PASSES.map((pass) => [pass.id, pass]));

function resolvePassId(passId) {
  const resolved = PASS_ALIASES[passId] ?? passId;
  if (!PASS_BY_ID.has(resolved)) {
    throw new Error(`Unknown render pass: "${passId}".`);
  }
  return resolved;
}

/**
 * Pure ordered render-pass and layer registry separating world-space passes from
 * screen-space passes with deterministic z-ordering and per-layer controls.
 */
export function createRenderPipeline() {
  let nextSequence = 0;

  /** @type {Map<string, { enabled: boolean, entries: Array<{ seq: number, order: number, id: string, passId: string, enabled: boolean, draw: Function }> }>} */
  const passBuckets = new Map(
    RENDER_PASSES.map((pass) => [pass.id, { enabled: true, entries: [] }])
  );

  /** @type {Map<string, { seq: number, order: number, id: string, passId: string, enabled: boolean, draw: Function }>} */
  const layersById = new Map();

  function register(passId, draw, { id, order = 0, enabled = true } = {}) {
    const resolvedPassId = resolvePassId(passId);
    if (typeof draw !== 'function') {
      throw new TypeError('Render layer callback must be a function.');
    }

    const seq = nextSequence++;
    const layerId = id ?? `layer-${seq}`;
    if (typeof layerId !== 'string' || layerId.length === 0) {
      throw new TypeError('Render layer id must be a non-empty string.');
    }
    if (layersById.has(layerId)) {
      throw new Error(`Duplicate render layer id: "${layerId}".`);
    }

    const bucket = passBuckets.get(resolvedPassId);
    const entry = {
      seq,
      order,
      id: layerId,
      passId: resolvedPassId,
      enabled: Boolean(enabled),
      draw
    };

    bucket.entries.push(entry);
    bucket.entries.sort((a, b) => a.order - b.order || a.seq - b.seq);
    layersById.set(layerId, entry);

    return () => removeLayer(layerId);
  }

  function removeLayer(layerId) {
    const entry = layersById.get(layerId);
    if (!entry) {
      return false;
    }

    const bucket = passBuckets.get(entry.passId);
    const idx = bucket.entries.indexOf(entry);
    if (idx !== -1) {
      bucket.entries.splice(idx, 1);
    }
    layersById.delete(layerId);
    return true;
  }

  function setLayerEnabled(layerId, enabled) {
    const entry = layersById.get(layerId);
    if (!entry) {
      throw new Error(`Unknown render layer: "${layerId}".`);
    }
    entry.enabled = Boolean(enabled);
  }

  function isLayerEnabled(layerId) {
    const entry = layersById.get(layerId);
    if (!entry) {
      throw new Error(`Unknown render layer: "${layerId}".`);
    }
    return entry.enabled;
  }

  function hasLayer(layerId) {
    return layersById.has(layerId);
  }

  function getLayers() {
    const list = [];
    for (const pass of RENDER_PASSES) {
      const bucket = passBuckets.get(pass.id);
      for (const entry of bucket.entries) {
        list.push(
          Object.freeze({
            id: entry.id,
            passId: entry.passId,
            space: pass.space,
            order: entry.order,
            enabled: entry.enabled
          })
        );
      }
    }
    return list;
  }

  function setPassEnabled(passId, enabled) {
    const resolvedPassId = resolvePassId(passId);
    passBuckets.get(resolvedPassId).enabled = Boolean(enabled);
  }

  function isPassEnabled(passId) {
    const resolvedPassId = resolvePassId(passId);
    return passBuckets.get(resolvedPassId).enabled;
  }

  function clearPass(passId) {
    const resolvedPassId = resolvePassId(passId);
    const bucket = passBuckets.get(resolvedPassId);
    for (const entry of bucket.entries) {
      layersById.delete(entry.id);
    }
    bucket.entries.length = 0;
  }

  function getOrderedPasses() {
    return RENDER_PASSES.map((pass) => {
      const bucket = passBuckets.get(pass.id);
      const callbacks = bucket.enabled
        ? bucket.entries.filter((entry) => entry.enabled).map((entry) => entry.draw)
        : [];
      return Object.freeze({
        id: pass.id,
        space: pass.space,
        enabled: bucket.enabled,
        callbacks
      });
    });
  }

  return Object.freeze({
    register,
    removeLayer,
    setLayerEnabled,
    isLayerEnabled,
    hasLayer,
    getLayers,
    setPassEnabled,
    isPassEnabled,
    clearPass,
    getOrderedPasses
  });
}
