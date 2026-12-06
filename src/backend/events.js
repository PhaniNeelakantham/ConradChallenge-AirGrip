// Tiny event channel so the local stores can tell the sync engine about changes
// without importing it (that would be a circular import)
const handlers = new Map();

export function emit(name, payload) {
  handlers.get(name)?.forEach((fn) => fn(payload));
}

export function on(name, fn) {
  if (!handlers.has(name)) handlers.set(name, new Set());
  handlers.get(name).add(fn);
  return () => handlers.get(name).delete(fn);
}
