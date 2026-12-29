import {normalize,subject} from './search-index.js';

// These are navigation targets only. None of the buttons which download,
// install, check for updates or change a preference are destinations.
const page=(target,title,section)=>({kind:'desk',target,title,section});
const updates={
  plugins:page('market','插件更新','plugins'),
  core:page('market','核心更新','core'),
  auto:page('market','自动更新插件','auto')
};
export function updateMatches(q){
  if(!/更新|升级|新版|update|upgrade/.test(q))return [];
  if(/武将|官阶|等阶|皮肤|等级/.test(q)&&!/插件|核心|脚本|工具箱|素材|资源/.test(q))return [];
  if(/日志|记录|内容|说明|历史|改了什么/.test(q))return [page('changelog','更新日志')];
  if(/素材|资源|缓存/.test(q))return [page('settings','素材管理','素材检查')];
  if(/自动/.test(q)&&!/核心|脚本/.test(q))return [updates.auto];
  const core=/核心|脚本|工具箱|本体|微端/.test(q),plugins=/插件|套装/.test(q);
  if(core!==plugins)return [core?updates.core:updates.plugins];
  return [updates.plugins,updates.core,updates.auto];
}

const settings=[
  ['面板靠边','HUD 靠边行为',/靠边|贴边|侧栏|边缘收起/],
  ['收起栏不透明度','收起栏不透明度',/收起栏|悬浮条.*透明/],
  ['截图','截图',/截图|截屏|屏幕快照|游戏原貌|原版图|^快捷键$/],
  ['素材管理','素材检查',/素材|资源下载|资源包|^缓存$/],
  ['插件权限','插件权限',/插件权限|受信任插件|自动授权|常见权限|^权限$/],
  ['反馈','反馈',/反馈|提建议|问题提交|提交问题|报错|bug/],
  ['下载线路','GitHub 下载',/加速节点|下载线路|下载节点|公共节点|github下载/],
  ['市场来源','插件市场目录地址',/市场来源|市场地址|插件市场目录地址|市场源/],
  ['启动诊断','启动诊断',/启动诊断|诊断码|^诊断$/],
  ['记牌诊断','记牌诊断',/记牌诊断|导出记牌|^诊断$/]
];
export function managementMatches(q){
  const term=subject(q);
  const results=updateMatches(q);
  if(results.length)return results;
  if(/补齐|官方插件套装|^套装$/.test(q))return [page('market','补齐官方插件','pack')];
  if(/插件目录|导入插件|安装插件|插件安装|下载插件|插件下载|^导入$|^装插件$/.test(q))
    return [page('market','插件目录与导入','catalog')];
  if(/^(?:市场|插件|管理插件|插件管理|插件市场|已安装|已安装插件|卸载插件|停用插件|启用插件)$/.test(q)||/^(?:市场|插件|插件管理|插件市场|已安装)$/.test(term))
    return [page('market','插件市场')];
  if(/^(?:设置|管理|我的设置|工具箱设置|全局设置|系统设置|面板设置|偏好设置)$/.test(term))
    return [page('settings','工具箱设置')];
  if(/^(?:版本|版本号|核心|当前版本|核心版本|工具箱版本|脚本版本|检查版本|检测版本)$/.test(term))return [updates.core];
  if(/^(?:关于|关于工具箱|官网|主页|项目主页|工具箱来源)$/.test(term))return [page('origin','服务与说明')];
  if(/云同步|云端同步|云备份|备份|同步设置|同步配置|配置同步|^同步$/.test(term))
    return [page('sync','云同步与备份')];
  if(/卡背|卡面|卡牌外观|牌背|牌面样式/.test(term))return [page('appearance','卡牌外观','core-card-style-workshop')];
  if(/主题工坊|全部配色/.test(term))return [page('appearance','主题工坊','core-theme-workshop')];
  if(/字号|字体|字太小|字太大|文字大小|配色/.test(term))return [page('appearance','外观与字号','core-font-settings')];
  return settings.filter(([, ,pattern])=>pattern.test(term)).map(([name,id])=>page('settings',name,id));
}

export function marketSearchOptions(raw){
  const q=normalize(raw);
  return updateMatches(q).some(item=>item.target==='market')||/补齐|官方插件套装|^套装$/.test(q);
}
