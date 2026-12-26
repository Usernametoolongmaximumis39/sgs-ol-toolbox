// This factory also runs inside QuickJS. Keep it self-contained: its inputs
// are the local catalog, declared keys, and two functions in the same realm.
export function createPermissionApi(names, catalog, status, ask) {
  const declared = Object.freeze([...names]);
  const describe = name => {
    if (typeof name !== 'string' || !Object.prototype.hasOwnProperty.call(catalog, name)) return null;
    const [label, description] = catalog[name];
    return Object.freeze({ name, label, description, declared: declared.includes(name), status: status(name) });
  };
  function request(name, reason = '') {
    if (!declared.includes(name)) return Promise.resolve(false);
    const state = status(name);
    if (state !== 'prompt') return Promise.resolve(state === 'granted');
    if (typeof reason !== 'string' || reason.length > 160 || /[\u0000-\u001f\u007f-\u009f\u2028-\u202e\u2066-\u2069]/.test(reason))
      return Promise.resolve(false);
    return ask(name, reason.trim());
  }
  async function requestAll(keys, reason = '') {
    if (!Array.isArray(keys) || keys.length > 32 ||
        [...keys].some(key => typeof key !== 'string' || !/^[a-z][a-z0-9.-]{0,63}$/.test(key))) {
      throw TypeError('权限列表须为最多 32 个权限名称。');
    }
    // Snapshot before the first prompt. Never use Promise.all to display a
    // stack of dialogs or let one refusal turn unrelated entries into grants.
    const results = [];
    for (const name of new Set(keys)) results.push([name, await request(name, reason)]);
    return Object.freeze(Object.fromEntries(results));
  }
  return Object.freeze({
    list: () => declared, describe, status,
    has: name => status(name) === 'granted',
    request, requestAll,
  });
}
