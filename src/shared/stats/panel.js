import { ResourceScope } from '../../core/resources.js';
import { styleSwitch } from '../../ui/controls.js';
import { origin, revision, resultsRevision } from './store.js';

const topics = {
  privacy: '想了解数据用途',
  wrong: '结果有误',
  stop: '撤回遇到问题',
  error: '上报失败',
  idea: '建议改进',
};
const css = `
.shr-stats{margin:4px 0 8px;box-sizing:border-box;min-width:0;background:var(--sgs-surface);border:1px solid var(--sgs-border);border-radius:var(--sgs-radius,8px);color:var(--sgs-text);line-height:1.55;overflow-wrap:anywhere}
.shr-stats *{box-sizing:border-box;max-width:100%;min-width:0}
.shr-stats [hidden]{display:none!important}
.shr-stats summary{cursor:pointer;list-style:none;min-height:32px;display:flex;align-items:center;gap:6px}
.shr-stats summary::-webkit-details-marker{display:none}
.shr-stats summary::after{content:'';display:inline-block;margin:0 3px 3px auto;flex:none;width:6px;height:6px;border:solid currentColor;border-width:0 1.5px 1.5px 0;transform:rotate(45deg)}
.shr-stats details[open]>summary::after,.shr-stats[open]>summary::after{transform:rotate(225deg);margin-bottom:-3px}
.shr-stats>summary{padding:7px 10px;flex-wrap:wrap;font-weight:600}
.shr-stats>summary>span{font-weight:400;margin-inline-start:auto;color:var(--sgs-muted);font-size:.95em}
.shr-stats>summary::after{margin-left:3px}
.shr-stats>summary>span[data-on]{color:var(--sgs-accent)}
.shr-stats .shr-body{padding:0 10px 8px;border-top:1px solid var(--sgs-border)}
.shr-stats details{margin-top:5px;padding-top:4px;border-top:1px solid var(--sgs-border)}
.shr-stats p{margin:6px 0}
.shr-stats small{font-size:.93em;display:block;color:var(--sgs-muted);line-height:1.6}
.shr-stats label{display:flex;min-height:40px;align-items:center;gap:8px;cursor:pointer;padding:5px 0}
.shr-stats label>span{flex:1}
.shr-stats .shr-numbers{white-space:pre-line;font-variant-numeric:tabular-nums;line-height:1.75;margin:8px 0}
.shr-stats .shr-info span{display:inline-block;white-space:nowrap}
.shr-stats .shr-info{white-space:pre-line;border-inline-start:2px solid var(--sgs-accent);padding-inline-start:8px;margin:9px 0}
.shr-stats button,.shr-stats select{display:block;font:inherit;color:var(--sgs-text);background:var(--sgs-raised);border:1px solid var(--sgs-border);border-radius:6px;min-height:34px;width:100%;margin:7px 0 2px;padding:5px;cursor:pointer}
.shr-stats button.shr-join{font-weight:600;color:var(--sgs-bg);background:var(--sgs-accent);border-color:var(--sgs-accent)}
.shr-stats .shr-stop{color:var(--sgs-danger);border-color:currentColor}
.shr-stats button:disabled{opacity:.58;cursor:not-allowed}
.shr-stats :focus-visible{outline:2px solid var(--sgs-accent);outline-offset:1px}
.shr-stats .shr-fault{color:var(--sgs-danger)}
`;

// Keep the sharing UI and its inputs outside the automation form and local diagnostic text.
export function mountStats(container, client, destination = origin, study = false) {
  const scope = new ResourceScope();
  const devStudy = client.view().devStudy;
  const doc = container.ownerDocument;
  const el = (tag, text = '') => {
    const node = doc.createElement(tag);
    if (text) node.textContent = text;
    return node;
  };
  const action = (parent, caption, handler, cls = '') => {
    const button = el('button', caption);
    button.type = 'button';
    button.className = cls;
    scope.listen(button, 'click', (event) => {
      // No panel restoration, script-generated click or automation action can enroll a player.
      if (event.isTrusted && !button.disabled && !scope.signal.aborted && !doc.hidden && root.open && !button.closest('[hidden]')) handler();
    });
    parent.append(button);
    return button;
  };
  const fields = {};
  const option = (parent, key, caption, help) => {
    const input = el('input'),
      label = el('label'),
      span = el('span');
    input.type = 'checkbox';
    input.checked = false;
    input.dataset.shrOption = key;
    input.setAttribute('aria-label', caption);
    styleSwitch(input);
    span.append(el('strong', caption), el('small', help));
    label.append(span, input);
    parent.append(label);
    fields[key] = input;
    scope.listen(input, 'change', paint);
  };
  const root = el('details'),
    body = el('div'),
    title = el('summary', '云端统计'),
    badge = el('span');
  if (study) root.open = true;
  root.className = 'shr-stats';
  root.dataset.shrStats = '';
  body.className = 'shr-body';
  title.append(badge);
  root.append(el('style', css), title, body);
  const state = el('p'),
    numbers = el('p'),
    notice = el('small'),
    err = el('p');
  state.className = 'shr-info';
  numbers.className = 'shr-numbers';
  notice.setAttribute('role', 'status');
  err.className = 'shr-fault';
  err.setAttribute('role', 'alert');
  const expired = el('p', '旧版授权已失效，历史对局不会补传。仍可撤回旧版已上传的记录。');
  expired.hidden = true;
  body.append(state, expired, numbers, notice, err);
  const privacy = el('details');
  privacy.append(
    el('summary', '数据范围与撤回方式'),
    el(
      'p',
      '选择「同意战绩与 AI 训练」后，三种模式还会上传可识别的本人视角对局过程，用于训练游戏决策模型。含本人手牌、装备、公开武将、座位、出牌、技能、目标、回合、血量和结果。新版另含全场公开装备、判定区、移入公开区且确认为明牌的牌号，本人山河赛季、难度、节点、战法、道具、技能，以及排位和斗地主本人初选候选将。还包含本人同轮确认的奖励候选和选择、斗地主开局公开倍率。' + (study ? '旧版训练授权已失效。' : '旧训练用户可选择保留原范围，不再自动提醒本版升级。') + '仅战绩或自定义统计不会加入 AI 训练。'
    ),
    el(
      'p',
      '断线、重连、旁观及缺失关键事件的局会跳过。训练记录可由管理员导出。撤回会删除在线记录，无法自动消除已导出副本或已训练模型的影响。'
    ),
    el('p', '经你同意，所选数据会跨境同步至『对局研习台』云端服务。接收地址为 ' + destination + '，与工具箱原有云同步及官方胜率榜分开。'),
    el(
      'p',
      '「三项战绩」仅统计日活、山河图和本人排位及斗地主战绩，不含其他席位、工具箱操作或单骑无双。日界线和回执时间均按北京时间计算。为估计每日活跃，开启后发送日期、设备端类型、当天随机标记、所选项目和告知版本。' + (devStudy ? '开发版不附带工具箱版本和发布渠道。' : '新授权还会附带工具箱版本及发布渠道，同日来源变化时标记为混合。' + (study ? '' : '旧授权需单独同意才会附带。') + '可随时停止附带版本，其他统计不变，已接收的记录不会被改写。') + '账号只用于本机区分设置。不同设备、浏览器或独立旧工具仍可能重复计数。同一浏览器同一账号只由一个新版游戏页上报。'
    ),
    el(
      'p',
      '可选山河图统计只发每日参与、本人单场胜负平、整轮成败、有效评分次数与分数合计。可选插件统计只发支持名单里各插件的面板打开及按钮点击次数，不读取输入。'
    ),
    el(
      'small',
      '工具箱操作支持山河图相关工具、阵容研习、好友与聊天、资料与将池、卡面卡背拓展、自定义背景、卡牌、出牌辅助、日常领奖、自动秒杀、盖主速刷、特效屏蔽、皮肤管理、三国斗地主、流彩主题包、自助观星、百胜战功、出框与胜率统计、账本、旧周月卡、音乐与配音。'
    ),
    el(
      'p',
      '自定义选项中的「竞技对局」另含同场公开阵容，只发今后符合条件的排位、斗地主和单骑无双结算。包含局号摘要、模式、席位、阵营、已公开的武将编号和结果，用于统计武将与阵容胜率。'
    ),
    el(
      'p',
      '不发送账号、昵称、密码、原始局号、他人暗牌、聊天、录屏和插件设置。连接时服务器能看到来源 IP，统计库及接口访问日志不保存 IP。'
    ),
    el(
      'p',
      '在线统计按北京时间保留最近 30 天，网络中断时最多重试最近 3 天。可停止并撤回本机当前账号的在线贡献，防止迟到重发的标记最多保留 3 天。其他人的独立贡献与按平台周期留存的整机备份可能仍在。'
    ),
    el(
      'p',
      '请在卸载、回退或清空浏览器数据前完成撤回，丢失本机凭据后无法匹配旧记录。可将三项战绩升级为同时上报训练记录。' + (devStudy ? '' : '版本分享可单独关闭。') + '其他更改需先撤回。可在下方单独反馈。'
    ),
    el('small', '三项战绩 ' + resultsRevision + ' · 自定义 ' + revision)
  );
  body.append(privacy);
  const setup = el('div');
  setup.append(
    el(
      'p',
      '默认只在本机使用。同意后，本机当前账号的新战绩会自动同步到『对局研习台』云端服务，不补传历史对局。'
    ),
    el('small', '如果已在独立「玩家统计」中参与，请只保留一个入口。')
  );
  const reopen = action(setup, '设置三项战绩上报', () => client.requestOffer());
  const custom = study ? el('details') : setup;
  if (study) {
    custom.append(el('summary', '自定义上报范围'));
    setup.append(custom);
  } else setup.append(el('p', '或自定义上报范围'));
  option(custom, 'shanhe', '山河图', '每日参与、单场胜负、整轮结果与评分');
  option(custom, 'usage', '工具箱操作', '仅限支持项目，按天汇总面板与按钮次数');
  option(custom, 'battle', '竞技对局', '公开武将、同队阵容、胜负与局号摘要');
  option(custom, 'accept', '参与日活统计', devStudy ? '同意上传每日随机标记和客户端类型，不附带版本与渠道' : '同意上传每日随机标记、客户端类型、工具箱版本及发布渠道，同日来源变化时标为混合');
  option(custom, 'overseas', '同意上传匿名统计数据', '所选项目会跨境同步，使用每日随机标记。连接时服务端可见来源 IP。');
  const join = action(
    custom,
    '参与并自动上报',
    () =>
      void client.apply(Object.fromEntries(Object.entries(fields).map(([key, input]) => [key, input.checked]))),
    'shr-join'
  );
  const hint = el('small', '开启需确认参与日活统计并同意上传。其余三项可选。');
  custom.append(hint);
  body.append(setup);
  const transfer = el('div');
  const migrationNote = el('p');
  transfer.append(migrationNote);
  const migrate = action(transfer, '同意工具箱独立上报', () => {
    const { epoch, decision } = client.view();
    void client.apply({ action: 'toolbox', epoch, decision });
  });
  body.append(transfer);
  const share = action(body, '同意在今后的统计中附带工具箱版本和发布渠道', () => {
    const s = client.view();
    if (s.canShareBuild) void client.apply({ action: 'shareBuild', epoch: s.epoch, decision: s.decision });
  });
  const hideBuild = action(body, '停止附带版本和发布渠道', () => {
    const s = client.view();
    if (s.canHideBuild) void client.apply({ action: 'hideBuild', epoch: s.epoch, decision: s.decision });
  });
  const upgrade = action(body, '设置 AI 训练记录', () => client.requestOffer());
  let confirmation = null;
  const identity = (s) => [s.epoch, s.decision].join('/');
  const withdraw = action(body, '停止并撤回统计', () => {
    const s = client.view();
    if ((!s.granted && !s.retired) || s.pending || s.disabled) return;
    confirmation = identity(s);
    paint();
    cancel.focus();
  }, 'shr-stop');
  const confirmBox = el('div');
  confirmBox.setAttribute('role', 'group');
  confirmBox.setAttribute('aria-label', '确认撤回统计');
  confirmBox.append(el('p', '停止上报并删除本机当前账号贡献的在线统计和训练记录？已导出的副本和已训练模型不会随之删除。'));
  body.append(confirmBox);
  const dismiss = () => {
    if (!confirmation) return;
    confirmation = null;
    paint();
    if (root.open && !doc.hidden) withdraw.focus();
  };
  const cancel = action(confirmBox, '取消', dismiss);
  const confirm = action(confirmBox, '确认撤回', () => {
    const s = client.view();
    if (confirmation !== identity(s) || (!s.granted && !s.retired) || s.pending || s.disabled) return dismiss();
    confirmation = null;
    void client.apply('withdraw');
    paint();
  }, 'shr-stop');
  scope.listen(root, 'toggle', () => { if (!root.open) dismiss(); });
  scope.listen(doc, 'visibilitychange', () => { if (doc.hidden) dismiss(); });
  scope.listen(root, 'keydown', (event) => {
    if (event.key === 'Escape' && confirmation) {
      event.preventDefault();
      event.stopPropagation();
      dismiss();
    }
  });
  const retry = action(body, '重试', () => void client.retry());
  const feedback = el('details'),
    topic = el('select'),
    reply = el('p');
  reply.setAttribute('role', 'status');
  topic.setAttribute('aria-label', '反馈类别');
  for (const [value, text] of Object.entries(topics)) {
    const item = el('option', text);
    item.value = value;
    topic.append(item);
  }
  feedback.append(
    el('summary', '联系对局研习台'),
    el('small', '反馈可单独使用。发送时仅将所选类别和独立随机回执跨境发送至『对局研习台』云端服务，最多保留 30 天。'),
    topic
  );
  const submit = action(feedback, '同意并发送反馈', () => void client.contact('new', topic.value));
  const read = action(feedback, '查询答复', () => void client.contact('read'));
  const erase = action(feedback, '删除反馈', () => void client.contact('erase'));
  feedback.append(reply);
  body.append(feedback);

  let previous = '';
  function paint() {
    if (scope.signal.aborted) return;
    const s = client.view(),
      tag = [s.epoch, s.active, s.pending].join('/');
    if (tag !== previous) {
      for (const input of Object.values(fields)) input.checked = false;
      previous = tag;
      feedback.open = false;
      topic.selectedIndex = 0;
    }
    badge.textContent = s.pending
      ? '撤回中'
      : s.fault
        ? '待处理'
        : s.standby
          ? '其他页面上报'
          : s.legacy && !s.active
            ? '原授权已暂停'
            : s.active
              ? s.dirty
                ? '待发送'
                : '已开启'
              : '未开启';
    if (s.standalone && !s.pending) badge.textContent = '已暂停';
    if (s.waitingForVerification && !s.pending) badge.textContent = '待核验';
    if (s.preview) badge.textContent = '本地预览';
    badge.toggleAttribute('data-on', s.active);
    const selected = s.resultsOnly
      ? ['日活', '山河图', '排位', '斗地主']
      : ['日活', s.shanhe && '山河图', s.usage && '插件操作', s.battle && '竞技'].filter(Boolean);
    state.textContent = !s.host
      ? '仅支持经典版 HTTPS 游戏页，当前不发送。'
      : !s.account
        ? '登录游戏后可设置。'
        : s.pending
          ? '已停止发送，请保留工具箱直到撤回成功。'
          : s.storageFault
            ? '本机存储暂时不可用。'
            : !s.ready
              ? '正在读取当前账号设置…'
              : s.standalone
                ? '检测到独立「玩家统计」插件，这里已暂停上报。请先在独立插件中完成需要的撤回，再停用该插件。此处仅撤回本机当前账号的研习台记录。'
                : s.unsupported
                  ? '当前版本无法识别原授权，已暂停。可以更新工具箱或撤回。'
                  : s.standby
                    ? '同一账号在其他页面统计或暂时无法取得独占权限。本页未上报。'
                    : s.legacy && !s.active
                      ? '挂机插件未启用，旧统计已暂停。'
                      : s.active
                        ? '已开启云端自动上报'
                        : '仅本机使用 · 未上报统计';
    if (s.waitingForVerification && s.account && !s.pending && !s.storageFault)
      state.textContent = '工具箱联网核验尚未完成，暂不记录或上报对局。';
    if (s.preview) state.textContent = '本地演练页不连接研习台，不读取正式记录。';
    if (s.granted && !s.unsupported && !s.storageFault) {
      state.append(el('br'));
      if (s.training) selected.push(s.extendedTraining ? 'AI 训练记录' : 'AI 训练记录（原范围）');
      if (s.sharesBuild) selected.push('版本与发布渠道');
      selected.forEach((item, index) =>
        state.append(el('span', item + (index < selected.length - 1 ? '、' : '')))
      );
    }
    const hill = s.today;
    const resultLine = (mode, name) => {
      const [w, l, d] = s.results?.[mode] || [0, 0, 0];
      return '今日' + name + ' ' + w + ' 胜 ' + l + ' 负 ' + d + ' 平';
    };
    numbers.hidden = !s.active;
    numbers.textContent = s.active
      ? [
          s.shanhe &&
            hill &&
            '今日单场 ' +
              hill.w +
              ' 胜 ' +
              hill.l +
              ' 负 ' +
              hill.d +
              ' 平\n今日整轮 ' +
              hill.clear +
              ' 胜 ' +
              hill.fail +
              ' 负',
          s.shanhe && hill?.scored > 0 && '评分合计 ' + hill.points + ' 分（' + hill.scored + ' 轮）',
          s.resultsOnly && resultLine(26, '排位'),
          s.resultsOnly && resultLine(35, '斗地主'),
          s.training &&
            '训练记录 · 今日已收 ' +
              s.trainingSent +
              ' 局，待送 ' +
              s.trainingPending +
              ' 局' +
              (s.trainingSkipped ? '，跳过 ' + s.trainingSkipped + ' 局' : ''),
          s.usage && '今日插件操作 ' + s.clicks + ' 次',
          s.battle &&
            '竞技回执 ' +
              s.delivered +
              ' 条，待送 ' +
              s.queued +
              ' 条' +
              (s.skipped ? '，跳过 ' + s.skipped + ' 条' : ''),
          s.last
            ? '上次成功 ' + new Date(s.last + 28800000).toISOString().slice(5, 16).replace('T', ' ')
            : '等待首次回执',
          s.dirty && '有新统计待发送',
        ]
          .filter(Boolean)
          .join('\n')
      : '';
    notice.textContent = s.info;
    notice.hidden = !s.info;
    err.textContent = s.fault;
    err.hidden = !s.fault;
    setup.hidden = !!confirmation || !s.ready || s.pending || s.granted || s.standalone || s.waitingForVerification;
    transfer.hidden = !s.legacy || s.pending || s.standalone || s.waitingForVerification;
    migrationNote.textContent = s.legacy
      ? '原有许可仅在山河图挂机插件启用期间生效。改为独立上报后，会按原范围跨境同步至『对局研习台』云端服务。切换前请关闭仍在运行旧版工具箱的游戏页。'
      : '';
    migrate.disabled = transfer.hidden || s.disabled;
    for (const input of Object.values(fields)) input.disabled = s.disabled || setup.hidden;
    reopen.disabled = setup.hidden || s.disabled;
    join.disabled = setup.hidden || s.disabled || !fields.accept.checked || !fields.overseas.checked;
    hint.hidden = !join.disabled;
    expired.hidden = !s.retired;
    withdraw.textContent = s.retired && !s.granted ? '撤回旧版统计' : '停止并撤回统计';
    if ((!s.granted && !s.retired) || s.pending || s.disabled || identity(s) !== confirmation) confirmation = null;
    confirmBox.hidden = !confirmation;
    confirm.disabled = cancel.disabled = confirmBox.hidden || s.disabled;
    share.hidden = !s.canShareBuild || !!confirmation;
    hideBuild.hidden = !s.canHideBuild || !!confirmation;
    hideBuild.disabled = hideBuild.hidden || s.disabled;
    share.disabled = share.hidden || s.disabled;
    upgrade.hidden = !!confirmation || !s.active || !s.resultsOnly || s.extendedTraining;
    upgrade.textContent = s.training ? '查看新版训练范围' : '设置 AI 训练记录';
    upgrade.disabled = s.disabled;
    withdraw.hidden = (!s.granted && !s.retired) || s.pending || !!confirmation;
    withdraw.disabled = s.disabled;
    retry.hidden = !s.fault && !s.pending;
    retry.textContent = s.pending ? '重试撤回' : '重试';
    retry.disabled = s.disabled;
    feedback.hidden = !!s.preview || !s.ready;
    topic.hidden = submit.hidden = !!s.ticket;
    read.hidden = erase.hidden = !s.ticket;
    for (const button of [submit, read, erase]) button.disabled = s.contactBusy;
    reply.textContent = (s.ticket ? topics[s.ticket] + ' · ' : '') + s.ticketState;
  }
  container.prepend(root);
  scope.add(client.subscribe(paint));
  paint();
  return () => {
    scope.dispose();
    root.remove();
  };
}
