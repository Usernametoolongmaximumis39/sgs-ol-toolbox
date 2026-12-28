import { available, LOCAL_MODULES } from './local-access-session.js';
import { pressed, text } from './controls.js';

export { createLocalConnections } from './local-access-connections.js';

const permissions = [['off', '关闭'], ['once', '一次'], ['read', '只读'], ['allow', '允许']];

const style = `
.qd-page .st-access p{line-height:1.55;text-wrap:pretty}
.qd-page .st-access .qd-line{padding:0;gap:6px}
.qd-page .st-access .qd-permission h4,.qd-page .st-access .qd-permission [role=status]{margin:0}
.qd-page .st-access .qd-permission h4{flex:none}
.qd-page .st-access .qd-permission [role=status]{font-variant-numeric:tabular-nums;text-align:right}
.qd-page .st-access [data-granted] [role=status]{color:var(--gold)}
.qd-page .st-access .qd-permission{border-color:var(--line);padding-top:10px;margin-top:11px}
.qd-page .st-access .qd-permission .qd-segments{margin:6px 0 0;padding:3px;border-radius:10px}
.qd-page .st-access .qd-permission .qd-segments button{line-height:1.45;border:0;border-radius:8px;font-size:var(--sm)}
.qd-page .st-access .qd-permission .qd-segments button[aria-pressed=false]{background:none;color:var(--low)}
.qd-page .st-access .qd-permission .qd-segments button[aria-pressed=true]{font-weight:600;background:var(--sheet)}
.qd-page .st-access .qd-small:empty{display:none}
@media(hover:hover){.qd-page .st-access .qd-permission .qd-segments button:hover:not(:disabled){background:var(--hint);color:var(--gold)}}
@media(pointer:coarse){.qd-page .st-access button{min-height:38px}.qd-page .st-access .qd-field{font-size:max(16px,var(--md))}}
`;

function permissionState(key, usable, grant) {
  if (!usable) return '请启用' + (key === 'deck' ? '卡牌' : key === 'history' ? '出框与胜率统计' : '账本') + '插件';
  if (grant.pending) return '排队中，可关闭撤销';
  if (grant.watching) return '正在监听变化';
  if (grant.mode === 'once') return '有效至 ' + new Date(grant.expires).toLocaleTimeString('zh-CN', { hour12: false });
  return grant.mode === 'off' ? '未授权' : '本次连接有效';
}

// WebKit can stop once the text caret is visible, leaving the bottom of
// the pairing field under the navigation bar. Wait for its native scroll,
// then correct only a clipped field or keyboard-focused permission button.
function trackAccessFocus(root, live) {
  const page = root.parentElement, win = root.ownerDocument.defaultView;
  let frame;
  function reveal() {
    frame = undefined;
    if (!live()) return;
    const target = root.getRootNode().activeElement;
    if (!root.contains(target) || !target.matches('input,button:focus-visible')) return;
    const area = page.getBoundingClientRect(), box = target.getBoundingClientRect();
    const viewport = win.visualViewport, offset = viewport?.offsetTop || 0;
    const top = Math.max(area.top, offset) + 5;
    const bottom = Math.min(area.bottom, offset + (viewport?.height || win.innerHeight)) - 5;
    if (!box.height || bottom - top < box.height) return;
    if (box.top < top) page.scrollTop += box.top - top;
    else if (box.bottom > bottom) page.scrollTop += box.bottom - bottom;
  }
  function schedule() {
    if (frame === undefined) frame = win.requestAnimationFrame(reveal);
  }
  root.addEventListener('focusin', schedule);
  win.addEventListener('resize', schedule);
  win.visualViewport?.addEventListener('resize', schedule);
  return () => {
    root.removeEventListener('focusin', schedule);
    win.removeEventListener('resize', schedule);
    win.visualViewport?.removeEventListener('resize', schedule);
    if (frame !== undefined) win.cancelAnimationFrame(frame);
  };
}

// Pairing creates an unprivileged connection. Only a deliberate choice on
// this page grants a permission, and no choice is persisted across sessions.
export function mountLocalAccess({ desk, api, info, shell, scope }) {
  const entry = desk.register('access', '授权', '本机程序授权', (root, ui) => {
    const { live, el, button, block, segments } = ui;
    const list = el('div'), status = el('p', 'qd-small'), tools = el('div', 'qd-row');
    const connect = block('添加本机程序'), input = el('input', 'qd-field');
    status.setAttribute('role', 'status');
    input.type = 'password';
    input.autocomplete = 'off';
    input.autocapitalize = 'none';
    input.placeholder = '粘贴本次配对码';
    input.setAttribute('aria-label', '本机配对码');
    input.maxLength = 150;
    input.spellcheck = false;

    const start = button('配对', () => {
      if (!live() || !ui.owner) return;
      const code = input.value;
      input.value = '';
      try { api.connect(code); text(status, ''); }
      catch (error) { text(status, error.message); }
    }, 'qd-primary');
    input.disabled = start.disabled = !ui.owner;
    const stop = button('全部断开', () => { if (live()) api.endAll(); });
    tools.append(start, stop);
    connect.append(el('p', '', ui.owner
      ? '在可信的本机程序中生成配对码。不要粘贴账号密码。'
      : '登录后才能为当前账号配对。'), input, tools, status);
    const note = el('p', 'qd-small', '配对后默认不授权。名称由程序自报，请先核对名称和端口。切号、离开页面或断开连接后，权限全部失效。');
    root.classList.add('st-access');
    root.append(el('style', '', style), note, list, connect);
    const stopFocus = trackAccessFocus(root, live);

    const nodes = new Map();
    function add(row) {
      const pane = block(), name = el('h4'), controls = el('div');
      pane.dataset.connection = row.id;
      const end = button('断开连接', () => { if (live()) api.close(row.id); });
      const port = el('span', 'qd-small'), line = el('div', 'qd-line');
      line.append(port, end);
      pane.append(name, line, controls);
      list.append(pane);
      const node = { pane, name, port, controls, modules: {} };
      nodes.set(row.id, node);
      return node;
    }

    function buildModules({ controls, modules }, row) {
      controls.append(el('p', 'qd-small', row.modules
        ? '开发命令行。只读可反复查询。一次权限限 60 秒，不能持续录制。操作前请先将当前局面设为只读。允许操作后程序能代你出牌。'
        : '只读可持续监听。允许还能展开或收边已固定的窗口。一次权限限 60 秒，不可监听。关闭会撤销排队中的操作和监听。'));
      for (const [key, module] of Object.entries(row.modules ?? LOCAL_MODULES)) {
        const section = el('div', 'qd-permission');
        section.dataset.accessModule = key;
        const choices = permissions.filter(([id]) => (id !== 'allow' || module.control) && !(row.modules && module.control && id === 'read'));
        const mode = segments(module.title + '权限', choices, 'off', value => {
          if (!live() || !ui.owner) return;
          const previous = api.rows().find(item => item.id === row.id)?.permissions?.[key];
          if (!previous || previous.mode === value) return;
          if (!api.grant(row.id, key, value)) shell.notify('当前无法授权，请检查账号、连接和插件状态。');
        });
        const state = el('p', 'qd-small');
        state.setAttribute('role', 'status');
        const once = row.modules ? (module.control ? '一次仅响应一个提示，用后失效。' : '一次仅限一次查询。')
          : module.control ? '一次仅可展开或收边，不能读取。' : '一次仅可读取概况，没有控制权。';
        for (const [index, option] of [...mode.children].entries()) {
          const value = choices[index][0];
          option.dataset.permission = value;
          if (value === 'once') {
            option.setAttribute('aria-label', '允许一次');
            option.setAttribute('aria-description', once);
          }
        }
        const heading = el('div', 'qd-line');
        heading.append(el('h4', '', module.title), state);
        section.append(heading, el('p', 'qd-small', module.read), el('p', 'qd-small', once), mode);
        modules[key] = { mode, state, section };
        controls.append(section);
      }
    }

    function render() {
      if (!live()) return;
      const rows = api.rows();
      stop.hidden = !rows.length;
      for (const [id, node] of nodes) {
        if (rows.some(row => row.id === id)) continue;
        node.pane.remove();
        nodes.delete(id);
      }
      for (const row of rows) {
        const node = nodes.get(row.id) || add(row);
        text(node.name, row.name);
        text(node.port, (row.ready ? '已连接' : '配对中') + ' · ' + row.port);
        if (!row.ready) continue;
        if (!node.controls.childElementCount) buildModules(node, row);
        for (const [key, control] of Object.entries(node.modules)) {
          const saved = row.permissions[key], usable = row.modules ? saved.usable : available(info, key);
          for (const button of control.mode.children) {
            button.disabled = (!usable || key === 'input' && row.permissions.view?.mode !== 'read') && button.dataset.permission !== 'off';
            pressed(button, saved.mode === button.dataset.permission);
          }
          control.section.toggleAttribute('data-granted', saved.mode !== 'off');
          text(control.state, permissionState(key, usable, saved));
        }
      }
    }

    render();
    const stopApi = api.subscribe(render);
    const stopInfo = info.subscribe((_, reason) => {
      if (reason === 'registered' || reason === 'removed') render();
    });
    return () => { input.value = ''; stopFocus(); stopApi(); stopInfo(); };
  });

  scope.add(api.subscribe(() => {
    const count = api.rows().filter(row => row.ready).length;
    entry.toggleAttribute('data-connected', count > 0);
    entry.setAttribute('aria-description', count ? '已连接 ' + count + ' 个本机程序' : '本机程序授权');
  }));
}
