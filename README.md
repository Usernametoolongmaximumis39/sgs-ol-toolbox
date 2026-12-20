# 三国杀 OL 工具箱

工具箱为三国杀 OL 经典版提供牌局信息、自动领奖、本地换肤、对局统计和账本等功能。可在浏览器或 Windows 微端使用，按需安装插件。[项目主页](https://tools.3gs.xyz/)

## 联网核验与申诉

工具箱需联网核验。正常登录先加载工具箱，再联网核验当前用户码和设备，不定时复查。已知封禁或关联停用的环境会先核验。核验完成前插件可能已执行操作，停用后无法撤销。浏览器会在游戏网站和脚本管理器中保存随机标识，微端在本机加密保存随机标识。核验时向工具箱服务发送相应标识和用户码，服务记录来源 IP。命中封禁的设备会停用工具箱，同设备或同 IP 的其他账号需经人工确认才会全局封禁。若因网络原因暂时无法完成校验，符合条件的账号可临时使用，最长 7 天，具体以提示为准。已知停用、回执无效或超过期限时须先通过校验。关闭封禁提示可继续玩原版。若仍可申诉，可从提示打开 GitHub 草稿，提交后内容公开，请勿附上账号密码、设备标识或其他隐私。

在「信息 → 连接检测」可查看本次登录的校验状态。点击「开始检测」会向各服务发送空请求或读取公开信息，显示能否连接和响应时间，不提交账号或战绩。检测成功仅表示服务可达。

## 安装与更新

### 浏览器

先安装篡改猴（Tampermonkey），允许扩展访问游戏网站。如扩展详情提供「允许用户脚本」，请打开。然后选择下表的一个版本，确认安装后刷新经典版游戏页。[篡改猴权限说明](https://www.tampermonkey.net/faq.php?locale=zh&q=Q209)

| 版本 | 内容 | 浏览器安装 |
| --- | --- | --- |
| Full | 完整核心，随附下表中的 20 个官方插件 | [安装 Full](https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/main/full/toolbox.user.js) |
| Lite | 完整核心，可从市场按需安装插件 | [安装 Lite](https://raw.githubusercontent.com/Usernametoolongmaximumis39/sgs-ol-toolbox/main/lite/toolbox.user.js) |

换装另一个版本会替换原脚本，已保存的插件和配置会保留。篡改猴自动更新会保持当前版本类型。通过「管理 → 插件市场」的「工具箱核心」卡片手动更新会安装 Lite，原有 Full 插件仍可使用。插件可在同一页面单独更新。[发行版说明](docs/distributions.md)

下载插件和素材时，工具箱默认会尝试 GitHub 和第三方公共节点。节点能看到你的网络地址和请求的公开文件名，下载不会附带游戏账号或登录凭据。可在「管理 → 设置 → GitHub 下载」关闭「使用公共加速节点」。浏览器仍使用自己的代理设置。

### Windows 微端

从 GitHub 下载 Lite、Full 或 Max 的 EXE 安装程序。Lite 可按需加装插件，Full 预装下表的插件，Max 另预装工具箱分发的卡面、卡背、音乐与配音。安装后从微端右下角的「核心」和「插件市场」分别更新核心、微端底层和插件。微端还支持官服与 4399 多账号标签、启动分辨率和本机私有同步。[下载微端](https://github.com/Usernametoolongmaximumis39/sgs-ol-toolbox/releases/latest) · [安装、更新与恢复](docs/microclient.md)

## 插件功能导航

下表为浏览器 Full、微端 Full 和 Max 随附的官方插件。Lite 可在插件市场搜索安装，也可点「一键补齐官方插件」。插件安装后可单独停用、更新、回退或卸载。自动操作按各插件的开关生效。

| 插件说明 | 能做什么 |
| --- | --- |
| [好友与聊天](docs/social.md) | 从公屏进房、关注好友变化、设置本地气泡和表情 |
| [资料与将池](docs/player-info.md) | 查看玩家和将灯资料，保存、查找或载入禁将方案 |
| [卡面卡背拓展](docs/card-styles.md) | 分别挑选牌的正面和背面 |
| [自定义背景](docs/backgrounds.md) | 用皮肤、游戏壁纸或本地图片、视频换背景 |
| [音乐与配音](standalone/audio-schemes/README.md) | 在游戏声音设置中选择自定义牌局音乐与《新三国》配音 |
| [山河图](docs/shanhetu-placement-v2.md) | 查地图、商店、战法、流派和结局进度 |
| [卡牌](src/plugins/cards/覆盖说明.md) | 查牌堆和已知明牌，排序手牌并显示读秒 |
| [出牌辅助](docs/play-assist.md) | 为支持的技能提供长按辅助、局内提示和自动确定 |
| [日常领奖](docs/daily-rewards.md) | 领取符合条件的奖励，按需处理商店兑换和兑换码 |
| [自动秒杀](docs/seckill.md) | 按所选商品和关键词自动排队购买 |
| [盖主速刷](docs/gaizhu.md) | 双账号盖主速刷，或按所选模式挂机 |
| [特效屏蔽](docs/effects.md) | 按需隐藏对局动画、广告、红点等提示 |
| [皮肤管理](docs/skins.md) | 找皮肤、下载静态原画和本地试换外观 |
| [自助观星](docs/stargazing.md) | 浏览和搜索第三方观星报告 |
| [百胜战功](docs/info-plugins.md#百胜战功) | 查询、筛选和导出武将战功进度 |
| [出框与胜率统计](docs/info-plugins.md#出框与胜率统计) | 按模式查看候选武将、选取、胜率和战绩 |
| [账本](docs/ledger.md) | 查收支、背包物品变化和心愿进度 |
| [旧周月卡](docs/recharge.md) | 查询旧卡、设置到期提醒或打开游戏直购 |
| [三国斗地主](docs/poker-lobby.md) | 从经典版进入斗地主大厅、牌桌和录像 |
| [流彩主题包](docs/themes.md#流彩主题包) | 为主题工坊添加八套渐变暗纹配色 |

## 数据、分享与风险

- 数据通常保存在当前浏览器或微端。「管理 → 云同步」可绑定私有或公共服务器，备份支持的设置、好友记录、账本与战绩。Windows 微端也能在自己电脑上运行私有服务器。绑定、换设备和公开分享前请核对相应的数据范围。[云同步说明](docs/cloud-sync.md)
- 「出框与胜率统计」另有默认关闭的战绩贡献。只想查看自己的统计时，可直接使用本机记录。自愿参与后，可选择匿名统计或同时授权公开个人战绩。[战绩贡献说明](docs/info-plugins.md#战绩贡献)
- 自动领奖、购买、兑换、点将等操作可能消耗元宝、欢乐豆、其他货币或道具，也可能影响账号。启用前请查看对应说明。
- 「启动时自动更新插件」默认开启，可在插件市场关闭。当前插件没有真正的安全沙箱。机器初审、人工审核和官方身份均无法保证绝对安全。社区试用区的客户端入口尚待接入。[市场规则](docs/static-market.md) · [社区插件风险说明](docs/community-plugin-policy.md)

## 参与开发

从[贡献指南](CONTRIBUTING.md)、[插件开发规范](docs/plugin-development.md)、[插件 API](docs/plugin-api.md)和[插件模板](examples/plugin-template/index.js)开始。投稿身份、审核流程及第三方处理同意见[投稿说明](docs/review-server.md)。

源码按 MIT 许可发布，第三方代码与素材适用各自的许可。详见 [LICENSE](LICENSE) 和 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
