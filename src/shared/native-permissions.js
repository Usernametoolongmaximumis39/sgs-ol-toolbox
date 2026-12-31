// A disclosure of what maintained page scripts use. These names do not
// grant native privileges. Only a verified package can take the page path.
export const nativeCapabilities = Object.freeze({
  page: ['页面脚本', '与游戏在同一页面运行，可直接访问页面和游戏对象，不受隔离沙箱限制。'],
  panel: ['插件界面', '在工具箱或游戏内显示面板、浮层和操作按钮。'],
  storage: ['本机存储', '在本机读写设置、记录或缓存，刷新后仍可保留。'],
  events: ['对局消息', '读取游戏消息和历史记录，可能包含玩家与牌局详情。'],
  account: ['账号资料', '读取账号标识、个人资料、战绩或道具信息。'],
  game: ['游戏状态', '读取当前场景、牌桌、角色和游戏原生对象。'],
  actions: ['游戏操作', '调用游戏操作或发送请求，可能自动执行。'],
  spend: ['消费与道具', '可能购买商品或消耗货币、道具、次数或额度。'],
  network: ['联网访问', '连接游戏服务或外部服务，查询资料或下载资源。'],
  upload: ['数据上传', '向服务端发送数据，用于上报、同步或在线处理。'],
  files: ['导入导出', '读取你选择的文件，或把内容保存为文件。'],
  clipboard: ['剪贴板', '读取或写入剪贴板，可能涉及其他应用复制的内容。'],
  audio: ['声音播放', '播放、替换或控制游戏音效、语音和音乐。'],
  notify: ['消息提示', '在游戏或工具箱内显示通知和提醒。'],
  appearance: ['外观调整', '更改主题、卡面、背景或游戏原生界面的显示。'],
  input: ['按键与指针', '响应快捷键、鼠标或触摸操作，可能改变原有交互。'],
  navigation: ['打开页面', '打开网页或跳转到其他页面。'],
});
for (const item of Object.values(nativeCapabilities)) Object.freeze(item);

// Keep a stable union per ID for supported historical revisions. Do not
// derive access from a manifest, market entry or imported plugin module.
const profiles = {
  social: 'panel storage events account game actions network upload files audio notify appearance input',
  'player-info': 'panel storage events account game actions network upload notify appearance input',
  'card-styles-extra': 'network appearance',
  backgrounds: 'panel storage account game network files notify appearance input',
  'audio-schemes': 'network audio',
  shanhetu: 'panel storage events account game actions spend network clipboard notify appearance input navigation',
  cards: 'panel storage events account game actions network notify appearance input',
  'play-assist': 'panel storage events game actions network notify appearance input',
  'daily-rewards': 'panel storage events account game actions spend network upload clipboard appearance input',
  taoyuan: 'panel account game actions network clipboard navigation',
  seckill: 'panel storage events account game actions spend network notify',
  gaizhu: 'panel storage events account game actions spend network clipboard input',
  effects: 'panel storage events game audio appearance',
  skins: 'panel storage events account game actions network files audio notify appearance input',
  'poker-lobby': 'panel storage events account game actions spend network upload files clipboard audio notify appearance input',
  'themes-flow': 'panel storage events game notify appearance',
  stargazing: 'panel storage account game network notify navigation',
  baisheng: 'panel storage events account game actions network files',
  appearances: 'panel storage events account game actions network upload files notify input navigation',
  ledger: 'panel storage events account game network upload files notify appearance input',
  recharge: 'panel storage events account game actions spend network notify',
  'battle-chronicle': 'panel events game files clipboard notify',
  'match-study': 'panel storage events account game network upload notify input',
  'skill-sandbox': 'panel events game input',
  'focus-cockpit': 'panel storage events game audio notify',
  'caster-overlay': 'panel storage events game files clipboard notify',
  studio: 'panel storage events account game network upload clipboard notify appearance input navigation',
  'shanhe-run': 'panel events account game actions spend network files input',
};
const pageOnly = Object.freeze(['page']);
const byId = new Map(Object.entries(profiles).map(([id, names]) =>
  [id, Object.freeze([...new Set(['page', ...names.split(' ')])])]));

export function nativePermissionsFor(id) {
  return byId.get(id) ?? pageOnly;
}

const mediatedNotifications = new Set(['match-study', 'backgrounds', 'cards', 'play-assist', 'seckill', 'skins', 'themes-flow',
  'stargazing', 'appearances', 'ledger', 'recharge', 'battle-chronicle', 'caster-overlay']);

// These features are reachable only through the corresponding registered
// panel. A direct game observer or a background timer cannot use this shortcut.
const panelOperations = new Map([
  ['recharge', ['spend']], ['baisheng', ['files']],
  ['battle-chronicle', ['files', 'clipboard']], ['caster-overlay', ['files', 'clipboard']],
  ['gaizhu', ['clipboard']],
]);

// Only these audited revisions check the capability at the feature entry. Keep the
// panel gate for earlier packages, including rollback copies.
const userActions = new Map([
  // 0.1.0 has no capture button. Its rollback must not request capture access on startup.
  ['taoyuan@0.1.0', ['account', 'game', 'actions', 'network', 'clipboard', 'navigation']],
  ['taoyuan@0.1.1', ['account', 'game', 'actions', 'network', 'clipboard', 'navigation']],
  ['taoyuan@0.1.2', ['account', 'game', 'actions', 'network', 'clipboard', 'navigation']],
  ['taoyuan@0.1.3', ['account', 'game', 'actions', 'network', 'clipboard', 'navigation']],
  ['taoyuan@0.1.5', ['account', 'game', 'actions', 'network', 'clipboard', 'navigation']],
  ['taoyuan@0.1.6', ['account', 'game', 'actions', 'network', 'clipboard', 'navigation']],
  ['taoyuan@0.1.7', ['account', 'game', 'actions', 'network', 'clipboard', 'navigation']],
  ['taoyuan@0.1.4', ['account', 'game', 'actions', 'network', 'clipboard', 'navigation']],
  ['social@0.1.49', ['files']],
  ['social@0.1.50', ['files']],
  ['social@0.1.51', ['files']],
  ['player-info@0.4.67', ['upload']],
  ['player-info@0.4.68', ['upload']],
  ['player-info@0.4.69', ['upload']],
  ['player-info@0.4.70', ['upload']],
  ['backgrounds@0.2.32', ['files']],
  ['backgrounds@0.2.33', ['files']],
  ['backgrounds@0.2.34', ['files']],
  ['shanhetu@0.2.91', ['spend', 'clipboard', 'navigation']],
  ['shanhetu@0.2.92', ['spend', 'clipboard', 'navigation']],
  ['shanhetu@0.2.93', ['spend', 'clipboard', 'navigation']],
  ['shanhetu@0.2.94', ['spend', 'clipboard', 'navigation']],
  ['shanhetu@0.2.95', ['spend', 'clipboard', 'navigation']],
  ['daily-rewards@0.7.67', ['spend', 'upload', 'clipboard']],
  ['daily-rewards@0.7.68', ['spend', 'upload', 'clipboard']],
  ['daily-rewards@0.7.69', ['spend', 'upload', 'clipboard']],
  ['daily-rewards@0.7.70', ['spend', 'upload', 'clipboard']],
  ['daily-rewards@0.7.71', ['spend', 'upload', 'clipboard']],
  ['daily-rewards@0.7.72', ['spend', 'upload', 'clipboard']],
  ['daily-rewards@0.7.73', ['spend', 'upload', 'clipboard']],
  ['seckill@0.1.13', ['spend']],
  ['skins@0.4.167', ['files']],
  ['skins@0.4.168', ['files']],
  ['skins@0.4.169', ['files']],
  ['skins@0.4.170', ['files']],
  ['skins@0.4.171', ['files']],
  ['skins@0.4.172', ['files']],
  ['skins@0.4.173', ['files']],
  ['skins@0.4.174', ['files']],
  ['poker-lobby@0.3.121', ['upload', 'files', 'clipboard']],
  ['poker-lobby@0.3.122', ['upload', 'files', 'clipboard']],
  ['poker-lobby@0.3.123', ['upload', 'files', 'clipboard']],
  ['poker-lobby@0.3.124', ['upload', 'files', 'clipboard']],
  ['poker-lobby@0.3.125', ['upload', 'files', 'clipboard']],
  ['poker-lobby@0.3.126', ['upload', 'files', 'clipboard']],
  ['poker-lobby@0.3.127', ['upload', 'files', 'clipboard']],
  ['poker-lobby@0.3.128', ['upload', 'files', 'clipboard']],
  ['poker-lobby@0.3.129', ['upload', 'files', 'clipboard']],
  ['poker-lobby@0.3.130', ['upload', 'files', 'clipboard']],
  ['poker-lobby@0.3.131', ['upload', 'files', 'clipboard']],
  ['stargazing@0.3.3', ['navigation']],
  ['stargazing@0.3.2', ['navigation']],
  ['appearances@0.4.67', ['files', 'navigation']],
  ['appearances@0.4.68', ['files', 'navigation']],
  ['appearances@0.4.69', ['files', 'navigation']],
  ['appearances@0.4.70', ['files', 'navigation']],
  ['ledger@0.3.47', ['files']],
  ['ledger@0.3.48', ['files']],
  ['ledger@0.3.49', ['files']],
  ['ledger@0.3.50', ['files']],
  ['ledger@0.3.51', ['files']],
  ['recharge@0.1.19', ['spend']],
  ['recharge@0.1.20', ['spend']],
  ['baisheng@0.1.15', ['files']],
  ['baisheng@0.1.16', ['files']],
  ['gaizhu@0.2.22', ['clipboard']],
  ['gaizhu@0.2.23', ['spend', 'clipboard']],
  ['gaizhu@0.2.24', ['spend', 'clipboard']],
]);

// Use the same decision for startup, the settings detail and documentation.
// Never derive timing from a plugin-supplied field.
export function nativeTiming(id, version, name) {
  if (name === 'notify' && id === 'social' && ['0.1.49', '0.1.50', '0.1.51'].includes(version)) return 'notify';
  if (name === 'notify' && mediatedNotifications.has(id)) {
    // Old ledger alerts and contribution invitations rendered their own UI.
    if ((id === 'ledger' && !['0.3.47', '0.3.48', '0.3.49', '0.3.50', '0.3.51'].includes(version)) ||
        (id === 'appearances' && !['0.4.67', '0.4.68', '0.4.69', '0.4.70'].includes(version))) return 'startup';
    return 'notify';
  }
  if (userActions.get(id + '@' + version)?.includes(name)) return 'action';
  if (panelOperations.get(id)?.includes(name)) return 'panel';
  return 'startup';
}
