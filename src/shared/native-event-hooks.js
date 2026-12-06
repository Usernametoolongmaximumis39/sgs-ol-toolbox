const eventHostKey = Symbol.for('sgs-toolbox.native-event-host');
const patchTargets = new WeakMap();
const emptyEvent = () => {};

function moveObserver(observer, host) {
  const previous = observer.host;
  if (previous === host) return;
  observer.host = host;
  if (host) host.observer = observer;
  if (previous?.observer === observer) {
    previous.observer = null;
    previous.release();
  }
}

export function getNativeEventHost(target, previous) {
  const original = target.event;
  if (typeof original !== 'function') throw new Error('事件入口不可用');
  const existing = original[eventHostKey];
  if (existing?.target === target && existing.wrapper === original) {
    if (!existing.observer && previous?.observer) moveObserver(previous.observer, existing);
    return existing;
  }

  const descriptor = Object.getOwnPropertyDescriptor(target, 'event');
  const host = { target, original, wrapper, bridge: null, observer: null, release };

  function wrapper(...args) {
    const observer = host.observer;
    const after = observer?.methods.event;
    const result = Reflect.apply(host.bridge ?? original, this, args);
    if (after && host.observer === observer && observer.methods.event === after) {
      Reflect.apply(after, this, args);
    }
    return result;
  }

  function release() {
    if (host.bridge || host.observer || target.event !== wrapper) return;
    if (descriptor) Object.defineProperty(target, 'event', descriptor);
    else delete target.event;
  }

  Object.defineProperty(wrapper, eventHostKey, { value: host });
  if (!descriptor || descriptor.configurable) {
    Object.defineProperty(target, 'event', {
      value: wrapper,
      writable: true,
      configurable: true,
      enumerable: descriptor?.enumerable ?? true,
    });
  } else if ('value' in descriptor && descriptor.writable) {
    target.event = wrapper;
  }
  if (target.event !== wrapper) throw new Error('事件入口不可写');
  if (previous?.observer) moveObserver(previous.observer, host);
  return host;
}

export function nativeEventPatchTarget(target) {
  const cached = patchTargets.get(target);
  if (cached) return cached;

  const observer = { methods: { event: emptyEvent }, host: null };
  // Let the existing patch lifecycle install and restore an ordinary data
  // property while keeping its observer separate from the native wrapper.
  const patchTarget = new Proxy(observer.methods, {
    defineProperty(methods, key, descriptor) {
      if (key !== 'event' || !('value' in descriptor)) {
        return Reflect.defineProperty(methods, key, descriptor);
      }
      const host = typeof descriptor.value === 'function' && descriptor.value !== emptyEvent
        ? getNativeEventHost(target) : null;
      if (!Reflect.defineProperty(methods, key, descriptor)) {
        host?.release();
        return false;
      }
      moveObserver(observer, host);
      return true;
    },
    deleteProperty(methods, key) {
      if (!Reflect.deleteProperty(methods, key)) return false;
      if (key === 'event') moveObserver(observer, null);
      return true;
    },
  });

  patchTargets.set(target, patchTarget);
  return patchTarget;
}
