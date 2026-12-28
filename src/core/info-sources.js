// Sources live and die with the plugin scope. The desk never retains a plugin
// controller (or an old account's results) across a package replacement.
export function createInfoSources() {
  const providers = new Map(), listeners = new Set();
  // Only the verdict leaves the desk. A plugin enabled or reloaded after
  // switching accounts must start hidden, even if it can replay the deal.
  let deckCurrent=true;
  const legacyViews=new Set();
  function broadcast(key, reason) {
    for (const fn of [...listeners]) {
      try { fn(key, reason); } catch (error) { console.warn('[工具箱信息窗]', error); }
    }
  }
  function register(id, source, scope, extra) {
    const key = extra != null ? (extra==='assets' && id==='ledger' ? 'assets' : '')
      : id === 'cards' ? 'deck' : id === 'ledger' ? 'ledger' : id === 'appearances' ? 'results' : '';
    if (!key || providers.has(key) || typeof source?.read !== 'function') throw Error('信息窗来源无效或重复');
    if (scope.closed) return;
    if (key==='deck'&&!deckCurrent) source.setDeckCurrent?.(false);
    providers.set(key, source);
    scope.add(() => {
      if (providers.get(key) !== source) return;
      providers.delete(key);
      broadcast(key, 'removed');
    });
    broadcast(key, 'registered');
    return reason => {
      if (!scope.closed && providers.get(key) === source) broadcast(key, reason === 'opened' ? 'opened' : 'changed');
    };
  }
  function query(fn) {
    try { return fn() ?? { status: 'unavailable' }; }
    catch { return { status: 'error' }; }
  }
  return {
    register,
    watchDeckCurrent(fn) {
      fn(deckCurrent);
      legacyViews.add(fn);
      return ()=>legacyViews.delete(fn);
    },
    setDeckCurrent(value) {
      if (deckCurrent===value) return;
      deckCurrent=value;
      try { providers.get('deck')?.setDeckCurrent?.(value); }
      catch (error) { console.warn('[工具箱牌局切换]',error); }
      for (const fn of [...legacyViews]) fn(value);
    },
    has: key => providers.has(key),
    read: (key, group) => query(() => providers.get(key)?.read(group)),
    details: (key, ...args) => providers.get(key)?.details?.(...args),
    inventorySize: () => query(() => providers.get('ledger')?.inventorySize?.()),
    archive: (key, owner) => providers.get(key)?.localArchive?.(owner),
    subscribe(fn) {
      listeners.add(fn);
      return () => listeners.delete(fn);
    }
  };
}
