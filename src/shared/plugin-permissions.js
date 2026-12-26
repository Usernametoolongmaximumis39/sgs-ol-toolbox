export const isolatedCapabilities = Object.freeze({
  storage: ['本机设置', '读写此插件自己的本机设置。'],
  panel: ['独立面板', '在独立面板显示文字和按钮。'],
  events: ['牌局事件', '只接收新牌局事件名称和序号，不含牌面或账号。'],
  game: ['游戏场景', '只读当前场景和是否在对局中，不含牌面或玩家资料。'],
  account: ['公开资料', '只读当前登录玩家的公开 ID 和昵称。'],
  appearance: ['界面主题', '只读工具箱当前主题名称和明暗模式。'],
  notify: ['消息提示', '在工具箱内显示标有插件 ID 的纯文字提醒。'],
  files: ['导出文本', '仅在点击插件面板按钮后导出 .txt 文本文件，不能读取文件。'],
  clipboard: ['写入剪贴板', '仅在点击插件面板按钮后写入纯文字，不能读取剪贴板。'],
  actions: ['游戏操作', '点击后可请求刷新旧周卡和旧月卡状态。每次需再次确认，不返回原始游戏数据。'],
  spend: ['消费与道具', '只可申请打开旧周卡或旧月卡直购。每次核对账号、商品和报价，仍须在游戏中确认付款。'],
  network: ['联网查询', '点击后只可向工具箱反馈服务查询最新版本，不携带账号或登录信息。'],
  upload: ['发送插件反馈', '点击后可向工具箱反馈服务发送一条纯文字。每次会展示完整内容并要求确认。'],
  audio: ['播放提示音', '点击后播放一次短提示音，不能录音或播放外部音频。'],
  input: ['面板输入', '只识别本次面板按钮由指针还是键盘等方式激活，不读取键值或坐标。'],
  navigation: ['打开官网', '只可请求打开三国杀官方网站的新闻页，每次须确认。'],
});
for (const item of Object.values(isolatedCapabilities)) Object.freeze(item);

const original = new Set(['storage', 'panel', 'events']);
const previous = Object.freeze(Object.fromEntries(['storage', 'panel', 'events', 'game', 'account',
  'appearance', 'notify', 'files', 'clipboard'].map(name => [name, isolatedCapabilities[name]])));
const interactive = new Set(['clipboard', 'files', 'actions', 'spend', 'network', 'upload', 'audio', 'input', 'navigation']);
export const requiresPanelAction = name => interactive.has(name);
export function isolatedCatalog(version) {
  return atLeast(version, 83) ? isolatedCapabilities : previous;
}
export function operationPrerequisite(name) {
  return name === 'spend' ? 'actions' : name === 'upload' ? 'network' : null;
}

// Compare stable minimum core versions, never the installed core version.
function atLeast(version, patch) {
  if (typeof version !== 'string' || version.length > 48 ||
      !/^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)$/.test(version)) return false;
  const [major, minor, revision] = version.split('.').map(Number);
  return major > 0 || minor > 7 || (minor === 7 && revision >= patch);
}

export function validPluginPermissions(list, minCoreVersion) {
  if (!Array.isArray(list) || (minCoreVersion !== undefined && !atLeast(minCoreVersion, 77))) return false;
  const allowed = atLeast(minCoreVersion, 82) ? new Set(Object.keys(isolatedCatalog(minCoreVersion))) : original;
  if (list.length > allowed.size || new Set(list).size !== list.length || ![...list].every(key => allowed.has(key))) return false;
  return (list.includes('panel') || !list.some(requiresPanelAction)) &&
    list.every(name => !operationPrerequisite(name) || list.includes(operationPrerequisite(name)));
}

// An older core treats installation as a blanket grant. Only opt in when
// that core would reject the package before running any of its code.
export function usesRuntimePermissions(manifest) {
  return Array.isArray(manifest?.permissions) && atLeast(manifest.minCoreVersion, 78);
}
