export const PASS_SPACE = Object.freeze({
  WORLD: 'world',
  SCREEN: 'screen'
});

export const RENDER_PASSES = Object.freeze([
  Object.freeze({ id: 'backdrop', space: PASS_SPACE.SCREEN }),
  Object.freeze({ id: 'environment', space: PASS_SPACE.WORLD }),
  Object.freeze({ id: 'water', space: PASS_SPACE.WORLD }),
  Object.freeze({ id: 'machinery', space: PASS_SPACE.WORLD }),
  Object.freeze({ id: 'entities', space: PASS_SPACE.WORLD }),
  Object.freeze({ id: 'fx', space: PASS_SPACE.WORLD }),
  Object.freeze({ id: 'lighting', space: PASS_SPACE.WORLD }),
  Object.freeze({ id: 'ui', space: PASS_SPACE.SCREEN })
]);

const PASS_BY_ID = new Map(RENDER_PASSES.map((pass) => [pass.id, pass]));

/**
 * Pure ordered render-pass registry separating world-space passes from
 * screen-space passes with deterministic z-ordering.
 */
export function createRenderPipeline() {
  let nextSequence = 0;

  /** @type {Map<string, { enabled: boolean, entries: Array<{ seq: number, order: number, id?: string, draw: Function }> }>} */
  const passBuckets = new Map(
    RENDER_PASSES.map((pass) => [pass.id, { enabled: true, entries: [] }])
  );

  function assertPassId(passId) {
    if (!PASS_BY_ID.has(passId)) {
      throw new Error(`Unknown render pass: "${passId}".`);
    }
  }

  function register(passId, draw, { id, order = 0 } = {}) {
    assertPassId(passId);
    if (typeof draw !== 'function') {
      throw new TypeError('Render layer callback must be a function.');
    }

    const bucket = passBuckets.get(passId);
    const entry = { seq: nextSequence++, order, id, draw };
    bucket.entries.push(entry);
    bucket.entries.sort((a, b) => a.order - b.order || a.seq - b.seq);

    return () => {
      const idx = bucket.entries.indexOf(entry);
      if (idx !== -1) {
        bucket.entries.splice(idx, 1);
      }
    };
  }

  function setPassEnabled(passId, enabled) {
    assertPassId(passId);
    passBuckets.get(passId).enabled = Boolean(enabled);
  }

  function isPassEnabled(passId) {
    assertPassId(passId);
    return passBuckets.get(passId).enabled;
  }

  function clearPass(passId) {
    assertPassId(passId);
    passBuckets.get(passId).entries.length = 0;
  }

  function getOrderedPasses() {
    return RENDER_PASSES.map((pass) => {
      const bucket = passBuckets.get(pass.id);
      return Object.freeze({
        id: pass.id,
        space: pass.space,
        enabled: bucket.enabled,
        callbacks: bucket.enabled ? bucket.entries.map((entry) => entry.draw) : []
      });
    });
  }

  return Object.freeze({
    register,
    setPassEnabled,
    isPassEnabled,
    clearPass,
    getOrderedPasses
  });
}
