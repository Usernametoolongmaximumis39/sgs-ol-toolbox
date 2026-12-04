import { read } from '../shared/safe-read.js';

const CLICK_GRACE_MS = 1000;

export function installMicroMvpSettlement(game, scope, sceneWatch, now = () => performance.now()) {
  const clicks = new WeakMap();
  const abandoned = new WeakSet();
  let active, prototype, release;

  function isObsolete(entry) {
    const scene = game.getScene();
    // The scene layer can temporarily be empty during a transition.
    return entry.scene?.destroyed === true ||
      Boolean(scene && (entry.scene ? entry.scene !== scene : !game.isInGame()));
  }

  function closeObsolete() {
    if (scope.closed || !active || active.opening) return;
    const { popup, result } = active;
    if (popup.destroyed || !popup.parent || popup.gameResult !== result) {
      active = undefined;
      return;
    }
    if (popup.isClosing || popup.closeing || popup.isShare || !isObsolete(active)) return;
    // The previous scene has removed its settlement listener. Native Close
    // releases the popup and modal without dispatching the old battle result.
    abandoned.add(popup);
    active = undefined;
    popup.Close();
  }

  function bind() {
    const next = game.getClass('GameMvpWindow')?.prototype;
    if (next === prototype) return;
    release?.();
    if (typeof next?.onModalClick !== 'function' || typeof next.laterClose !== 'function') {
      prototype = undefined;
      return;
    }
    const releases = [];
    if (typeof next.enterWindow === 'function' && typeof next.Close === 'function') {
      releases.push(scope.patch(next, 'enterWindow', original => function (result, ...args) {
        if (prototype !== next) return Reflect.apply(original, this, [result, ...args]);
        abandoned.delete(this);
        clicks.delete(this);
        const scene = game.getScene();
        const replay = game.isReplay(scene) || read(() => game.getClass('GameContext').IsViewerOrReplay()) === true;
        const entry = result?.MvpResult && !replay
          ? { popup: this, result, scene: scene && game.isInGame() ? scene : null, opening: true }
          : undefined;
        active = entry;
        try { return Reflect.apply(original, this, [result, ...args]); }
        finally {
          if (entry) {
            entry.opening = false;
            // Native registration continues after enterWindow returns.
            queueMicrotask(() => { if (active === entry) closeObsolete(); });
          }
        }
      }));
      releases.push(scope.patch(next, 'laterClose', original => function (...args) {
        if (prototype === next) {
          if (abandoned.has(this)) return;
          if (active?.popup === this && this.gameResult === active.result && !this.isShare && isObsolete(active)) {
            closeObsolete();
            return;
          }
        }
        return Reflect.apply(original, this, args);
      }));
    }
    releases.push(scope.patch(next, 'onModalClick', original => function (...args) {
      if (prototype !== next) return Reflect.apply(original, this, args);
      let click = clicks.get(this);
      // The same Laya click can reach both the MVP sprite and the popup.
      if (click?.dispatching) return;
      const result = this.gameResult;
      if (!result?.MvpResult || !this.parent || this.visible === false ||
          this.destroyed || this.isClosing || this.closeing || this.isShare) {
        return Reflect.apply(original, this, args);
      }
      if (click?.result !== result) {
        click = { result, dispatching: false, retryAt: undefined };
        clicks.set(this, click);
      }
      click.dispatching = true;
      queueMicrotask(() => { click.dispatching = false; });
      if (this.hasClickClose !== false) return Reflect.apply(original, this, args);

      // The first click asks the game to finish the skin animation immediately.
      // Give its shortened tween time to finish. Repeated clicks must not keep
      // restarting it, and a later click can advance if the callback was lost.
      const time = now();
      if (click.retryAt === undefined) {
        click.retryAt = time + CLICK_GRACE_MS;
        return Reflect.apply(original, this, args);
      }
      if (time >= click.retryAt) return this.laterClose();
    }));
    release = () => releases.reverse().forEach(dispose => dispose());
    prototype = next;
  }

  bind();
  scope.add(sceneWatch.watch(() => { bind(); closeObsolete(); }, 500, true));
}
