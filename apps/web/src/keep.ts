/**
 * The new value, made with every piece of the old one that has not changed. The server sends the whole book each
 * time something in it moves, and whoever is drawing a character or a place must not start over for that.
 */
export function keep<T>(old: unknown, next: T): T {
  if (typeof old !== 'object' || typeof next !== 'object' || !old || !next || Array.isArray(old) !== Array.isArray(next)) return next;
  const before = old as Record<string, unknown>, now = next as Record<string, unknown>, keys = Object.keys(now);
  const made: Record<string, unknown> = Array.isArray(next) ? ([] as unknown as Record<string, unknown>) : {};
  let same = keys.length === Object.keys(before).length;
  for (const key of keys) {
    made[key] = keep(before[key], now[key]);
    same &&= key in before && Object.is(made[key], before[key]);
  }
  return (same ? old : made) as T;
}
