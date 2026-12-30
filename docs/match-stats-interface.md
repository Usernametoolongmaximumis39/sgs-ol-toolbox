# 战绩与 AI 训练接入

这次只提供统一入口，保留正式版默认关闭和公测版原有的内置入口。独立插件和现有插件都可以采用下面的接法，发布时只选一处。原有「战绩贡献」的监听、授权、服务和数据保持独立。

## 接入一次，按需显示面板

在原生插件的 `activate` 中启动，面板重开时只调用 `mount`。示例假定插件已声明 `tools` 分类。

```js
import { attachMatchStats } from '../../shared/stats/index.js';

export function activate(ctx) {
  const stats = attachMatchStats(ctx);
  if (stats) {
    ctx.ui.registerPanel({
      id: 'match-stats',
      category: 'tools',
      title: '云端统计',
      render: container => stats.mount(container),
    });
  }
  // 其他功能照常初始化。
}
```

- `mount` 返回本次视图的清理函数。插件停用时随作用域释放监听和请求，也可提前调用 `stats.dispose()`。关闭面板或停用插件不会删除在线数据，玩家可在「插件面板 → 云端统计」撤回。
- 接入要求支持 `ctx.openMatchSession` 的宿主和通过核验的原生包。宿主须登记并授予 `page panel account storage events game network upload input`，详见[插件 API](plugin-api.md)。隔离插件、旧宿主、权限不全、演练或计划任务窗口、开发环境以及已有内置统计的发行包都不启动第二份服务。接入失败返回 `null`。
- 仅在经典版游戏页生效。渠道启动页本身不满足条件，实际游戏框架须通过 [classicFrame](../src/shared/stats/client.js) 检查。每个工具箱窗口只允许一个接入方。[统一入口](../src/shared/stats/index.js) 负责申请会话、检查权限和固定目标地址。接入方只负责放置入口。

## 什么时候开始记录

1. 等待插件初始化和登录核验，通过本机账号分区读取选择。同一浏览器同一账号由一个页面负责采集。首次邀请避开战斗和原有「战绩贡献」浮窗。插件权限不代替玩家同意，选择仅本机时不上报。
2. [observeChoices](../src/shared/stats/observe.js) 按授权挂载观察器。三项战绩包含日活、山河图的每日参与、战斗结果与整轮汇总，以及本人排位和斗地主结算。自定义统计可另选白名单插件的面板和按钮次数、山河图、竞技结算。自定义竞技包含同场公开阵容和单骑无双。
3. 只有单独同意训练才启动[记录器](../src/shared/stats/recorder.js)。先暂存可核实的开局信息，收到有效 `MsgGamePlayCardNtf` 后建局。用同一次 `MsgGameOver` 的本地序号核对本人结算、席位、模式和结果。旁观、重连或缺少关键事件时跳过不完整样本，战绩可单独上报。山河图战斗按结算提交，已确认的选奖随同轮下一场开局带入。
4. 切号或失去核验时停止采集。沿用本机既有授权和撤回凭据，旧山河图许可只在对应插件启用时有效。检测到独立的 `sgs-player-stats` 运行时暂停采集。不同设备和浏览器仍可能重复计数。

## 发送和回执

统一向 `https://sgs-toolbox.com` 发送 HTTPS POST JSON。请求不带 Cookie 或来源页，拒绝重定向。对局数据只发送许可范围内的字段，不发送账号、昵称、密码、聊天、原始局号、他人暗牌或原始协议包。具体字段和校验见 [store.js](../src/shared/stats/store.js) 与 [training.js](../src/shared/stats/training.js)。

| 路径 | 内容 | 成功回执 |
| --- | --- | --- |
| `/v1/submit` 战绩 | 告知版本、同意标记、北京时间日期、当日随机标记、平台、范围开关、山河汇总、插件计数和最多 10 局竞技结算 | `ok: true` 和整数 `recorded` |
| `/v1/submit` 训练 | 独立训练告知版本、同意标记、日期、当日标记、随机局标记、模式、本人席位、结果及 `index / total / events` | `ok: true`、`recorded: 1`，仅 `complete: true` 计为整局收齐 |
| `/v1/withdraw` | 当前设备该账号保存的日期和标记列表 `keys` | `ok: true` 和整数 `removed` |
| `/v1/feedback` | 用户主动新建、查询或删除反馈，使用独立随机码 | `ok: true`，按操作处理 `ticket` |

战绩和训练共用 `notice / accept / overseas / day / token`。战绩中的 `hill` 是山河汇总，`matches` 每局含 `ref / mode / rows`，每行依次为席位、阵营、公开武将编号和结果。训练另带 `training: true`，只覆盖山河图 `1`、排位 `26`、斗地主 `35`。每局 3–4096 条整数行，每段最多 40 行，每局最多 128 段，段号从 0 开始。旧队列沿用原告知版本，不自动升级。

| 训练版本 | 可记录范围 |
| --- | --- |
| `20261222.3-shanhe-ai-1` | 事件 1–13，含本人手牌、本人装备、公开行动和结算 |
| `20261222.4-shanhe-ai-2` | 扩至 17，增加全场公开装备、判定区、公开区之间的明牌移动、山河上下文和本人候选将 |
| `20261222.5-shanhe-ai-3` | 扩至 19，增加移入公开区且核实为明牌的编号、本人同轮确认选奖及斗地主公开开局倍率。仅展示、暗移或牌数不符不附牌号 |

新授权按告知附带可用的工具箱版本和发布渠道，可单独关闭。旧授权需另选，离线记录不补标。临时失败退避重试，统计仅重试最近三天。授权被拒时停止后续提交。撤回先跨页停报，再重试至服务器确认。在线数据保留最近 30 天，卸载或清空本机数据前请先完成撤回。已导出的副本和已训练模型无法随在线记录自动清除。

## 接入验收

运行 `npm run check:plugin-lifecycle` 和 `npm run check:release`。分别核对无接入时没有新增请求、仅战绩时没有训练分段、同账号多页只记录一次、旧许可不扩权和撤回失败可重试。联调使用隔离测试数据，按模式核对工作台战绩、完整训练导出和撤回后的空结果。
