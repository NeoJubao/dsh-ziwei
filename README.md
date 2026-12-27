# 紫微斗数工作台 · Zi Wei Dou Shu Workbench

> 一个 DSH（DeepSeek Harness）插件：**确定性紫微斗数排盘** + **面板内直接解读**。
> 前面看盘，后面直接聊。排盘走独立引擎，解读走 Harness 会话模型。
>
> **紫微师 · 金聚**｜解读依据「道商意象紫微九诀」｜微信：`neo2025new`

[![CI](https://github.com/NeoJubao/dsh-ziwei/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/NeoJubao/dsh-ziwei/actions/workflows/ci.yml)
![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)
[![npm](https://img.shields.io/npm/v/dsh-ziwei?logo=npm)](https://www.npmjs.com/package/dsh-ziwei)
![DSH plugin](https://img.shields.io/badge/DSH-plugin-4b5563)
[![GitHub](https://img.shields.io/badge/GitHub-NeoJubao%2Fdsh--ziwei-181717?logo=github)](https://github.com/NeoJubao/dsh-ziwei)

![首页：中间是紫微天仪，最近打开的几张命盘是绕它运行的星球；下面是今天流日的一句话和提问框](docs/assets/v6-home.jpg)

**English summary:** A single-package plugin for DeepSeek Harness that computes Zi Wei
Dou Shu (Purple Star Astrology) charts deterministically from raw birth data
(date / clock time / gender / birth-place longitude, with true-solar-time correction)
and renders a 12-palace workbench inside the DSH web UI. It exposes four host tools
(`ziwei_paipan`, `ziwei_check`, `ziwei_templates`, `ziwei_context`) and an SSE route that
streams interpretations through the user's own configured model provider — no API key is
stored in the browser. Licensed MIT; third-party notices in
[THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). This is a community plugin, not an
official DeepSeek product.

---

## 安装

三种方式（本地 link / `plugin_manager install_bundle` 绝对目录或 tarball / npm + 插件索引）
和排障都在 **[docs/INSTALL.md](docs/INSTALL.md)**。最短路径：

```bash
# 从 npm 安装（推荐给普通用户；不写版本号即装 latest）
dsh plugin --profile <profile> add dsh-ziwei

# 开发者：把本地插件目录装进一个 profile（也可在 DSH Web Plugins 页添加）
dsh plugin --profile <profile> add "/绝对路径/到/ziwei-workbench"
```

> **更新**：`dsh plugin --profile <profile> update dsh-ziwei`（或 `add dsh-ziwei@<version>`）；
> 插件不会自动更新，也不会后台检查更新。
>
> 从 1.x 升级：本机的命盘库、表单和设置照常读出（见 [CHANGELOG.md](CHANGELOG.md) 的 2.0.0）。

> **Host 半（工具 / 提示词 / 路由）装完或更新后必须手动重启 DSH**；只改浏览器半
> （面板 UI）刷新页面即可。插件不会自己重启 DSH。

## 界面预览

装好之后，在 DSH 左侧栏点「紫微斗数」打开。下面是 2.2.0 的界面（之后的版本还没有重拍：紫微师头部的「在新会话里继续」换成了「放大」，宽屏上它默认更宽；报告页底部多了「存为 PDF」；紫微师输入框下面多了层标签；侧栏那一行会显示报告进度），在本机预览壳里拍的
（DSH 宿主的 CSS 变量和焦点样式 + 构建出的 `client.js`，1440×900 @2x）。命盘是演示数据：黄金用例
1992-05-03 09:30 男、经度 105.97 和它的三个合成变体，名字是编的；紫微师的回答和报告也是演示文字，不是模型的真实输出。

**起课**：长按中间的紫微天仪，三个环依次归位，对应月、日、时三步，出一课小六壬；下面写着推演、等级、歌诀和释义。

![起课：辰时之课，十月赤口、廿六小吉、辰时速喜，上吉](docs/assets/v6-cast.jpg)

**带着这一课问紫微师**：进入聚焦的那张盘的流日，课作为引用带进对话；盘上是流日命宫连到对宫和三合宫的三方四正。

![命盘页的流日，右侧紫微师读这一课并对照今天的流日](docs/assets/v6-chart-ai.jpg)

**完整报告**：14 部分，边写边能读，左边是目录和进度，写完可以存为 PDF（文字能复制、中文不乱码）或下载网页版。

![完整报告：正在写第 3 部分，左边是 14 部分的目录](docs/assets/v6-report.jpg)

**浅色外观**：本命盘，选中命宫；连线从中宫的牌子下面透出来，不压字。

![浅色外观的本命盘，选中命宫](docs/assets/v6-chart-light.jpg)

> 截图怎么拍、用什么数据见 [docs/assets/README.md](docs/assets/README.md)。

## 功能

### 面板里有什么

面板在 2.0.0（界面 v6）整个重做过（spec 见 [docs/specs/2026-11-19_v6-redesign.md](docs/specs/2026-11-19_v6-redesign.md)，
设计稿在 [docs/design/v6-prototype/](docs/design/v6-prototype/)）。现在分这几块：

- **首页**：3D 星图，最近打开的几张命盘是星图上的星。点一颗是选中它（换成默认的盘），再点一下进入；没有 WebGL 或在设置里关掉时换成静态星图。
- **新建命盘**：首页的引导问答一问一答地填生辰，也能打开表单直接填。
- **起课**：长按首页中间的紫微天仪，或点「起一课」，按此刻的农历月、日、时辰起一课小六壬；可以带着这一课和聚焦的那张盘去问紫微师。
- **命盘页**：一屏放完；顶栏切本命 / 大限 / 流年 / 流月 / 流日，左栏是时间卡和宫位卡，右边是盘面。
  时间卡里有时间条，可以直接跳到某个大限、某一年、某个月、某一天；格局在中宫里（盘面窄时在左栏）；
  宫位卡带三方四正各宫的主星和宫干四化。点宫位只更新和这一宫有关的部分。
- **紫微师**：侧边面板，宽档和盘面并排，中、窄档浮在上面；输入框上方一直有几条跟着当前这一宫、这一层时间走的引导问题；
  报告和回答在离开面板后继续写，写完照常保存。
- **侧栏上的报告进度**：写完整报告时可以去别的会话，左侧栏「紫微斗数」这一行会显示「写报告中」「报告好了」或「报告中断」，
  打开面板后清掉（需要 DSH 0.3 或更新）。
- **问的是哪一层**：打字提问自动带上命盘页正在看的那一层（大限 / 流年 / 流月 / 流日），也按问题里的时间词来（这个月、今天、明年、2028 年、下个大限）；
  输入框下面的层标签显示这次用哪一层，可以点掉只用本命；带了层的提问，气泡下面标出当时用的层。定位按那一层那一天的农历年和虚岁算。
- **模型**：提问的地方有模型按钮，可以跟随 DSH 的默认模型，也可以另选一个；模型偶尔只思考不作答时，Host 会自动再问一次。
- **完整报告**：顶栏的「报告」页签，边写边能读；写完可以存为 PDF（走系统打印窗口，文字能复制、中文不乱码）或下载网页版。
- **外观**：面板自带深浅两套配色，默认深色；设置里可以切到浅色或跟随 DSH。
- **设置**：「启动时自动打开工作台」现在在插件加载时生效（v5 里不起作用）；顶栏不再有「返回会话」按钮，出口在设置的最后一行。

### 细节

- **格局卡**：命盘页左栏列出引擎检出的全部格局（名称 + 吉 / 中 / 凶），点一条看说明；
  窄档下和时间卡、宫位卡用页签切换。
- **手动检查更新**：设置弹层显示当前版本与「检查更新」；只在点击时经 Host 路由请求 npm registry
  一次，不后台轮询、不记录生辰数据。
- **四柱月柱默认按节气**（八字通行口径），可在生辰表单「更多选项 → 月柱分界」切回「农历月」；
  命宫、星曜、四化与十二宫始终按农历月计算，不受该设置影响。
- **排盘只有一个来源**：工作台引擎（`src/engine-core.js` → `engine-built.js`）是
  **独立实现**，结果与来源产品（作者自己的另一版排盘实现，未公开）逐字段对齐验证（20 个跨世纪 / 立春 / 早晚子时 /
  极端经度 / 男女用例）。排盘只接原始四要素（日期 / 钟表时间 / 性别 / 出生地经度），
  真太阳时校正与时辰索引全在内部完成，**严禁手工排盘**。
- **4 个 agent 工具 + 一段系统提示词**：`ziwei_paipan`（确定性排盘）、`ziwei_check`
  （黄金用例四断言自检）、`ziwei_templates`（紫微师方法论：人设 / 九诀 / 鲲鹏 14 部分 /
  红线 / 交付前自检）、`ziwei_context`（读取面板最近一次交接的盘）。提示词把铁律写进每个
  会话：工具失败必须停手、缺参先追问、报告文末必附免责声明。
- **面板内直接聊**：解读从「一次性输出」升级为多轮对话。走 Host 的 `/ziwei/interpret`
  SSE 通道与 Harness `llm` 服务，**不需要在浏览器里另配 API Key**。速览解读
  （800–1200 字）与鲲鹏报告（完整 14 部分 + 致命主书 + 十二字心法）两种模式。
- **流式收尾有明确语义**：只有收到 `done` 才算写完；命中 `max-tokens`、整体超时、
  连接中断都会保留已生成部分并给「接着写」，不会再把半截正文当完整结果。
- **界面 v6**：按面板实测宽度分窄 / 中 / 宽三档（720 / 1180），命盘页一屏放完、宫格字号随盘面缩放；
  紫微师是侧边面板（宽档并排，中、窄档浮层），完整报告是单独的页面，设置是面板内弹层。
  宽档里紫微师的宽度可以拖、可以一键放大；主区域被挤到不足 720 时自动换成窄档排法。
  区域与视觉规则见 [docs/ui-contract/](docs/ui-contract/README.md)。
- **出生城市**：填城市或县的名字（内置 356 个地级城市和 2831 个县、县级市、区、旗的近似经度）或直接填经度即可做真太阳时校正；
  重名的县区（鼓楼区、朝阳区）会列出是哪几个；只填省名会说明省的范围太大，并列出这个省的城市。
  查不到的名字照收，只记作出生地；不填或查不到都按钟表时间排盘，界面会写明当前按什么校正。
- **真太阳时可选**：校正是每张盘各自的口径，生辰表单里可以选「不校正」（出生城市照常记下）。
  引导问答里直接选时辰（如卯时）的盘按这个时辰排，不校正；填钟点并填了城市的默认校正，确认那一步可以改。
- **夏令时（1986–1991）**：钟点落在这六年夏令时期间的，引导问答和生辰表单默认先减 1 小时再排，
  并写明「钟表几点相当于标准时间几点」，可以关掉。以前排的盘不自动改，中宫会写「夏令时 未校正」。
- **解读记录按命盘保存**：同一生辰再次打开（含重启面板）会恢复这张盘的对话/报告，重启后首页聚焦上次打开或选中的盘；
  最多保留 20 张盘、每条对话 24 条消息。记录只存在浏览器 localStorage，不上传；
  「新对话」把当前对话存进这张盘的历史（每张盘最多 20 条），在「历史对话」里可以切回去接着聊，也可以删除；报告不动。
- **隐私**：生辰与命盘只在本地浏览器 / 本机 Host 路由 / 你配置的模型 provider 之间流转；
  浏览器 localStorage 存偏好、命盘库、上次命盘与按命盘保存的解读记录，**不存 API Key**
  （旧版遗留键会在启动时清理）。

## 隐私与数据

- **排盘在浏览器内完成**（引擎是纯函数），生辰不会因为「排盘」被发到 Host。
- 「解读」会把**命盘文本（含出生四要素）**发给本机 Host 路由，再由 Host 交给
  你配置的模型 provider。插件不额外向第三方上传数据；模型请求的数据路径属 DSH 会话本身。
- 浏览器 localStorage 存：`ziwei-pro.form`（表单）、`ziwei-pro.library`（命盘库）、
  `ziwei-pro.lastChart.v1`（上次命盘）、`ziwei-pro.readings.v2`（按命盘保存的当前对话与报告，
  最多 20 张盘 / 每条对话 24 条消息；旧版的 `ziwei-pro.readings.v1` 读到时迁过来）、
  `ziwei-pro.chats.v1`（按命盘保存的历史对话，每张盘最多 20 条）、`ziwei-pro.autopen`、
  `ziwei-pro.showadj`、`ziwei-pro.sky`（首页 3D 星图开关）、`ziwei-pro.theme`（外观）、`ziwei-pro.model`（选的模型）、`ziwei-pro.aswidth` 和 `ziwei-pro.aswide`（紫微师面板的宽度）、`ziwei-pro.v6`（一次性导入的标记）。
  **不存 API Key**；旧版遗留的 `ziwei-workbench.apikey` 会在初始化时被自动清理。
- 解读记录只在本机浏览器里，不上传；换设备 / 清浏览器数据后不会同步。
- 诊断日志（`host-diag.log` / `interpret-diag.log`，在 `~/.dsh/logs/ziwei-workbench/`）只记录模型、档位、预算、
  结束原因、耗时与 token 用量，不含生辰原文；`ZIWEI_DIAG=0` 关闭；两者都不会进 npm 包。
- 详细威胁边界见 [SECURITY.md](SECURITY.md)。

## 合规与免责

- 报告与速览都强制带免责声明：
  > 本内容基于中华传统文化（紫微斗数）体系生成，非现代科学结论，仅供参考。
  > 涉及医疗 / 法律 / 投资 / 婚姻等具体决策，请咨询相关专业人士。
- 红线写进人设：不预测寿命/死亡/重大疾病；不写「必会/一定/100%」；不替命主决断；
  不写宿命语；财帛宫禁单边断。
- 生辰与个人信息只用于本次排盘解读，不向第三方披露；不承诺「不存储」「阅后即焚」
  这类无法证明的说法。
- 本项目是**非官方**社区插件，与 DeepSeek / DSH 官方无隶属关系；不使用官方 logo。

## 兼容性

| 项 | 范围 / 验证情况 |
| --- | --- |
| DSH | `engines.dsh`：`>=0.2.1-rc.5 <0.5.0`（以 `package.json` 当前值为准）；发布前在 0.2.1-rc.5、0.3.0-rc.5、0.4.0-rc.1 的真实宿主里各跑一遍 `scripts/host-smoke.mjs` |
| Node.js | `>= 22`（CI 覆盖 22 / 24；本机验证用 Node 24） |
| 平台 | Web 前端（macOS / Windows / Linux 的 DSH 桌面端共用同一套 Web UI）；CI 跑三平台 |
| DSH 稳定性 | DSH 是 **developer preview**，会有破坏性变更；本插件声明的是**声明式**兼容范围，升级后请跑一遍验证 |

> 兼容性判断只看 `engines.dsh`（DSH 0.2.1-alpha.3 起，有该字段时不再看
> `@deepseek-ai/dsh*` 的 peer 范围）。范围之外的版本宿主会跳过加载，提示「此插件仅支持 DSH …」；
> 等插件适配并更新后重启 DSH 即可。

## 许可证与第三方声明

- 本项目以 **MIT** 许可证发布，见 [LICENSE](LICENSE)。
- 数据表 `lunarInfo` / `lTermInfo`（各 201 项）来自 **solarlunar 3.1.0（ISC，
  Copyright (c) 2015, yize）**，经 vendored 到 `src/lunar-data.js` 并在构建时注入产物；
  ISC 要求的版权声明与许可全文见 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
- 排盘算法与 iztro（MIT）、lunar-lite（MIT）做过逐字段对照验证，但**未复制其代码**；
  说明与来源链接同样在 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
- 首页 3D 星图用 **Three.js r128（MIT）**：原样放在 `vendor/three-r128.min.js`（构建时核对 SHA-384），
  拼进 `client.js`；许可全文同样在 [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md)。
- 未打包任何字体；图标是为本项目制作的几何图形（AI 辅助生成），没有用第三方素材。

## 联系作者

- 功能问题、安装问题、使用反馈：优先开 [GitHub Issue](https://github.com/NeoJubao/dsh-ziwei/issues)。
- 安全漏洞：请走 [SECURITY.md](SECURITY.md) 的 GitHub 私密报告渠道，**不要开公开 issue**。
- 其他联系（合作 / 授权 / 媒体）：微信 `neo2025new`；邮箱 `neo2025new@gmail.com`
  （均为公开联系方式，可能被爬虫抓取；请勿发送生辰等个人数据）。

## 贡献 / 安全 / 版本

- 贡献前读 [CONTRIBUTING.md](CONTRIBUTING.md)：构建命令、`ZIWEI_ALLOW_SKIP` 语义、
  **UI 改动必须亲眼看的验收要求**、提交规范与范围约束。
- 安全问题请走 [SECURITY.md](SECURITY.md) 的私密报告渠道，不要开公开 issue。
- 每一版改了什么、验证到哪一步，见 [CHANGELOG.md](CHANGELOG.md)（Keep a Changelog 格式）和 [GitHub Releases](https://github.com/NeoJubao/dsh-ziwei/releases)。
- v6 之前的界面（v2–v3.3）每一版怎么改的，见 [docs/design/ui-history.md](docs/design/ui-history.md)。
- 发布流程、npm OIDC、插件索引见 [docs/PUBLISHING.md](docs/PUBLISHING.md)。

## 开发

下面写给要改代码的人。贡献规则见 [CONTRIBUTING.md](CONTRIBUTING.md)，给 AI 协作者的规则见 [CLAUDE.md](CLAUDE.md)。

### 本地构建与包名

> **仓库内包名是 `@local/ziwei-workbench`（`private: true`）**，这是本机 `link:` 安装的
> 前提。对外发布名由 `scripts/release-pack.mjs` 在 `dist/` 副本里改写（见
> [docs/PUBLISHING.md](docs/PUBLISHING.md)），仓库里的名字不会被改。
>
> **构建前置**：改 `src/` 后先 `node build.mjs`；`npm pack` 之前也必须先构建，
> 否则打进去的是旧产物。构建所需数据表已 vendored 进仓库（`src/lunar-data.js`），
> 干净 clone 上不依赖任何外部目录。

### 架构

Host 半 / Client 半 / 构建链 / 三条数据流 / 依赖边界 / 自检地图，见
**[docs/ARCHITECTURE.md](docs/ARCHITECTURE.md)**。一句话版本：

```text
index.js（Host：4 工具 + 系统提示词 + 4 条路由 + vm 沙箱加载引擎）
        ↕ 同源 fetch（SSE / JSON）
client.js（浏览器：懒加载内核 + 排盘引擎 + 紫微师内核 + 3D 星图 + React 面板）
```

关键约束：插件以 `link:` 装进 profile，运行时**不能 import `@deepseek-ai/*` 包**；
Host 半必需注入只有 `tools` / `systemPrompt`，`webServer` / `llm` 走 `ctx.inject`
按需等待，其余服务一律 `ctx.get(...)` 取（缺失时降级）。

### 验证

```bash
# 全量自检：9 组（内核与 host / 导出 / 路由 / 工具 / 差分 / SSE / 打包 / 界面约定 / v6 界面）
node build.mjs
node verify/all.mjs

# npm 包内容自检（运行时必需文件是否都在包里、日志是否意外打包）
node verify/pack.mjs
```

| 组 | 脚本 | 查什么 |
| --- | --- | --- |
| 1 | `verify/verify.mjs` | 引擎契约、黄金用例四断言、host 注册与执行、客户端 bundle 可求值、**构建产物新鲜度**（与 `build.mjs` 重拼结果逐字节一致）、面板默认口径、darwin chrome 避让与「返回会话」出口 |
| 2 | `verify/exports.mjs` | 宿主入口导出契约（`name` / `inject` / `apply`）；确认 `webServer`/`llm` 走后 `ctx.inject` 而不是硬依赖 |
| 3 | `verify/routes-auth.mjs` | 路由方法白名单、webServer 传入的 Peer（DSH 0.3）或 `requestRejection` + `admit`（0.2）、owner-only Peer、JSON Content-Type 守卫 |
| 4 | `verify/verify-tools.mjs` | 用**真实** `dsh-tools` 运行时校验 4 个工具真的注册、schema 合法、缺参拒绝；用本机最新的那份 DSH，并打印版本 |
| 5 | `verify/diff-runner.mjs` | 20 个用例逐字段差分。**两种模式**：有来源产品 runner 时用 runner；没有时用随仓库提交的 fixture（`verify/fixtures/paipan-reference.json`） |
| 6 | `verify/sse-hang.mjs` | SSE 对无视 abort 的挂起流必须超时解锁、`max-tokens` 不得伪装成 `done`、断连语义 |
| 7 | `verify/pack.mjs` | `npm pack --dry-run` 打包完整性（`engine-built.js` / `src/ziwei-core.js` 等必需文件、日志不进包） |
| 8 | `verify/ui-contract.mjs` | 界面契约的可机械化检查（区域 / token / 可访问性），包装 `scripts/audit-ui.mjs` |
| 9 | `verify/ui-v6.mjs` | v6 界面：在内存里重拼 `client.js` 并核对与磁盘上的一致，再跑 `verify/ui-v6-*.mjs`（store、各视图、报告、存储、可访问性） |

退出码约定：

| 退出码 | 含义 |
| --- | --- |
| 0 | 全部断言通过 |
| 1 | 有断言失败，**或**环境依赖缺失（例如真实 `dsh-tools` 不在、runner 与 fixture 都缺失）。环境缺失默认算失败，避免「一致性保证」无声消失 |
| 3 | 子脚本被**显式跳过**（仅在 `ZIWEI_ALLOW_SKIP=1` 时）。`all.mjs` 标 ⚠️「已跳过，未验证」，不标绿、不算通过 |

> **差分测试说明**：仓库随附 `verify/fixtures/paipan-reference.json`（某次从来源产品
> runner 捕获的 20 用例期望输出），所以公开 CI **不需要**来源产品也能守住逐字段一致。
> 维护者本机有 runner（`ZIWEI_RUNNER` 可指定）时会自动优先用 runner；重捕 fixture 用
> `node verify/diff-runner.mjs --write-fixture`。
>
> `verify-tools.mjs` 需要本机安装的 DSH（真实 `dsh-tools`）。在没有 DSH 的机器/CI 上，
> 用 `ZIWEI_ALLOW_SKIP=1` 会让它按退出码 3 跳过并明确标记「已跳过，未验证」。
> 本机用命令行装了几份 DSH 时取版本最新的一份（桌面端 App 自带的那份读不到）；要换一份，用 `DSH_NODE_MODULES` 指过去。

**真实宿主冒烟**（不在 `all.mjs` 里，要先有一份 DSH，PATH 上要有 pnpm）：上面的自检大多用桩，宿主改了接口它们照样全绿。
改 Host 半、改 `engines.dsh`、DSH 出新版时跑这个：

```bash
node scripts/host-smoke.mjs --install 0.4.0-rc.1   # 从 npm 装一份到临时目录再测；也可以写 next
node scripts/host-smoke.mjs --dsh <DSH 的安装目录>  # 用已经装好的
```

它用临时的 `DSH_HOME` 和本机假模型启动真的 `dsh web`，检查装载、4 个工具、五条路由、工作区目录和一次流式回答，不碰 `~/.dsh`。
`.github/workflows/dsh-next.yml` 每周对 npm 的 `next` 版本跑一次。

### 排盘口径（与来源产品对齐）

「来源产品」是作者自己的另一版排盘实现（独立版 `run-paipan.js`，未公开）。仓库里的 `verify/fixtures/paipan-reference.json`
是从它捕获的 20 个用例的期望输出，公开 CI 用这份 fixture 逐字段比对。

- **晚子时（校正后 23:00–23:59）按当日不换日**（`dayDivide: 'current'`），与来源产品
  runner 一致。工作台早期默认「按次日」，同一生辰会排出两张不同的盘——约 1/13 的出生
  时间落在 23 点段，所以这个默认值很关键。面板里仍可手动切「按次日」；会话里的
  `ziwei_paipan` 也接受 `dayDivide: 'forward'`。
- **主星庙旺表已逐格对齐**（曾有三格不同：太阳 / 太阴 / 七杀在酉）。
- 时辰索引：工作台把晚子时记为 `12`、早子时记为 `0`（来源产品两者都是 `0`）。
  `dayDivide=current` 下两者排出的盘完全相同，只是索引表示不同。
- **时辰标签**：面板与 `ziwei_paipan` 区分「早子时 / 晚子时」，来源产品一律显示「子时」。
  命盘相同、标签更精确；两边对照时会看到这个差异。
- **时间换算的顺序**：钟表时间 → 夏令时 → 真太阳时 → 时辰。夏令时只在这张盘带 `settings.dst === true`、
  而且钟点落在 1986–1991 年的夏令时区间里时才减 60 分钟（零点段退到前一天）；区间和 Node 自带的
  `Asia/Shanghai` 时区数据逐小时对过（`verify/engine-dst.mjs`）。不带这个设置时引擎的输出不变，
  差分用例不受影响。港澳台、1949 年以前的夏令时和境外时区没有处理。
- **出生地的经度**精确到 0.1°（约 0.4 分钟）。地级 356 城之外另有 2831 个县级单位：大的地级市里，
  县和市区能差出好几度（敦煌 94.7°、所属的酒泉 98.5°，差约 15 分钟），落在时辰交界附近会换时辰。
  给的是时辰、或者查不到经度的出生地只作记录，不校正。
- 差分的一行归一化只作用于「时辰索引」这一项；十二宫主星/庙旺/辅星/杂曜/四化、五行局、
  命宫身宫、命主身主、农历、干支、生肖都是**独立逐字段比对**，安星日一错必然暴露
  （把口径退回换日派会立刻报 16/20）。

### 踩过的坑（改代码前先看）

1. **插件不能 `import '@deepseek-ai/*'`。** 它是以 `link:` 装进 profile 的，运行时解析不到
   那些包。所有服务一律 `ctx.get(...)` 取；工具定义手工构造 `ToolDefinition`，消息也按
   契约手工组装。
2. **`output.schema.type` 只能用 `object/array/string/number/integer/boolean/null`——没有 `json`。**
   `tools.register()` 会调 `assertSupportedJsonSchema`，非法直接抛错；而外层 `try/catch`
   只打一行 warn，**表现是工具静默全部不注册**。
   （`{type:json}` 是 `defineTool` DSL 的写法，手工构造时不能这么写。）
   防回归：`verify-tools.mjs` 用真实 `dsh-tools` 校验器把关。
3. **手工构造 `ToolDefinition` 会绕过 `defineTool` 的参数校验。** 声明的 `required` 形同虚设，
   所以插件必须自己校验入参。最危险的是 `gender`：缺失时静默按男命排盘会让女性用户的
   **十二宫大限整体反向**。现在 `gender` 缺失或非法一律拒绝排盘。
4. **缺出生时间同样拒绝排盘**，不默认取 0 点——否则会静默算出一个错误的命盘。
5. **`sessionController` 是进程级共享的**，不是每会话一份——`ziwei_context` 读到的是最近
   一次交接的盘。（2026-12-08 起「在新会话里继续」已去掉，插件不再用 `sessionController`；
   `ziwei_context` 读的是本进程里最近一次 `ziwei_paipan` 排的盘，同样是进程级共享。）
6. **`/ziwei/interpret` 的预算、超时与「截断」语义**（2026-10-19 修）：
   - **输出预算**：brief 8192 / report 32768，再按模型 `defaultMaxTokens` 封顶。
     旧版 brief 钉死 `maxTokens=2048`：适配器默认开 thinking，思考 token 与正文共用同一份
     `max_tokens`，正文写到一半就撞 `max-tokens`——这正是「输出一半就中断」的根因。
   - **结束原因必须逐个判**：`stop` → `done`；`max-tokens` → `event: error`
     （`kind:"max-tokens"`、`canContinue:true`、保留前文）；流结束却没给 `finish` 帧 →
     `kind:"stream-closed"`。旧版只认 `error`/`aborted`，`max-tokens` 落进 `done` 分支，
     面板于是把半截正文当完整结果保存下来。
   - **通道先建**：请求一开始就发 `start` 帧并 flush，思考阶段几十秒没有 delta 也有
     `: ping` 心跳（15s）；`reasoning-delta` 会节流转成 `thinking` 事件。
   - **整体超时**：brief 240s / report 600s；超时必须与 `iterator.next()` 做**竞态**
     （`Promise.race`），只检查 `signal.aborted` 是不够的——上游若不响应 abort，`await`
     会永远挂着，超时分支和 `finally` 都不会执行，面板就永久停在「解读中」。
   - **收尾顺序**：必须先 `res.end()`，再 fire-and-forget 关掉迭代器。若写成
     `await iterator.return()`，它会排队在那个被 `Promise.race` 丢弃、永不 settle 的
     `next()` 之后，于是 `res.end()` 永不执行、连接泄漏（`sse-hang.mjs` 里有真实
     async generator 用例专门盯这个）。
   - **客户端判定**：只有收到 `event: done` 才算写完；`done` 带全文，以它为准。读完流却
     没见过 `done`/`error` → 显示「连接中断，内容可能不完整」。截断 / 超时 / 断连 /
     用户点「停止」都保留已生成部分，错误条上给「接着写」按钮（把半截正文作为
     assistant 历史回传，追加「接着写、别重复」）。
   - **诊断**：每次解读往 `~/.dsh/logs/ziwei-workbench/interpret-diag.log` 写一行（模型、档位、预算、结束原因、用时、
     token 用量），最多 512KB 后自动重写；`ZIWEI_DIAG=0` 关闭。复现「输出一半」时先看
     这一行，`finish=max-tokens` 与 `timedOut=true` 一眼可分。
7. **交接后的界面跳转是尽力而为**：新会话可能还没同步进客户端目录，所以 `openSession`
   会重试，始终失败会明确提示去侧栏打开，不会假装成功。（这个功能 2026-12-08 起已去掉，留作记录。）
8. **客户端必须 lazy-CJS**：官方 `ui-plugin` 契约要求 module-body 副作用在 materialization
   时发生。`client.js` 加载期只注册 `__ModuleLoader__` factory，引擎在 UI factory 首次
   物化时才求值；否则加载即执行 226KB 引擎、提前写 `window` 全局。
9. **面板是主面板，不是弹窗**：浮层用面板内绝对定位（`.zp-root` 外壳，浮层在 `.zp-shell` 里），
   不按视口坐标算位置；`isolation: isolate` 把内部 z-index 收进自身，避免盖住 frame 的
   `shell.leading`（macOS 折叠侧栏后的退出控件）。darwin 还要按
   `--dsh-frame-top-clearance` / `--dsh-frame-leading-clearance` / `--dsh-frame-overlay-top`
   避让窗口 chrome。
10. **别让「入口」自己开工**：v3.2 曾在每张盘首次打开解读抽屉时自动发起一次速览，
    用户点开只想先看看盘，生成却已经跑起来（还消耗一次模型调用）。现在打开紫微师面板只把命盘
    带进空态，动手的是用户点的那颗按钮；凡是「点了就会花钱/等几十秒」的动作，都别挂在
    打开浮层、切换页签、启动自动打开这类入口上。
11. **DSH 0.3 起，路由 handler 要用 webServer 传进来的 Peer，不能再调 `connection.admit`**（2026-12-14 修）：
    0.3 的 webServer 会先按路由的 `auth`（默认 `required`）检查来源、验证凭据，再调用 `handler(req, res, peer)`；
    `connection.requestRejection` 已经删掉。在插件自己的 Context 里调 `connection.admit(req)` 会抛
    `cannot get property "connection.authentication" without inject`，旧守卫把它当成 403，于是桌面端一升级，
    面板里每条消息都报「来源不可信」。现在的守卫是：收到 Peer 时只核对它是 owner；没有 Peer（0.2）时
    还走原来的 `requestRejection` + `admit`。见 `docs/specs/2026-12-14_dsh-03-route-peer.md`。
12. **Host 里不许同步写文件，诊断日志也不行**（2026-12-14 修）：以 `link:` 装载时插件目录就是仓库；仓库在
    iCloud 同步的 `~/Documents` 里，开着「优化存储」时文件会被换成云端占位。Host 用 `appendFileSync` 写被换出的
    `interpret-diag.log`，停在同步 `open()` 上等下载，整个 DSH Host 卡死（面板每次都是 Failed to fetch）。
    现在两个诊断日志写在 `~/.dsh/logs/ziwei-workbench/`，经一条异步队列写入，谁都不等它；`verify/diag-log.mjs`
    检查源码里没有 `appendFileSync` / `writeFileSync`。认这种卡死：不带凭据请求 Host 端口不回 401；
    `sample <pid>` 停在 `__open`。见 `docs/specs/2026-12-14_diag-log-off-main-thread.md`。
13. **DSH 会自己升级，`engines.dsh` 不含新版本时整个插件不加载**（2026-12-27）：宿主用 `semver.satisfies` 比较，预发布版本也算，
    所以 `<0.3.0` 放得进 0.3.0-rc.1，放不进 0.4.0-rc.1。上限只写到真实宿主里跑过的那一版，靠每周的冒烟提前发现，
    不要为了省事写成 `<1.0.0`：0.3 改了路由鉴权，0.4 删了 `Workspace.path`（目录改由默认环境给出）。
14. **自检说「真实」的时候，要看清是哪一版**（2026-12-27）：`verify-tools.mjs` 以前先找到哪份 DSH 就用哪份，桌面端已经是 0.4，
    它测的还是本机留着的 0.2.2；换成 0.3 以上又会悄悄退回桩，总计照样是绿的。
15. **面板之外的组件不能用 `store.subscribe`**（2026-12-27）：store 用「有没有人订阅」判断面板在不在前台，提示条据此计时。
    侧栏标记一直挂着，用的是 `store.watch`；它也不能用 `useStore`，那会在面板打开之前就建 store、读本机记录。

### 目录结构

```text
ziwei-workbench/
├── index.js              Host 半：4 工具 + 系统提示词 + 5 条路由（webServer 的 Peer 或 requestRejection + owner-only）
├── client.js             构建产物：懒加载内核包装 + 引擎 + 紫微师内核 + 3D 星图 + 面板 UI
├── engine-built.js       构建产物：仅排盘引擎（Node/host 沙箱与测试用）
├── build.mjs             构建脚本（注入 vendored 数据表、拼接 src/ui/ 与 3D 星图，生成上面两个产物）
├── cordis.patch.yml      bundle 层声明（name 必须等于包名）
├── package.json          DSH 插件清单（dsh.bundle / dsh.client / engines / exports / files）
├── icon.svg              插件图标
├── locale/{en,zh}.json   Plugins 页显示名、描述和介绍文档的位置（meta.title / meta.description / meta.detail）
├── src/
│   ├── engine-core.js    排盘引擎（纯函数，数据表占位符由构建注入）
│   ├── lunar-data.js     vendored 农历/节气数据表（ISC，见 THIRD_PARTY_NOTICES.md）
│   ├── ziwei-core.js     紫微师内核（人设 / 归一化 / 黄金用例 / 请求组装）
│   ├── sky.js            首页 3D 星图（用 Three.js）
│   └── ui/               浏览器面板：NN-*.js 按文件名拼接，css/ 与 i18n/ 在构建时注入
├── vendor/               three-r128.min.js（Three.js r128，MIT，原样）
├── verify/               9 组自检（all.mjs 聚合）；fixtures/ 为差分、运限与本机存储用例的期望值
├── scripts/              release-pack.mjs（发布副本）、vendor-lunar-data.mjs（重生成数据表）、
│                         build-county-table.mjs（重生成县级经度表，原始数据不入库）、host-smoke.mjs（真实宿主冒烟）
├── docs/                 INSTALL / PUBLISHING / ARCHITECTURE / ui-contract / design / assets
│   ├── detail.{zh,en}.md 插件页「概述」里的介绍（随包分发，不放图片：包里不带截图）
│   └── specs/ plans/ adr/ runbooks/ retros/   需求、计划、决策、操作手册、复盘（各目录 README 写了命名规则）
├── .github/              CI、每周的 DSH next 冒烟、release（默认不执行）、Issue / PR 模板
├── .claude/              Claude Code 项目级权限规则（settings.json）
├── CLAUDE.md / REVIEW.md 给 AI 协作者的一页规则 / 给 AI 审查者的风险分级
├── LICENSE / THIRD_PARTY_NOTICES.md / CHANGELOG.md / CONTRIBUTING.md / SECURITY.md / CODE_OF_CONDUCT.md
└── audit/                本机审计底稿（.gitignore，不入公开仓库、不随包分发）
```
