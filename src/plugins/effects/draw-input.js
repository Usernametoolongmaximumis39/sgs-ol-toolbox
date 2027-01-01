// A draw button is an EO event dispatcher. Laya retains its original callback
// when the page opens, so changing the view method alone misses existing tabs.
export function withNativeListener(owner, event, view, method, replacement, run) {
  const registered = owner._events?.[event];
  const expected = typeof method === 'string' ? view[method] : method;
  const handler = (Array.isArray(registered) ? registered : [registered]).find(h =>
    h?.caller === view && !h.once && h.method === expected && typeof h.method === 'function');
  if (!handler) return run();
  const original = handler.method, id = handler._id;
  handler.method = replacement;
  try { return run(); }
  finally {
    if (handler._id === id && handler.method === replacement) handler.method = original;
  }
}

const cooldowns = [
  /this\.oneBtn\.on\(\s*Laya\.Event\.CLICK\s*,\s*this\s*,\s*this\.oneBtnClick\s*\)/,
  /this\.tenBtn\.on\(\s*Laya\.Event\.CLICK\s*,\s*this\s*,\s*this\.tenBtnClick\s*\)/,
];

export function finishChessCooldown(clock, button, index) {
  if (!button || button.destroyed || !Array.isArray(clock?._handlers) || !clock.runTimer) return;
  const timer = clock._handlers.find(h => h.caller === button && !h.repeat && typeof h.method === 'function'
    && cooldowns[index].test(Function.prototype.toString.call(h.method)));
  if (timer) clock.runTimer(button, timer.method);
}

// A flip consumes a particular unrevealed card. New duobao stores only ONE
// draw count and round for its response. Keep explicit clicks in order without
// overwriting those fields or resending any unconfirmed request.
function orderedClicks(ctx, page, patch, warn) {
  const { scope, name, view, buttons, active } = page;
  const flip = name === 'TreasureNewWindow';
  const waiting = [];
  let request, timeout, dispatching = false;
  const account = () => {
    const self = ctx.game.getSelf?.();
    return self?.ClientId ?? self?.clientId;
  };
  function paint() {
    if (page.pending === waiting.length) return;
    page.pending = waiting.length;
    page.paint();
  }
  page.cancelWaiting = () => {
    waiting.length = 0;
    paint();
  };
  function cancel() {
    clearTimeout(timeout);
    request = null;
    page.cancelWaiting();
  }
  scope.add(cancel);
  page.cancel = cancel;
  function sent(index) {
    const current = request = { index, account: account(), remaining: view.notOpenNum };
    clearTimeout(timeout);
    timeout = setTimeout(() => { if (request === current) cancel(); }, 5000);
  }
  function complete() {
    const done = request;
    if (!done || done.done) return;
    done.done = true;
    queueMicrotask(() => {
      if (request !== done) return;
      try {
        if (!active() || !done.account || done.account !== account() || !waiting.length) return cancel();
        const index = waiting.shift(), button = buttons[index];
        paint();
        if (!button || button.destroyed || button.visible === false || button.enabled === false ||
          view[page.spec.buttons[index]] !== button) return cancel();
        clearTimeout(timeout);
        request = null;
        const method = flip ? ['onClickOneBtn', 'onClickBigBtn'][index] : ['onOneClick', 'onTenClick'][index];
        click(index, () => view[method]());
      } catch (error) { cancel(); warn(error); }
    });
  }
  if (flip) {
    // armPriceHold is reached exactly when the native cost check succeeded,
    // immediately before SendOpenTreasureCard, never on a purchase prompt.
    patch(view, 'armPriceHold', original => function (...args) {
      const result = original.apply(this, args);
      if (dispatching) sent(dispatching.index);
      return result;
    });
    page.settled = reset => {
      if (!request) return;
      if (reset !== !!request.reset) return cancel();
      if (!reset && view.notOpenNum !== (request.index === 0 ? request.remaining - 1 : 0)) return cancel();
      if (!reset && view.notOpenNum === 0) { request.reset = true; return; }
      if (view.notOpenNum > 0 && !view._isRequesting) complete();
    };
    const proxy = ctx.game.getServerProxy?.();
    if (proxy?.on && proxy.off) {
      const failed = reply => {
        const protocol = reply?.Protocol;
        if (!request || protocol?.Result === 0) return;
        if (active() && protocol?.SeaonId === page.round && [1, 11, 12, 13].includes(protocol.OPType)) view._isRequesting = false;
        cancel();
      };
      proxy.on('ClientTreasureNTF', page, failed);
      scope.add(() => proxy.off('ClientTreasureNTF', page, failed));
    }
  } else {
    const manager = view.manager;
    patch(manager, 'applyDrawResult', original => function (reply, ...args) {
      const result = original.call(this, reply, ...args);
      if (request && reply?.round_id === page.round && !this.Drawing && !view.isPlaying) complete();
      else cancel();
      return result;
    });
    for (const key of ['onDrawError', 'onDrawUnconfirmed']) patch(manager, key, original => function (...args) {
      cancel();
      return original.apply(this, args);
    });
  }

  function click(index, run) {
    if (request && (request.account !== account() || (!flip && !view.manager.Drawing && !request.done))) cancel();
    if (request) {
      waiting.push(index);
      paint();
      return true;
    }
    if (flip && (view.notOpenNum === 0 || view._isRequesting)) {
      // A reset-only button must stay a reset. Never ask for card index -1.
      return index === 1 ? run() : false;
    }
    dispatching = { index };
    try {
      const before = !flip && view.manager.Drawing;
      const result = run();
      if (!flip && !before && view.manager.Drawing) sent(index);
      if (!request) cancel(); // No request, e.g. insufficient items or an expired activity.
      return result;
    } catch (error) { cancel(); throw error; }
    finally { dispatching = false; }
  }
  return click;
}

export function bindDrawInput(ctx, page, warn) {
  const { scope, name, view, buttons, active } = page;
  function patch(target, method, factory) {
    if (typeof target?.[method] === 'function') scope.patch(target, method, factory);
  }
  page.cancel = () => {};
  function onClicks(callback) {
    buttons.forEach((button, index) => patch(button, 'event', original => function (event, ...args) {
      const run = () => original.call(this, event, ...args);
      return event === 'click' && active() ? callback(index, run) : run();
    }));
  }
  switch (name) {
    case 'BlessNewWindowView':
      patch(view, 'checkDrawClickAllowed', original => function (...args) {
        return active() || original.apply(this, args);
      });
      break;
    case 'TianGongWindow':
    case 'XunBaoGeWindow': {
      const method = name === 'TianGongWindow' ? 'btnClick' : 'TroveBtnClilk';
      // The second native argument skips only the two-second click timer.
      // Time, stock, free draws and purchase confirmation still run.
      const saved = view[method];
      onClicks((index, run) => withNativeListener(buttons[index], 'click', view, saved,
        button => view[method](button, true), run));
      if (name === 'XunBaoGeWindow') {
        // autoOpenItem also calls TroveBtnClilk directly after a confirmed
        // purchase. Restore the flag set *after* EaseAnimationStart returns.
        patch(view, method, original => function (...args) {
          if (!active()) return original.apply(this, args);
          const playing = this.clickPlaying;
          try { return original.apply(this, args); }
          finally { this.clickPlaying = playing; }
        });
        patch(view, 'EaseAnimationStart', original => function (...args) {
          if (!active()) return original.apply(this, args);
        });
      }
      break;
    }
    case 'ChessWindow':
      onClicks((index, run) => {
        const result = run();
        finishChessCooldown(ctx.window.Laya.timer, buttons[index], index);
        return result;
      });
      break;
    case 'TreasureView':
      patch(view, 'runActionList', original => function (...args) {
        return active() ? this.onJumpClick() : original.apply(this, args);
      });
      break;
    case 'Treasure2026View':
      // Empty animation steps route through the native finishDraw path.
      patch(view, 'createActionList', original => function (...args) {
        return active() ? [] : original.apply(this, args);
      });
      onClicks(orderedClicks(ctx, page, patch, warn));
      break;
    case 'TreasureNewWindow':
      onClicks(orderedClicks(ctx, page, patch, warn));
      break;
  }
}
