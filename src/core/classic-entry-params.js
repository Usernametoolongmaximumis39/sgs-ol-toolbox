// Serialized into the default OL portal only. The native page owns login,
// eligibility checks, the one send() and the resulting navigation.
export function preferClassicClient(win, trace) {
  const installed = Symbol.for('sgs.ol.toolbox.classic-entry-params');
  const xhr = win.XMLHttpRequest?.prototype;
  if (win[installed] || typeof xhr?.open !== 'function') return;
  const endpoint = 'https://gssdk-api.sanguosha.com/login/oneSdkNotify/205/0/110001';
  const webEndpoint = 'https://gssdk-api.sanguosha.com/login/oneSdkNotify/205/0/210002';
  // Match only the contiguous public client options emitted by ol-client.
  // Keep everything else opaque. The web selector stringifies numeric options.
  const dedicated = '"channel_id":"110074","gameChannelId":"110074","appId":"205","channelId":"510005"';
  const classic = '"channel_id":"210000","loginFrom":"1","game_id":"1","gameChannelId":"210000","appId":"205","channelId":"510005","gameType":"1"';
  const original = xhr.open;
  const pending = new WeakMap();

  function open(method, url) {
    // Reopening the same XHR for a different resource cancels its old choice.
    pending.get(this)?.();
    const result = Reflect.apply(original, this, arguments);
    if (method !== 'POST' || url !== endpoint) return result;
    if (arguments.length > 3 || (arguments.length === 3 && arguments[2] !== true)
      || Object.prototype.hasOwnProperty.call(this, 'send') || Object.prototype.hasOwnProperty.call(this, 'setRequestHeader')
      || typeof this.setRequestHeader !== 'function' || !Object.isExtensible(this)) {
      trace?.(win, 'skipped');
      return result;
    }
    const send = this.send, setHeader = this.setRequestHeader;
    const request = this;
    let onlyJson;
    function header(name, value) {
      const result = Reflect.apply(setHeader, this, arguments);
      if (this === request) {
        onlyJson = onlyJson === undefined && typeof name === 'string'
          && name.toLowerCase() === 'content-type' && value === 'application/json';
      }
      return result;
    }
    function restore() {
      pending.delete(request);
      if (request.send === sendChoice) delete request.send;
      if (request.setRequestHeader === header) delete request.setRequestHeader;
    }
    function sendChoice(body) {
      if (this !== request || pending.get(request) !== restore) return Reflect.apply(send, this, arguments);
      const standard = onlyJson && request.setRequestHeader === header && request.send === sendChoice;
      restore();
      if (standard && typeof body === 'string' && body.startsWith('{') && body.endsWith('}')
        && body.indexOf('{', 1) === -1 && body.indexOf('}') === body.length - 1
        && body.includes(dedicated) && !/"(?:game_id|gameType|loginFrom|key_channel_id|keyChannelId|back_id|backId)"\s*:/.test(body)
        && body.match(/"(?:channel_id|gameChannelId|appId|channelId)"\s*:/g)?.length === 4) {
        // open() configures an *unsent* XHR. Re-select the official web
        // endpoint on this same object only after the choice is known.
        // Reopening clears headers, so require exactly the site's JSON header.
        original.call(this, 'POST', webEndpoint, true);
        setHeader.call(this, 'Content-Type', 'application/json');
        const result = send.call(this, body.replace(dedicated, classic));
        trace?.(win, 'webClassic');
        return result;
      }
      trace?.(win, 'skipped');
      return Reflect.apply(send, this, arguments);
    }
    try {
      request.setRequestHeader = header;
      request.send = sendChoice;
      pending.set(request, restore);
    } catch { restore(); trace?.(win, 'skipped'); }
    return result;
  }

  try {
    xhr.open = open;
    win[installed] = true;
    trace?.(win, 'ready');
    win.addEventListener('pagehide', event => {
      if (event.persisted) return;
      if (xhr.open === open) xhr.open = original;
      delete win[installed];
    });
  } catch { /* Navigation fallback remains active when patching is blocked. */ }
}
