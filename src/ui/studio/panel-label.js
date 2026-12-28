import {label} from './controls.js';

// Only shorten known, built-in names. Keep the full name for the tooltip,
// screen reader and panel heading, including after a third-party rename.
const captions=new Map([
  ['特效屏蔽','特效'],['皮肤管理','皮肤'],['好友与聊天','社交'],['自助观星','观星'],
  ['旧周月卡','周月卡'],['三国斗地主','斗地主'],['日常领奖','领奖'],['自动秒杀','秒杀'],
  ['盖主速刷','盖主'],['出牌辅助','出牌'],['资料与将池','将池'],['百胜战功','战功'],
  ['出框与胜率统计','胜率'],['自定义背景','背景'],['流彩主题包','流彩'],['山河图挂机','挂机'],
  ['牌局战纪','战纪'],['沙盘速算','速算'],['焦点雷达','雷达'],['赛事解说台','解说'],
  ['界面字号','字号'],['主题工坊','主题']
]);
export function panelLabel(ui,button,name,shape){
  label(button,name);
  button.classList.add('st-panel-label');
  button.replaceChildren(shape?.nodeType?shape.cloneNode(true):ui.glyph(shape||'package'),
    ui.el('span','',captions.get(name)||name));
  return button;
}
