'use strict';

function mountLocalSyncPanel(panel, request, trigger) {
  const style = document.createElement('style');
  style.textContent = `
    #sgs-microclient-sync { right:0; width:min(342px,calc(100vw - 18px)); max-height:calc(100vh - 104px);
      overflow:auto; overscroll-behavior:contain; scrollbar-color:#6b5333 transparent }
    #sgs-microclient-sync::-webkit-scrollbar { width:6px }
    #sgs-microclient-sync::-webkit-scrollbar-thumb { background:#6b5333; border-radius:6px }
    #sgs-microclient-sync h2 { margin:0; font-size:13px }
    #sgs-microclient-sync section { display:grid; gap:7px; padding:9px 4px; border-top:1px solid #483a28 }
    #sgs-microclient-sync .sgs-sync-heading { display:flex; justify-content:space-between; gap:8px; align-items:center; padding:0 4px 8px }
    #sgs-microclient-sync .sgs-sync-state { color:#dbc392; overflow-wrap:anywhere }
    #sgs-microclient-sync .sgs-sync-row { display:flex; align-items:center; gap:8px; justify-content:space-between; min-width:0 }
    #sgs-microclient-sync .sgs-sync-actions { display:flex; flex-wrap:wrap; gap:5px }
    #sgs-microclient-sync button { white-space:nowrap; flex:none }
    #sgs-microclient-sync button[data-main] { background:#4a3620; color:#ffe4a6; border-color:#8c6d39 }
    #sgs-microclient-sync button[data-danger] { color:#e4a79a }
    #sgs-microclient-sync [role=switch] { position:relative; padding:0; width:34px; height:19px; min-height:19px;
      border-radius:14px; background:#2d251b; border-color:#695235 }
    #sgs-microclient-sync [role=switch]::before { content:''; position:absolute; left:3px; width:11px; height:11px; border-radius:50%; background:#a6987e }
    #sgs-microclient-sync [role=switch][aria-checked=true] { background:#5c4525; border-color:#9e7b44 }
    #sgs-microclient-sync [role=switch][aria-checked=true]::before { left:18px; background:#f0ca7e }
    #sgs-microclient-sync input, #sgs-microclient-sync textarea, #sgs-microclient-sync select {
      width:100%; min-width:0; color:#f2e1bc; background:#19150f;
      border:1px solid #695235; border-radius:6px; padding:5px 7px; font:inherit; box-sizing:border-box }
    #sgs-microclient-sync input:focus-visible, #sgs-microclient-sync textarea:focus-visible,
    #sgs-microclient-sync select:focus-visible, #sgs-microclient-sync summary:focus-visible { outline:2px solid #e1bb6e; outline-offset:1px }
    #sgs-microclient-sync textarea { resize:vertical; overflow-wrap:anywhere }
    #sgs-microclient-sync form { display:grid; gap:6px; margin:0 }
    #sgs-microclient-sync form button { justify-self:start }
    #sgs-microclient-sync summary { color:#e8cea0; cursor:pointer }
    #sgs-microclient-sync details form { margin-top:8px }
    #sgs-microclient-sync p, #sgs-microclient-sync ul { position:static; margin:0; color:#cebc9e; overflow-wrap:anywhere }
    #sgs-microclient-sync [data-address-row] { flex-wrap:wrap; gap:2px 7px }
    #sgs-microclient-sync [data-address-value] { font-size:11px; color:#f0d39b }
    #sgs-microclient-sync p[data-network-warning] { color:#ead2a0; border-left:2px solid #9d7440; padding-left:7px; line-height:1.42 }
    #sgs-microclient-sync .sgs-sync-scan { display:grid; grid-template-columns:minmax(0,1fr); gap:7px }
    #sgs-microclient-sync [data-scan-hint] { word-break:keep-all }
    #sgs-microclient-sync [data-scan-code]:not([hidden]) {
      display:grid; grid-template-columns:minmax(0,1fr); justify-items:center; gap:8px; padding:10px 4px;
      border:1px solid #483a28; border-radius:8px; background:#19150f; text-align:center }
    #sgs-microclient-sync [data-scan-image]:not([hidden]) {
      position:static; display:block; width:232px; max-width:100%; height:auto; background:white }
    #sgs-microclient-sync ul { list-style:none; padding:0 }
    #sgs-microclient-sync [data-accounts] li { flex-wrap:wrap; gap:4px 6px }
    #sgs-microclient-sync [data-accounts] button { padding:0 4px }
    #sgs-microclient-sync .sgs-sync-account-actions { display:inline-flex; align-items:center; flex:none; gap:4px }
    #sgs-microclient-sync [data-row-action=open-view] { color:#edca8a }
    #sgs-microclient-sync [data-row-action=copy-view] { width:24px; min-width:24px; padding:0 }
    #sgs-microclient-sync [data-row-action=copy-view] svg { width:13px; height:13px }
    #sgs-microclient-sync li + li { margin-top:5px }
    #sgs-microclient-sync .sgs-sync-notice[data-error] { color:#f2ab9e }
    #sgs-microclient-sync .sgs-sync-transfer { display:grid; gap:4px; min-width:0; padding:3px 0 }
    #sgs-microclient-sync .sgs-sync-transfer progress { appearance:none; -webkit-appearance:none; display:block; width:100%; height:4px }
    #sgs-microclient-sync .sgs-sync-transfer progress::-webkit-progress-bar { background:#493c29; border-radius:4px }
    #sgs-microclient-sync .sgs-sync-transfer progress::-webkit-progress-value { background:#d3a85f; border-radius:4px }
    #sgs-microclient-sync .sgs-sync-transfer progress:indeterminate::-webkit-progress-bar {
      background:#493c29 linear-gradient(90deg,#493c29 0%,#bd985d 50%,#493c29 100%) center / 36% 100% no-repeat }
    #sgs-microclient-sync [data-transfer-size] { color:#cebc9e; font-size:11px; font-variant-numeric:tabular-nums }
  `;
  panel.append(style);
  const content = document.createElement('div');
  content.innerHTML = `
    <div class="sgs-sync-heading"><h2>私有同步服务器</h2><button type="button" data-close-sync aria-label="关闭私有同步面板">关闭</button></div>
    <section>
      <span class="sgs-sync-state" data-state role="status">正在读取…</span>
      <p data-intro>同步组件已内置，按需下载 Node.js。启动后，请在工具箱「云同步」认领主账号。</p>
      <div class="sgs-sync-actions"><button type="button" data-action="start" data-main>启用并启动</button>
      <button type="button" data-action="stop" hidden>停止</button><button type="button" data-action="update" hidden>更新服务组件</button></div>
      <div class="sgs-sync-transfer" data-transfer hidden>
        <div id="sgs-sync-transfer-label" data-transfer-label role="status"></div>
        <progress aria-labelledby="sgs-sync-transfer-label" aria-describedby="sgs-sync-transfer-size"></progress>
        <div id="sgs-sync-transfer-size" data-transfer-size hidden></div>
      </div>
      <div class="sgs-sync-row" data-installed hidden><span id="sgs-sync-startup">Windows 登录后自启</span>
      <button type="button" role="switch" aria-checked="false" aria-labelledby="sgs-sync-startup" data-action="startup"></button></div>
      <p data-firewall-warning data-network-warning role="status" hidden></p>
      <p class="sgs-sync-notice" data-defaults-warning data-error role="status" hidden></p>
      <p class="sgs-sync-notice" data-notice role="status" hidden></p>
    </section>
    <section data-binding-hint hidden>
      <h2 data-binding-heading></h2>
      <p data-claim-hint></p>
    </section>
    <section data-running data-phone hidden>
      <h2>连接手机</h2>
      <label for="sgs-sync-address">手机同步地址</label>
      <select id="sgs-sync-address" data-address></select>
      <p data-address-empty hidden></p>
      <div class="sgs-sync-row" data-address-row><code data-address-value></code>
      <button type="button" data-action="copy-address" aria-label="复制同步地址" title="复制同步地址">复制</button></div>
      <p data-address-origin role="status" hidden></p>
      <details data-custom-address><summary>自定义映射地址</summary>
        <form data-custom-form>
          <label>IPv4 或 IPv4:端口<input name="endpoint" type="text" placeholder="192.168.1.10:17439" maxlength="40" spellcheck="false" required></label>
          <button type="submit">使用此地址</button>
        </form>
      </details>
      <div class="sgs-sync-scan">
        <div class="sgs-sync-actions"><button type="button" data-action="scan" data-main>生成绑定二维码</button></div>
        <p data-scan-hint>重制版内「云同步 → 扫码绑定」</p>
        <div data-scan-code hidden>
          <img data-scan-image alt="重制版云同步绑定二维码" width="232" height="232">
          <p data-scan-time role="status"></p>
        </div>
      </div>
      <p data-pair-hint>四位码从工具箱的「云同步 → 私有服务器」生成。</p>
      <form data-pair><label>手机四位码<input name="pin" inputmode="numeric" maxlength="4" pattern="[0-9]{4}" autocomplete="off" required></label>
      <button type="submit">生成配对凭据</button></form>
      <button type="button" data-action="credential">生成主账号凭据</button>
      <div data-code hidden><textarea rows="3" aria-label="同步凭据" readonly></textarea>
      <button type="button" data-action="copy-code">复制凭据</button></div>
      <details data-https><summary>公网 HTTPS</summary>
      <p data-https-state></p>
      <p>公网 IPv4 或域名需有受手机信任的证书。电脑在路由器后时，需要将对应端口转发到本机。</p>
      <p data-public-ip hidden></p>
      <form data-https-form><label>域名或公网 IPv4<input name="domain" placeholder="sync.example.com" maxlength="253" required></label>
      <label>HTTPS 端口<input name="port" type="number" value="17440" min="1" max="65535" required></label>
      <label>证书链 PEM<textarea name="cert" rows="2" maxlength="65536" spellcheck="false"></textarea></label>
      <label>私钥 PEM<textarea name="key" rows="2" maxlength="16384" spellcheck="false" autocomplete="off"></textarea></label>
      <div class="sgs-sync-actions"><button type="submit">保存并启用 HTTPS</button>
      <button type="button" data-action="disable-https" hidden>关闭 HTTPS</button>
      <button type="button" data-action="wan" title="通过 ipify 查询当前公网出口">查询公网出口 IP</button></div></form></details>
    </section>
    <section data-running hidden>
      <h2 data-count>同步账号</h2>
      <p data-account-notice role="status" hidden></p>
      <ul data-accounts></ul>
    </section>
    <section data-running hidden>
      <div class="sgs-sync-row"><h2 id="sgs-sync-mirror">缓存核心和插件更新</h2>
      <button type="button" role="switch" aria-checked="false" aria-labelledby="sgs-sync-mirror" data-action="mirror"></button></div>
      <p data-cache></p><div class="sgs-sync-actions"><button type="button" data-action="refresh">刷新缓存</button></div>
    </section>`;
  panel.append(content);
  const find = selector => content.querySelector(selector);
  const action = name => find('[data-action="' + name + '"]');
  const address = find('[data-address]');
  const customForm = find('[data-custom-form]');
  const accounts = find('[data-accounts]');
  const accountNotice = find('[data-account-notice]');
  const code = find('[data-code] textarea');
  const scanCode = find('[data-scan-code]'), scanImage = find('[data-scan-image]'), scanTime = find('[data-scan-time]');
  const https = find('[data-https-form]');
  const transfer = find('[data-transfer]');
  const progressBar = transfer.querySelector('progress');
  const transferLabel = find('[data-transfer-label]');
  const transferSize = find('[data-transfer-size]');
  let state, pending, timer, transferTimer, transferPending, indicatorPending, refreshPending,
    fingerprint, detectedIp, selectedOrigin, lastCustom, scanTimer, operationGeneration = 0;

  function clearScan() {
    clearTimeout(scanTimer);
    scanImage.removeAttribute('src');
    scanCode.hidden = true;
  }
  const phases = {
    release: '正在读取 GitHub 发行信息…', component: '正在下载同步组件…', extract: '正在校验并解压同步组件…',
    'install-bundled': '正在准备内置同步组件…',
    node: '正在下载 Node.js 运行环境…', 'verify-node': '正在校验 Node.js 运行环境…', startup: '正在启动同步服务器…'
  };
  const labels = {
    private_request_expired: '四位码已失效，请在手机重新生成。', primary_required: '请先在微端登录主账号。',
    invalid_certificate: '证书或私钥无效，或证书与填写的域名、IP 不匹配。', invalid_port: '请输入有效端口。',
    invalid_embedded_https: '请选择独立端口，并填写可达的公网域名或 IPv4。',
    invalid_mapped_endpoint: '请输入有效的 IPv4 或 IPv4:端口。',
    invalid_endpoint: '所选同步地址当前不可用，请刷新后重新选择。',
    EADDRINUSE: '端口已被占用。', account_limit: '同步账号已达五个。', child_required: '当前账号状态已变化，请刷新。',
    primary_unclaimed: '请先在工具箱「云同步」认领主账号。',
    primary_disconnected: '请先在工具箱「云同步」重新绑定主账号。', not_found: '该账号暂时无法查看，请刷新账号列表。'
  };
  const isBound = ({ primaryReady, connectedCount }) => primaryReady && connectedCount !== 0;
  function renderIndicator({ running, primaryReady, version, connectedCount }) {
    const bound = isBound({ primaryReady, connectedCount });
    const icon = running ? (bound ? 'active' : 'unbound') : 'off';
    const label = running ? (bound ? '已启用' : primaryReady ? '待重新绑定主账号' : '未绑定主账号') : version ? '已停止' : '未启用';
    trigger.dataset.syncState = icon;
    trigger.title = '私有同步服务器 · ' + label;
    trigger.setAttribute('aria-label', '私有同步服务器，' + label);
  }
  async function refreshIndicator() {
    if (!panel.hidden || pending || indicatorPending) return;
    indicatorPending = true;
    try {
      const value = await request({ action: 'sync:summary' });
      if (value && panel.hidden && !pending) renderIndicator(value);
    } catch (_) { /* The panel shows connection errors when opened. */ }
    finally { indicatorPending = false; }
  }
  function notice(text, error = false) {
    const element = find('[data-notice]');
    element.textContent = text;
    element.hidden = !text;
    element.toggleAttribute('data-error', error);
  }
  function toggle(name, enabled) { action(name).setAttribute('aria-checked', String(Boolean(enabled))); }
  const downloading = name => name === 'start' || name === 'update';
  function formatSize(bytes) {
    if (bytes < 1024) return bytes + ' B';
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KiB';
    return (bytes / (1024 * 1024)).toFixed(1) + ' MiB';
  }
  function renderTransfer(progress) {
    transfer.hidden = !progress;
    if (!progress) return;
    const { phase, received, total } = progress;
    const label = phases[phase];
    if (transferLabel.textContent !== label) transferLabel.textContent = label;
    progressBar.hidden = received === undefined;
    if (total) {
      progressBar.max = total;
      progressBar.value = Math.min(received, total);
    } else {
      progressBar.removeAttribute('value');
    }
    transferSize.hidden = received === undefined;
    transferSize.textContent = total ? Math.floor(progressBar.value * 100 / total) + '% · ' + formatSize(received) + ' / ' +
      formatSize(total) : received > 0 ? '已下载 ' + formatSize(received) : '正在连接下载站点…';
  }
  async function refreshTransfer() {
    const operation = pending || state?.busy;
    if (panel.hidden || !downloading(operation) || transferPending) return;
    transferPending = true;
    try {
      const value = await request({ action: 'sync:transfer' });
      if (!panel.hidden && operation === (pending || state?.busy)) renderTransfer(value?.progress);
    } catch (_) {
      // The operation response carries the actionable error.
    } finally { transferPending = false; }
  }
  function render(value) {
    state = value;
    const { running, version, service, busy, startup, defaultsError } = state;
    const bound = Boolean(service && isBound(service));
    if (!bound) clearScan();
    renderIndicator({ running, primaryReady: service?.primaryReady, connectedCount: service?.connectedCount, version });
    const working = Boolean(pending || busy);
    const current = service?.version || version;
    find('[data-state]').textContent = working ? ({ start: '正在准备或启动同步服务器…', update: '正在检查并更新同步组件…',
      stop: '正在停止…' }[pending || busy] || '正在处理…') :
      running ? '运行中 · v' + current : version ? '已停止 · v' + version : '未启用';
    find('[data-intro]').hidden = Boolean(version);
    action('start').hidden = running;
    action('start').textContent = version ? '启动' : '启用并启动';
    action('stop').hidden = !running;
    action('update').hidden = !version;
    find('[data-installed]').hidden = !version;
    toggle('startup', startup);
    const defaultsWarning = find('[data-defaults-warning]');
    defaultsWarning.textContent = defaultsError || '';
    defaultsWarning.hidden = !defaultsError;
    const firewallWarning = find('[data-firewall-warning]');
    let firewallText = '';
    if (service && service.firewall !== 'disabled') {
      const http = service.endpoints[0]?.url;
      const httpPort = http ? new URL(http).port || '80' : '17439';
      const ports = 'TCP ' + httpPort + '（HTTP）' + (service.https ? ' 和 TCP ' + (new URL(service.https).port || '443') + '（HTTPS）' : '');
      firewallText = service.firewall === 'enabled'
        ? 'Windows 防火墙已开启。手机连不上时，请放通入站 ' + ports + '，或在受信网络临时关闭防火墙排查，排查后请重新开启。'
        : '无法读取 Windows 防火墙状态。手机连不上时，请检查是否已放通入站 ' + ports + '。';
    }
    if (firewallWarning.textContent !== firewallText) firewallWarning.textContent = firewallText;
    firewallWarning.hidden = !firewallText;
    for (const section of content.querySelectorAll('[data-running]')) section.hidden = !running;
    find('[data-phone]').hidden = !running || !bound;
    find('[data-binding-hint]').hidden = !running || bound;
    if (service) {
      if (!bound) {
        const verb = service.primaryReady ? '重新绑定' : '认领';
        find('[data-binding-heading]').textContent = verb + '主账号';
        find('[data-claim-hint]').textContent = service.primaryReady ? '所有账号均已断开。请用原主账号在「云同步」重新绑定。' :
          '请用主账号登录游戏，在工具箱的「云同步」认领。';
        code.value = '';
        find('[data-code]').hidden = true;
      }
      const endpoints = [...service.endpoints, ...(service.https ? [{ url: service.https, name: '公网 HTTPS',
        addressOrigin: service.httpsAddressOrigin }] : [])];
      const custom = service.customEndpoint && { url: service.customEndpoint, name: '自定义映射地址',
        addressOrigin: service.customAddressOrigin, custom: true };
      if (lastCustom !== service.customEndpoint) {
        lastCustom = service.customEndpoint;
        customForm.elements.endpoint.value = custom ? new URL(custom.url).host : '';
      }
      const preferredEndpoint = custom || state.preferredEndpoint;
      const sameAdapter = preferredEndpoint ? endpoints.filter(item => item.name === preferredEndpoint.name) : [];
      const preferred = custom || sameAdapter.find(item => item.url === preferredEndpoint?.url) ||
        (sameAdapter.length === 1 ? sameAdapter[0] : undefined);
      const choices = custom ? [...endpoints, custom] : endpoints;
      const optionsKey = JSON.stringify([choices, preferredEndpoint]);
      if (optionsKey !== fingerprint) {
        fingerprint = optionsKey;
        address.textContent = '';
        address.append(new Option('自动选择（仅一个可用地址时）', ''));
        for (const { name, url, custom } of choices) {
          const option = new Option(name + ' · ' + new URL(url).host.replace(/:17439$/, ''), url);
          option.dataset.name = name;
          if (custom) option.dataset.custom = '';
          address.append(option);
        }
        if (preferredEndpoint && !preferred) {
          const missing = new Option(preferredEndpoint.name + ' · 当前不可用', 'unavailable');
          missing.disabled = true;
          address.append(missing);
        }
      }
      address.selectedIndex = preferred ? choices.indexOf(preferred) + 1 : preferredEndpoint ? address.options.length - 1 : 0;
      const selected = preferredEndpoint ? preferred : endpoints.length === 1 ? endpoints[0] : undefined;
      if (selectedOrigin !== selected?.url) clearScan();
      selectedOrigin = selected?.url;
      find('[data-address-value]').textContent = selectedOrigin || '';
      find('[data-address-row]').hidden = !selectedOrigin;
      const origin = find('[data-address-origin]');
      origin.hidden = !selected || !selected.addressOrigin && !selected.custom;
      origin.toggleAttribute('data-network-warning', selected?.addressOrigin === 'dhcp');
      const originText = ({ dhcp: 'DHCP 动态地址。建议设置静态 IP，或在路由器上为此设备保留固定地址，避免地址变化后手机连不上。',
        manual: '手动配置的静态地址' }[selected?.addressOrigin] ||
        (selected?.custom ? 'DHCP 状态未知，请在映射设备上确认。' : 'DHCP 状态未知'));
      if (origin.textContent !== originText) origin.textContent = originText;
      const unavailable = find('[data-address-empty]');
      unavailable.hidden = Boolean(selectedOrigin);
      unavailable.textContent = preferredEndpoint ? '已选网卡地址当前不可用，可在上方重新选择。' :
        endpoints.length ? '请选择手机能访问的网卡，或填写映射地址。' : '当前没有可用的 IPv4 网卡地址。';
      find('[data-https-state]').textContent = service.httpsError ? 'HTTPS 启动失败 · ' + (labels[service.httpsError] || service.httpsError) :
        service.https || '';
      action('disable-https').hidden = !service.https && !service.httpsError;
      const publicIp = find('[data-public-ip]');
      const localIps = service.publicIps?.map(item => item.address).join('、');
      publicIp.textContent = detectedIp ? '公网出口 · ' + detectedIp : localIps ? '网卡公网 IPv4 · ' + localIps : '';
      publicIp.hidden = !publicIp.textContent;
      find('[data-count]').textContent = '同步账号 ' + service.count + ' / 5';
      const rows = JSON.stringify(service.accounts);
      if (accounts.dataset.fingerprint !== rows) {
        accounts.dataset.fingerprint = rows;
        accounts.textContent = '';
        accounts.append(...service.accounts.map(row => {
          const item = document.createElement('li');
          item.className = 'sgs-sync-row';
          const text = document.createElement('span');
          text.textContent = (row.userCode || '游戏账号') + (row.role === 'main' ? ' · 主账号' : '') +
            (row.recoverUntil ? ' · 已移除' : row.deviceCount === 0 ? ' · 已断开' : '');
          const controls = document.createElement('span');
          controls.className = 'sgs-sync-actions';
          const viewActions = document.createElement('span'), managementActions = document.createElement('span');
          viewActions.className = managementActions.className = 'sgs-sync-account-actions';
          const choices = row.recoverUntil ? [['restore', '恢复']] : [['open-view', '浏览器查看'], ['copy-view', '复制链接']];
          if (!row.recoverUntil && row.role === 'child') choices.push(['promote', '设为主账号'], ['remove', '移除']);
          for (const [name, label] of choices) {
            const button = document.createElement('button');
            button.type = 'button';
            button.textContent = label;
            button.dataset.rowAction = name;
            button.dataset.account = row.id;
            if (name === 'open-view') {
              button.title = '在默认浏览器查看此账号的账本与战绩';
              if (row.userCode) button.setAttribute('aria-label', '浏览器查看账号 ' + row.userCode + ' 的账本与战绩');
            }
            if (name === 'copy-view') {
              button.innerHTML = '<svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.3">' +
                '<rect x="6" y="5" width="7" height="8" rx="1.4"/><path d="M9.5 3.8V3a1 1 0 0 0-1-1H4a1 1 0 0 0-1 1v6.5a1 1 0 0 0 1 1h.8"/></svg>';
              button.title = '复制账本与战绩链接';
              button.setAttribute('aria-label', row.userCode ? '复制账号 ' + row.userCode + ' 的查看链接' : '复制查看链接');
            }
            if (name === 'remove') button.dataset.danger = '';
            const group = name === 'open-view' || name === 'copy-view' ? viewActions : managementActions;
            group.append(button);
          }
          if (viewActions.childElementCount) controls.append(viewActions);
          if (managementActions.childElementCount) controls.append(managementActions);
          item.append(text, controls);
          return item;
        }));
      }
      const { enabled, version: mirrored, checking, error } = service.updates;
      toggle('mirror', enabled);
      find('[data-cache]').textContent = !enabled ? '缓存关闭' : checking ? '正在检查 GitHub…' : error
        ? (mirrored ? '继续使用缓存 v' + mirrored + ' · ' : '') + error : mirrored ? '已缓存核心 v' + mirrored + ' 和插件' : '尚无可用缓存';
    }
    for (const button of content.querySelectorAll('button:not([data-close-sync])')) button.disabled = working;
    action('refresh').disabled = working || !service?.updates.enabled || service.updates.checking;
    address.disabled = working;
    action('copy-address').disabled = working || !bound || !selectedOrigin;
    action('credential').disabled = working || !bound || !selectedOrigin;
    const scanFull = service && service.count >= (service.limit || 5);
    action('scan').disabled = working || !bound || !selectedOrigin || !service?.scanPairing || scanFull;
    const scanHint = scanFull ? '同步账号名额已满。' : !service?.scanPairing ? '更新服务组件后可生成绑定二维码。'
      : '重制版内「云同步 → 扫码绑定」';
    if (find('[data-scan-hint]').textContent !== scanHint) find('[data-scan-hint]').textContent = scanHint;
  }
  async function run(name, body) {
    if (pending) return;
    pending = name;
    operationGeneration++;
    notice('');
    accountNotice.hidden = true;
    if (state) render(state);
    try {
      const response = request({ action: 'sync:' + name, ...body });
      if (downloading(name)) void refreshTransfer();
      const value = await response;
      if (name === 'pair' || name === 'credential') {
        if (panel.hidden) return;
        code.value = value.code;
        find('[data-code]').hidden = false;
        code.focus();
      } else if (name === 'scan') {
        if (panel.hidden) return;
        clearScan();
        scanImage.hidden = false;
        scanImage.src = value.image;
        scanTime.textContent = '5 分钟内有效，绑定成功后失效。';
        scanCode.hidden = false;
        const scanArea = scanCode.parentElement;
        (scanArea.offsetHeight <= panel.clientHeight ? scanArea : scanCode).scrollIntoView({ block: 'nearest' });
        scanTimer = setTimeout(() => {
          scanImage.removeAttribute('src');
          scanImage.hidden = true;
          scanTime.textContent = '二维码已过期，请重新生成。';
        }, value.remaining);
      } else if (name === 'copy') notice('已复制。');
      else if (name === 'open-view') notice('已在默认浏览器打开。');
      else if (name === 'copy-view') {
        accountNotice.textContent = '已复制查看链接。';
        accountNotice.hidden = false;
      }
      else if (name === 'wan') detectedIp = value.ip;
      else if (value) state = value;
    } catch (error) {
      const detail = String(error.message || error).replace(/^Error invoking remote method '[^']+': (?:Error: )?/, '');
      const timeout = downloading(name) && (/ETIMEDOUT|ESOCKETTIMEDOUT/.test(detail) || detail === '网络请求超时');
      notice(timeout ? '连接超时，请重试。' : labels[detail] || detail, true);
      find('[data-notice]').scrollIntoView({ block: 'nearest' });
    } finally {
      pending = null;
      if (state) render(state);
      if (downloading(name)) renderTransfer(null);
    }
  }
  async function refresh() {
    if (pending || panel.hidden || refreshPending) return;
    const generation = operationGeneration;
    refreshPending = true;
    try {
      const value = await request({ action: 'sync:status' });
      if (!pending && !panel.hidden && generation === operationGeneration && value) {
        render(value);
        renderTransfer(value.progress);
      }
    } catch (error) {
      if (!panel.hidden && generation === operationGeneration) notice(error.message || '无法读取同步服务器状态', true);
    } finally { refreshPending = false; }
  }
  content.addEventListener('click', event => {
    const button = event.target.closest('button');
    if (!button || button.disabled) return;
    const { action: name, rowAction, account } = button.dataset;
    if (rowAction) {
      if (rowAction === 'remove' && !window.confirm('移除此账号后，所有设备会停止同步该账号。30 天内可恢复。')) return;
      if (rowAction === 'promote' && !window.confirm('将此账号设为主账号？原主账号会保留为附属账号。')) return;
      void run(rowAction, { id: account });
    } else if (name === 'copy-address' || name === 'copy-code') void run('copy', { text: name === 'copy-address' ? selectedOrigin : code.value });
    else if (name === 'startup' || name === 'mirror') void run(name, { enabled: button.getAttribute('aria-checked') !== 'true' });
    else if (name === 'credential' || name === 'scan') void run(name, { origin: selectedOrigin });
    else if (name === 'disable-https') void run('https', { enabled: false });
    else if (name) void run(name);
  });
  find('[data-pair]').addEventListener('submit', event => {
    event.preventDefault();
    void run('pair', { pin: event.currentTarget.elements.pin.value });
  });
  address.addEventListener('change', () => {
    const { value, dataset } = address.selectedOptions[0];
    if (dataset.custom !== undefined) return;
    void run('endpoint', { url: value || null, name: dataset.name });
  });
  customForm.addEventListener('submit', event => {
    event.preventDefault();
    const { endpoint } = customForm.elements;
    void run('endpoint', { custom: endpoint.value.trim() });
  });
  https.addEventListener('submit', async event => {
    event.preventDefault();
    const { domain, port, cert, key } = https.elements;
    await run('https', { enabled: true, domain: domain.value, port: Number(port.value), cert: cert.value, key: key.value });
    key.value = '';
  });
  void refreshIndicator();
  window.addEventListener('focus', () => { void (panel.hidden ? refreshIndicator() : refresh()); });
  setInterval(refreshIndicator, 1500);
  return {
    open() {
      void refresh();
      void refreshTransfer();
      timer = setInterval(refresh, 1000);
      transferTimer = setInterval(refreshTransfer, 250);
    },
    close() {
      operationGeneration++;
      clearInterval(timer);
      clearInterval(transferTimer);
      notice('');
      accountNotice.hidden = true;
      code.value = '';
      find('[data-code]').hidden = true;
      clearScan();
      https.elements.key.value = '';
    }
  };
}

function mountGithubQuality(toolbar, request) {
  const style = document.createElement('style');
  style.textContent = `
    #sgs-microclient-github {
      flex:none; display:grid; grid-template-areas:"name routes check"; grid-template-columns:auto minmax(0,1fr) 24px;
      align-items:center; gap:6px; width:188px; height:36px; padding:0 3px 0 8px;
      border-left:1px solid #51422e; color:#d8c6a5; white-space:nowrap;
    }
    #sgs-microclient-github strong { grid-area:name; font-size:11px; font-weight:600; color:#efdaa9 }
    #sgs-microclient-github dl { grid-area:routes; display:grid; gap:2px; min-width:0; margin:0; font-size:11px; line-height:1.1 }
    #sgs-microclient-github dl > div { display:flex; justify-content:space-between; gap:4px }
    #sgs-microclient-github dd { margin:0; font-variant-numeric:tabular-nums }
    #sgs-microclient-github dd[data-status=reachable] { color:#b2d4b1 }
    #sgs-microclient-github dd[data-status=issue] { color:#f2ab9e }
    #sgs-microclient-github button { grid-area:check; width:24px; min-width:24px; height:24px; padding:0 }
    #sgs-microclient-github button[aria-disabled=true] { cursor:default; opacity:.55 }
    #sgs-microclient-github svg { width:13px; height:13px }
  `;
  document.head.append(style);
  const status = document.createElement('div');
  status.id = 'sgs-microclient-github';
  status.setAttribute('role', 'group');
  status.setAttribute('aria-label', 'GitHub 连接质量');
  status.innerHTML = `
    <strong title="GitHub 连接质量">GitHub</strong>
    <dl aria-live="polite" aria-atomic="true">
      <div><dt>发布接口</dt><dd data-github-api>检测中</dd></div>
      <div><dt>下载线路</dt><dd data-github-download>检测中</dd></div>
    </dl>
    <button type="button" data-action="github-check" title="重新检测 GitHub" aria-label="重新检测 GitHub 连接质量">
      <svg viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round">
        <path d="M13.8 6A6 6 0 1 0 14 9M14 2.6V6h-3.4"/>
      </svg>
    </button>
  `;
  toolbar.prepend(status);
  const routes = status.querySelector('dl');
  const button = status.querySelector('button');
  const shortIssues = { '域名解析失败': '解析失败', '未找到兼容组件': '组件不可用' };
  function render(result) {
    for (const name of ['api', 'download']) {
      const row = status.querySelector('[data-github-' + name + ']');
      const value = result?.[name];
      const reachable = Number.isFinite(value?.elapsed);
      row.dataset.status = value?.issue ? 'issue' : reachable ? 'reachable' : '';
      const text = value?.issue ? shortIssues[value.issue] || value.issue :
        value?.skipped ? '未检测' : reachable ? value.elapsed + ' ms' : '检测中';
      const detail = value?.issue || (reachable ? '可达 · ' + text : text);
      row.title = detail;
      if (row.textContent !== text) row.textContent = text;
    }
  }
  async function check(force = false) {
    if (button.hasAttribute('aria-disabled')) return;
    button.setAttribute('aria-disabled', 'true');
    routes.setAttribute('aria-busy', 'true');
    if (force) render();
    try { render(await request({ action: 'sync:github-check', force })); }
    catch (_) { render({ api: { issue: '检测失败' }, download: { skipped: true } }); }
    finally {
      button.removeAttribute('aria-disabled');
      routes.removeAttribute('aria-busy');
    }
  }
  button.addEventListener('click', () => { void check(true); });
  window.addEventListener('focus', () => { void check(); });
  void check();
}

module.exports = { mountLocalSyncPanel, mountGithubQuality };
