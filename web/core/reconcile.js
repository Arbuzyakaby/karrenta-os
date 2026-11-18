// Compare the tab's last accepted view with its edits and the current saved revision.
const same = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
const records = value => Array.isArray(value) && value.every(item => typeof item?.id === 'string');

export function reconcile(base, local, remote, path = []) {
  if (same(base, local)) return remote;
  if (same(base, remote) || same(local, remote)) return local;
  // Window placement belongs to the last active tab.
  if (['windowLayout', 'windowInstances', 'openApps', 'notifications'].includes(path[0])) return local;
  if ([base ?? [], local, remote].every(records)) {
    const maps = [base || [], local, remote].map(list => new Map(list.map(item => [item.id, item])));
    const ids = new Set([...maps[2].keys(), ...maps[1].keys()]);
    return [...ids].map(id => reconcile(...maps.map(map => map.get(id)), [...path, id])).filter(Boolean);
  }
  if (object(local) && object(remote) && (object(base) || base === undefined) &&
      !(path.length === 2 && ['files','notes'].includes(path[0]))) {
    const out = Object.create(null);
    for (const key of new Set([...Object.keys(local), ...Object.keys(remote)])) {
      const value = reconcile(base?.[key], local[key], remote[key], [...path, key]);
      if (value !== undefined) out[key] = value;
    }
    return out;
  }
  throw new Error('Другая вкладка изменила данные (' + path.join('.') + ').');
}
