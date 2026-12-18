// Mod ids for my own mods, Conflict Begone names for everything else
const KEY = 'cx-stack';

function read(): Set<string> {
  try {
    return new Set(JSON.parse(localStorage.getItem(KEY) ?? '[]'));
  } catch {
    return new Set();
  }
}

export const stack = read();

export function saveStack(keys: Iterable<string> = stack) {
  const next = new Set(keys);
  stack.clear();
  for (const k of next) stack.add(k);
  try { localStorage.setItem(KEY, JSON.stringify([...stack])); } catch {}
  dispatchEvent(new Event('cx-stack'));
}

export function toggle(key: string) {
  if (!stack.delete(key)) stack.add(key);
  saveStack();
}
