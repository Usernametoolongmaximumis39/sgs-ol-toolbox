import { createAccessSession } from './local-access-session.js';

const PROTOCOL = 'sgs-info-v1';
const LOGIN_CHANGE = /^(?:ClientLoginRep|ClientLogoutRep|ClientKickoffNtf|ClientLogoutNtf)$/;

function readTicket(input) {
  if (typeof input !== 'string' || input.length > 150) return null;
  const parts = /^sgs1\.(\d{4,5})\.([a-f0-9]{32})\.([a-f0-9]{32})$/.exec(input.trim());
  if (!parts || +parts[1] < 1024 || +parts[1] > 65535) return null;
  return { port: +parts[1], server: parts[2], client: parts[3] };
}

function validLabel(value) {
  return typeof value === 'string' && /^[a-zA-Z0-9\u3400-\u9fff][a-zA-Z0-9 ._()\-\u3400-\u9fff]{0,29}$/.test(value);
}

// No port discovery, persistence or automatic reconnection. A pairing request
// is initiated only from the local access UI with a code provided by the user.
export function createLocalConnections({
  win, scope, info, journal, sceneWatch, notify, cli, now = Date.now, schedule = setTimeout, cancel = clearTimeout,
}) {
  const channels = new Map(), observers = new Set();
  let serial = 0;
  const changed = () => { if (!scope.closed) for (const fn of observers) fn(); };
  const rows = () => [...channels.values()].map(channel => ({
    id: channel.id, name: channel.name, port: channel.port,
    ready: !!channel.session, permissions: channel.session?.state(),
    ...(channel.dev && { modules: cli.modules }),
  }));

  function close(channel, message) {
    if (!channel || !channels.delete(channel.id)) return;
    channel.release?.();
    const { socket } = channel;
    socket.onmessage = socket.onerror = socket.onclose = null;
    channel.session?.disconnect();
    try { socket.close(); } catch { /* Closing is idempotent for this controller. */ }
    if (!scope.closed && message && channel.owner === info.owner()) notify(message);
    changed();
  }

  function endAll() {
    for (const channel of [...channels.values()]) close(channel);
  }

  function connect(input) {
    const account = info.owner();
    if (!account || scope.closed || info.layouts.sync()) throw Error('请登录并确认当前账号后再配对。');
    const dev = !!cli && typeof input === 'string' && input.trim().startsWith(cli.prefix);
    const ticket = readTicket(dev ? 'sgs1.' + input.trim().slice(cli.prefix.length) : input);
    if (!ticket) throw Error('配对码格式不正确。请复制程序本次显示的整行配对码。');
    if (channels.size >= 4) throw Error('最多同时连接四个程序，请先断开一个。');
    const { port } = ticket;
    if ([...channels.values()].some(channel => channel.port === port)) throw Error('该本机端口正在使用。');
    let socket;
    try { socket = new win.WebSocket('ws://127.0.0.1:' + port + '/sgs/v1', PROTOCOL); }
    catch { throw Error('此平台无法连接本机程序。请检查浏览器的本地网络权限。'); }
    const channel = { id: ++serial, owner: account, socket, port, dev, name: '等待本机程序' };
    channels.set(channel.id, channel);

    const live = () => !scope.closed && channels.get(channel.id) === channel &&
      channel.owner === info.owner() && socket.readyState === 1;
    const send = data => {
      if (!live() || socket.bufferedAmount > (dev ? 524288 : 32768)) return false;
      try { socket.send(JSON.stringify(data)); return true; }
      catch { return false; }
    };
    const reject = () => close(channel, '本机配对失败，请核对程序、配对码和浏览器的本地网络权限。');
    const timer = schedule(reject, 12000);
    channel.release = () => {
      cancel(timer);
      ticket.server = ticket.client = '';
    };
    let confirmed = false;
    socket.onmessage = event => {
      if (!live()) return close(channel);
      if (channel.session) return channel.session.receive(event.data);
      try {
        if (typeof event.data !== 'string' || event.data.length > 512 || socket.protocol !== PROTOCOL) return reject();
        const hello = JSON.parse(event.data);
        if (!confirmed) {
          if (hello?.type !== 'hello' || hello.proof !== ticket.server || !validLabel(hello.name)) return reject();
          channel.name = hello.name;
          confirmed = true;
          const accepted = send({ type: 'pair', proof: ticket.client });
          ticket.server = ticket.client = '';
          if (!accepted) reject();
          return;
        }
        if (hello?.type !== 'ready') return reject();
        channel.release();
        channel.release = null;
        const options = {
          info, owner: info.owner, live, send, close: () => close(channel), changed, now, schedule, cancel,
        };
        channel.session = dev ? cli.open(options, hello) : createAccessSession(options);
        changed();
      } catch { reject(); }
    };
    socket.onclose = socket.onerror = () => channel.session ? close(channel) : reject();
    changed();
    return channel.id;
  }

  scope.add(info.subscribe((key, reason) => {
    if (reason === 'account') return endAll();
    for (const channel of channels.values()) channel.session?.signal(key, reason);
  }));
  scope.add(journal.subscribe(({ type }) => { if (LOGIN_CHANGE.test(type)) endAll(); }));
  scope.add(sceneWatch.watch(() => {
    for (const channel of channels.values()) {
      if (channel.owner !== info.owner()) close(channel);
      else channel.session?.tick();
    }
  }, 500, true));
  scope.listen(win, 'pagehide', endAll);
  scope.add(() => { endAll(); observers.clear(); });
  return {
    connect, rows, endAll, close: id => close(channels.get(id)),
    grant(id, module, mode) { return channels.get(id)?.session?.grant(module, mode) || false; },
    subscribe(fn) { observers.add(fn); return () => observers.delete(fn); },
  };
}
