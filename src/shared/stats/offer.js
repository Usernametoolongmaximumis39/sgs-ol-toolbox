import { origin } from './store.js';
import { isShanheBattle } from '../shanhe-scenes.js';

const styles = `
:host{all:initial;color-scheme:dark}
dialog{position:fixed;inset:0;width:458px;max-width:calc(100vw - 24px);max-height:calc(100vh - 24px);box-sizing:border-box;
padding:0;margin:auto;overflow:auto;overscroll-behavior:contain;background:#201e19;color:#e7e1d4;border:1px solid #776343;border-radius:14px;
font:14px/1.6 "Microsoft YaHei",system-ui,sans-serif;text-align:left;box-shadow:0 16px 64px #0008;z-index:2147483647}
dialog::backdrop{background:rgba(8,10,14,.68)}
dialog[open]{display:flex;flex-direction:column}article{padding:20px 22px 0;overflow:auto;min-height:0;overscroll-behavior:contain;scrollbar-width:thin;scrollbar-color:#756346 transparent}
header{color:#e7c077;font-size:13px;display:flex;align-items:center;gap:9px}
header:before{content:"";width:8px;height:8px;border:1px solid #efc273;box-shadow:inset 0 0 0 2px #201e19;background:#efc273;transform:rotate(45deg)}
h2{font-size:21px;margin:7px 0 6px;line-height:1.4;font-weight:600;color:#fff7e6;outline:none}
p{margin:6px 0}
section{margin:13px 0;padding:9px 12px;border-radius:8px;background:#2d2921}
section p{display:flex;gap:12px;margin:5px 0;font-size:13px}
strong{color:#efce8f;min-width:6em;font-weight:500}
details,aside{font-size:13px;color:#c8c1b2}
summary{cursor:pointer;color:#edc77e;padding:6px 0}
footer{flex-shrink:0;display:grid;grid-template-columns:1fr 1fr;gap:8px;background:#201e19;padding:12px 22px 20px}
button{cursor:pointer;flex:1;min-height:42px;font:inherit;color:#f7f1e4;background:#343027;border:1px solid #746954;border-radius:7px;padding:7px 3px}
button:last-child{grid-column:1/-1;color:#271d0e;background:#ebc47d;border-color:#ebc47d;font-weight:600}
button:only-of-type{grid-column:1/-1}
footer.upgrade button{grid-column:1/-1}
@media(max-height:330px){dialog[open]{display:block}article{overflow:visible}}
button:hover{filter:brightness(1.1)}
button:focus,summary:focus{outline:2px solid #f8e9c9;outline-offset:2px}
@media(max-width:360px),(max-height:500px){article{padding:12px 14px 0}footer{padding:8px 14px 12px}h2{font-size:18px}section p{display:block}strong{margin-right:8px}button{font-size:13px}}
`;

// Check only the current screen, even while the player has not opted in.
export function canAutoInvite(game, doc) {
  try {
    const scene = game?.getScene?.();
    const name = scene?.SceneName || scene?.sceneName || scene?.name || scene?.constructor?.name;
    return !!(
      name && name !== 'Object' && !scene.destroyed && scene.initialized !== false &&
      !/(?:GameScene|TableScene)$/.test(name) && !isShanheBattle(scene) &&
      !scene.SelfSeatUi && !scene.selfSeatUI && !scene.seatContainer?.seatUIs &&
      game.isInGame?.() !== true && !doc?.querySelector?.('[data-sgs-toolbox="battle-contribution"]')
    );
  } catch {
    // Scene controls may not exist yet during reconnect.
    return false;
  }
}

export function offerResults(ctx, client, settingsPath = '设置 → 云端统计', destination = origin) {
  const doc = ctx.document;
  if (!doc?.createElement || !doc.addEventListener) return;
  let mounted, readyToken, readyAt, timer, observer;
  const win = ctx.window;
  const available = () => ctx.canAutoOffer
    ? ctx.canAutoOffer() && !doc.querySelector('[data-sgs-toolbox="battle-contribution"]')
    : canAutoInvite(ctx.game, doc);
  const clear = () => {
    if (!mounted) return;
    const current = mounted;
    mounted = null;
    current.dialog.close?.();
    current.host.remove();
  };
  const stopWaiting = () => {
    win.clearTimeout(timer);
    observer?.disconnect();
    observer = readyToken = undefined;
  };
  const paint = () => {
    win.clearTimeout(timer);
    const state = client.view();
    const token = state.epoch + '/' + state.decision;
    if (mounted && token !== mounted.token) clear();
    if (!state.offer || doc.hidden || !doc.body || ctx.scope.closed || ctx.scope.signal?.aborted ||
        (!state.manualOffer && ctx.contribution?.canInvite() === false)) {
      stopWaiting();
      clear();
      return;
    }
    if (state.manualOffer) stopWaiting();
    else {
      // Yield even after opening. A pause never counts as a player decision.
      timer = win.setTimeout(paint, mounted ? 120 : 250);
      if (!available()) {
        readyToken = undefined;
        clear();
        return;
      }
      // Allow the built-in contribution prompt to mount on the same login.
      if (readyToken !== token) {
        readyToken = token;
        readyAt = win.performance.now() + 750;
      }
      if (win.performance.now() < readyAt) return;
      if (!observer && win.MutationObserver) {
        observer = new win.MutationObserver(() => {
          if (mounted && doc.querySelector('[data-sgs-toolbox="battle-contribution"]')) paint();
        });
        observer.observe(doc.body, { childList: true });
      }
    }
    if (state.disabled || mounted) return;
    const make = (tag, text) => {
      const el = doc.createElement(tag);
      if (text) el.textContent = text;
      return el;
    };
    const host = make('div');
    host.setAttribute('data-shr-offer', '');
    const shadow = host.attachShadow({ mode: 'open' });
    const dialog = make('dialog');
    dialog.setAttribute('aria-labelledby', 'shr-question');
    dialog.setAttribute('aria-describedby', 'shr-purpose');
    const article = make('article');
    const heading = make(
      'h2',
      state.training
        ? '扩大 AI 训练记录范围？'
        : state.active
          ? '同时分享对局用于 AI 训练？'
          : '选择要自动上报的数据'
    );
    heading.id = 'shr-question';
    heading.tabIndex = -1;
    const purpose = make(
      'p',
      ctx.contribution
        ? '这里的选择与工具箱武将胜率统计相互独立。' +
          (state.legacy ? '旧授权仅在山河图挂机插件启用期间生效。' : '') +
          '同意后，在「出框与胜率统计」启用期间自动跨境上传新对局到「对局研习台」，用于统计日活和胜率，不补传历史。'
        : (state.legacy ? '仅在山河图挂机插件启用期间' : '工具箱运行期间（无需安装挂机插件）') +
          '自动跨境上传至「对局研习台」，统计日活和胜率。含手动游戏，不补传历史。'
    );
    purpose.id = 'shr-purpose';
    const list = make('section');
    for (const [label, content] of [
      ['山河图', '单场胜负平、整轮成败与评分汇总'],
      ['排位、斗地主', '本人席位、阵营、武将编号、胜负平及局号摘要'],
      ['每日活跃', state.granted && !state.sharesBuild
        ? '日期、客户端类型与每日随机标记'
        : '日期、客户端类型、每日随机标记、工具箱版本和发布渠道（同日来源变化时标为混合，可单独停止分享版本）'],
    ]) {
      const line = make('p');
      line.append(make('strong', label), make('span', content));
      list.append(line);
    }
    const details = make('details');
    details.append(
      make('summary', '查看数据去向与保存说明'),
      make(
        'p',
        '接收服务为对局研习台（' +
          destination +
          '）。同时发送所选范围和告知版本。服务连接可见来源 IP，统计库不保存 IP。'
      ),
      make(
        'p',
        '仅对本机当前账号生效。断网最多重试最近 3 天。撤回会移除本机当前账号的在线统计，防重发标记最多保留 3 天。平台整机备份按其周期保留。训练记录可由管理员导出。撤回会删除在线记录，无法自动消除已导出的副本或已训练模型的影响。请在清除数据或卸载前完成撤回。'
      )
    );
    article.append(
      make('header', ctx.contribution ? '对局研习台 · 可选战绩与 AI 研究' : '三国杀 OL 工具箱 · 可选统计'),
      heading,
      purpose,
      make('aside', '所选数据会跨境同步。只选战绩时，不发送 AI 训练记录。'),
      list,
      make('strong', '可选 · 对局记录用于 AI 训练'),
      make(
        'p',
        '训练决策模型会用到本人手牌和初选候选将、公开武将、装备、判定区、回合、出牌、技能、目标、血量及本人山河节点与持有物。还包括进入公开区的明牌、本人同轮已确认的奖励选择及候选、斗地主开局公开倍率。'
      ),
      make(
        'aside',
        (state.training ? '保留原范围后不再提醒，可在「云端统计」手动升级。' : '') +
          `不含账号、昵称、聊天、他人暗牌或录屏。在线保留 30 天，可在「${settingsPath}」撤回或反馈。拒绝不影响工具箱使用。`
      ),
      details
    );
    const actions = make('footer');
    const choose = (event, action) => {
      if (!event.isTrusted || mounted?.host !== host || doc.hidden) return;
      if (!client.view().manualOffer && !available()) return paint();
      clear();
      void client.apply({ action, epoch: state.epoch, decision: state.decision });
    };
    if (state.active) actions.className = 'upgrade';
    const choices = state.active
      ? [[state.training ? '保持原有范围' : '维持仅报战绩', 'local']]
      : [
          ['仅本机使用', 'local'],
          ['仅上报战绩', 'results'],
        ];
    choices.push(['同意战绩与 AI 训练', 'training']);
    for (const [label, action] of choices) {
      const button = make('button', label);
      button.type = 'button';
      button.addEventListener('click', (event) => choose(event, action));
      actions.append(button);
    }
    dialog.addEventListener('cancel', (event) => {
      event.preventDefault();
      choose(event, 'local');
    });
    dialog.append(article, actions);
    shadow.append(make('style', styles), dialog);
    mounted = { host, dialog, token };
    doc.body.append(host);
    try {
      if (dialog.showModal) dialog.showModal();
      else dialog.setAttribute('open', '');
      heading.focus({ preventScroll: true });
    } catch {
      clear();
    }
  };
  ctx.scope.add(() => {
    stopWaiting();
    clear();
  });
  ctx.scope.add(client.subscribe(paint));
  ctx.scope.listen(doc, 'visibilitychange', paint);
  paint();
  return paint;
}
