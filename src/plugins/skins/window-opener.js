import { read } from '../../shared/safe-read.js';

// The vendor changes its short window method between client builds.
export function resolveWindowOpener(dispatcher) {
  if (typeof dispatcher?.ShowWindowAfterCloseOther === 'function') {
    return (name, ...args) => dispatcher.ShowWindowAfterCloseOther(name, null, ...args);
  }
  if (typeof dispatcher?.ShowWindow === 'function') {
    return (name, ...args) => dispatcher.ShowWindow(name, ...args);
  }
  if (typeof dispatcher?._ === 'function') {
    return (name, ...args) => dispatcher._(name, ...args);
  }
  if (typeof dispatcher?.event === 'function' && read(() => dispatcher._events.OPEN_WINDOW)) {
    return (name, ...args) => dispatcher.event('OPEN_WINDOW', { WindowName: name, Data: args });
  }
}
