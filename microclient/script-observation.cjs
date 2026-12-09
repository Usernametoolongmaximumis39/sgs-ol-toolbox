'use strict';

const path = require('path');
const { fileURLToPath } = require('url');

function knownScriptHost(host) {
  return host === 'sanguosha.com' || host.endsWith('.sanguosha.com') ||
    host === 'sanguosha.cn' || host.endsWith('.sanguosha.cn');
}

function classifyScript(event, officialPreload) {
  const source = event.url;
  // The debugger reports page-supplied sourceURL labels too. Treat these as
  // unattributed instead of letting a label vouch for the code that chose it.
  if (event.hasSourceURL || !source || source.startsWith('blob:') || source.startsWith('data:')) return null;
  let url;
  try { url = new URL(source); } catch (_) { return null; }
  if (['http:', 'https:'].includes(url.protocol)) return knownScriptHost(url.hostname) ? 'known' : 'unknown';
  if (url.protocol === 'chrome-extension:') return 'unknown';
  if (url.protocol !== 'file:') return null;
  try {
    if (path.resolve(fileURLToPath(url)).toLowerCase() === officialPreload) return 'known';
    return 'unknown';
  } catch (_) { return null; }
}

function createScriptObservation(contents, { isGameURL, preloadFile }) {
  const debuggerPort = contents.debugger, preload = path.resolve(preloadFile).toLowerCase();
  let current, attached = false, enabling = null, listening = true;
  const contexts = new Map();

  function onDetach() {
    attached = false;
    enabling = null;
    if (current) current.complete = false;
  }

  function setFrame(document, frame) {
    if (current !== document || !isGameURL(frame?.url)) return;
    document.frame = frame.id;
    if (document.foreignFrames.has(frame.id)) document.unknown = true;
  }

  function onMessage(_, method, event) {
    const document = current;
    if (!document) return;
    if (method === 'Page.frameNavigated' && event.frame && !event.frame.parentId) {
      setFrame(document, event.frame);
    } else if (method === 'Runtime.executionContextsCleared') {
      contexts.clear();
      document.foreignFrames.clear();
    } else if (method === 'Runtime.executionContextCreated') {
      const { context } = event;
      if (context?.auxData?.frameId && contexts.size < 256) contexts.set(context.id, context.auxData.frameId);
    } else if (method === 'Runtime.executionContextDestroyed') {
      contexts.delete(event.executionContextId);
    } else if (method === 'Debugger.scriptParsed') {
      const frame = contexts.get(event.executionContextId) || event.executionContextAuxData?.frameId;
      if (!frame || classifyScript(event, preload) !== 'unknown') return;
      if (frame === document.frame) document.unknown = true;
      else if (!document.frame && document.foreignFrames.size < 64) document.foreignFrames.add(frame);
    }
  }

  debuggerPort?.on('detach', onDetach);
  debuggerPort?.on('message', onMessage);

  function start(url, early) {
    if (!listening || !debuggerPort || !isGameURL(url)) return;
    contexts.clear();
    const page = current = { url, early, complete: false, unknown: false, frame: null, foreignFrames: new Set() };
    if (!attached) {
      try {
        if (debuggerPort.isAttached()) return;
        debuggerPort.attach();
        attached = true;
        enabling = Promise.all(['Page.enable', 'Runtime.enable', 'Debugger.enable'].map(method => debuggerPort.sendCommand(method)));
      } catch (_) { return; }
    }
    enabling?.then(() => {
      if (attached && current === page) page.complete = page.early;
    }, () => { if (current === page) page.complete = false; });
  }

  function stop() {
    current = null;
    contexts.clear();
    if (attached) {
      try { debuggerPort.detach(); } catch (_) {}
      onDetach();
    }
  }

  return {
    navigate(url) {
      if (isGameURL(url)) start(url, true);
      else stop();
    },
    redirect(url) {
      if (isGameURL(url)) {
        if (!current) start(url, true);
        else current.url = url;
      } else stop();
    },
    commit(url) {
      if (!isGameURL(url)) { stop(); return; }
      if (current?.url !== url) start(url, false);
      const document = current;
      if (!document || document.frame || !enabling) return;
      // Chromium 85 may commit before Page.enable emits frameNavigated.
      enabling.then(() => {
        if (current !== document || !attached || document.frame) return;
        return debuggerPort.sendCommand('Page.getFrameTree').then(result => {
          setFrame(document, result.frameTree?.frame);
        });
      }).catch(() => {});
    },
    status() {
      return current?.unknown ? 'unknown' : current?.complete && current.frame && attached ? 'clear' : 'incomplete';
    },
    dispose() {
      stop();
      listening = false;
      debuggerPort?.removeListener('detach', onDetach);
      debuggerPort?.removeListener('message', onMessage);
    },
  };
}

module.exports = { createScriptObservation, classifyScript };
