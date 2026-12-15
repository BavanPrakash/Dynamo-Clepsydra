/**
 * Creates a lightweight synchronous publish/subscribe event bus for decoupled
 * communication between core modules, systems, and UI layers.
 */
export function createEventBus() {
  /** @type {Map<string, Set<Function>>} */
  const listeners = new Map();

  function on(eventName, handler) {
    if (typeof eventName !== 'string' || eventName.length === 0) {
      throw new TypeError('Event name must be a non-empty string.');
    }
    if (typeof handler !== 'function') {
      throw new TypeError('Event handler must be a function.');
    }

    let set = listeners.get(eventName);
    if (!set) {
      set = new Set();
      listeners.set(eventName, set);
    }
    set.add(handler);

    return () => off(eventName, handler);
  }

  function once(eventName, handler) {
    if (typeof handler !== 'function') {
      throw new TypeError('Event handler must be a function.');
    }

    const wrapped = (payload) => {
      off(eventName, wrapped);
      handler(payload);
    };
    return on(eventName, wrapped);
  }

  function off(eventName, handler) {
    const set = listeners.get(eventName);
    if (!set) {
      return false;
    }

    const deleted = set.delete(handler);
    if (set.size === 0) {
      listeners.delete(eventName);
    }
    return deleted;
  }

  function emit(eventName, payload) {
    const set = listeners.get(eventName);
    if (!set || set.size === 0) {
      return 0;
    }

    // Iterate over a snapshot so handlers can unsubscribe during dispatch.
    const snapshot = [...set];
    for (const handler of snapshot) {
      handler(payload);
    }
    return snapshot.length;
  }

  function clear(eventName) {
    if (eventName === undefined) {
      listeners.clear();
      return;
    }
    listeners.delete(eventName);
  }

  function listenerCount(eventName) {
    return listeners.get(eventName)?.size ?? 0;
  }

  return Object.freeze({
    on,
    once,
    off,
    emit,
    clear,
    listenerCount
  });
}
