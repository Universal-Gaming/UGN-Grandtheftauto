export function createEventBus(limit = 256) {
  const listeners = new Set();
  return {
    subscribe(listener) {
      if (typeof listener !== 'function' || listeners.size >= limit) throw new TypeError('Invalid or excessive event subscription.');
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    emit(event) { for (const listener of [...listeners]) listener(event); },
    clear() { listeners.clear(); },
    get size() { return listeners.size; }
  };
}
