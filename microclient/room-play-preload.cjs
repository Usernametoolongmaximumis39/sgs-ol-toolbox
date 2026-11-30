'use strict';

const channels = require('./room-play-ipc.cjs');

function connect(win, { ipcRenderer, webFrame }) {
  if (!win.crypto?.getRandomValues || !win.addEventListener || !ipcRenderer.on) return;
  const origin = win.location.origin;
  const documentId = Array.from(win.crypto.getRandomValues(new Uint8Array(16)), byte => byte.toString(16).padStart(2, '0')).join('');
  const incoming = new Set([channels.state, channels.command, channels.result]);
  const send = (type, data) => win.postMessage({ type, data }, origin);
  win.addEventListener('message', event => {
    const message = event.data;
    if (event.source !== win || event.origin !== origin || !incoming.has(message?.type)) return;
    ipcRenderer.send(message.type, documentId, message.data);
  });
  for (const channel of [channels.view, channels.action]) {
    ipcRenderer.on(channel, (_, targetDocument, data) => {
      if (targetDocument === documentId) send(channel, data);
    });
  }
  webFrame.executeJavaScript(ROOM_PLAY_RENDERER_SOURCE).catch(() => {});
}

module.exports = { connect };
