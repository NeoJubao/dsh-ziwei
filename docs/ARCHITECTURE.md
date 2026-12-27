# 架构 / Architecture

本文说明紫微斗数工作台（DSH 插件）的构成、构建链与数据流。目标是让第一次读代码的人
在半小时内知道「哪个文件负责什么、改动会影响到哪里」。

- 形态：**单包 DSH 插件**（不是 monorepo）。仓库根目录即 npm 包根目录。
- 两个半区：Host 半（Node，跑在 DSH Host 进程里）与 Client 半（浏览器，跑在 DSH Web 前端里）。
- 构建产物**提交进仓库**：`client.js` 与 `engine-built.js` 由 `node build.mjs` 生成。

```text
┌──────────────────────────── DSH Host 进程 ────────────────────────────┐
│  index.js（Host 半）                                                  │
│    ├─ 4 个工具：ziwei_paipan / ziwei_check / ziwei_templates /         │
│    │            ziwei_context        （tools.register）                │
│    ├─ 系统提示词铁律                  （systemPrompt.section）          │
│    ├─ /ziwei/interpret   SSE 解读     ┐                               │
│    ├─ /ziwei/context     存盘上下文   ├─ ctx.inject(['webServer','llm'])│
│    ├─ /ziwei/models      模型列表     │  按需注册（可选服务）           │
│    ├─ /ziwei/version     检查更新     │                               │
│    └─ /ziwei/workspace   诊断         ┘                               │
│         │                                                             │
│         └─ node:vm 沙箱加载 engine-built.js + src/ziwei-core.js        │
└───────────────────────────────┬───────────────────────────────────────┘
                                │ 浏览器 fetch（同源本地路由）
┌───────────────────────────────┴───────────────────────────────────────┐
│  client.js（Client 半，__ModuleLoader__ 懒加载 factory）               │
│    ├─ 排盘引擎 ZWEngine（纯函数，无 DOM）                              │
│    ├─ 紫微师内核 ZWCore（人设/提示词/请求组装/黄金用例）                │
│    ├─ 3D 星图（Three.js r128 + src/sky.js，首页第一次可见时才执行）     │
│    └─ 面板 UI（React，注册到 sidebar.panellist）                       │
│         首页星图 · 引导问答 · 命盘页 · 紫微师面板 · 报告页 · 设置弹层   │
└───────────────────────────────────────────────────────────────────────┘
```

## 1. 包清单（`package.json` → DSH）

| 字段 | 值（本仓库） | 含义 |
| --- | --- | --- |
| `name` | `@local/ziwei-workbench` | **本机 link 安装用**。对外发布名由 `scripts/release-pack.mjs` 在 `dist/` 副本里改写，仓库内的名字不动 |
| `private` | `true` | 防止误发布；发布副本里由脚本改成 `false` |
| `type` | `module` | ESM |
| `exports` | `.` / `./client` / `./package.json` / `./locale/*.json` | Host 入口、浏览器入口、locale |
| `icon` | `./icon.svg` | Plugins 页与插件索引的图标来源 |
| `dsh.manifestVersion` | `1` | manifest 格式版本，与 npm 版本无关 |
| `dsh.bundle.patch` | `./cordis.patch.yml` | bundle 层声明；patch 里的 `name` 必须等于包名 |
| `dsh.client` | `platform: web`, `immediately: true`, `inject: [layout, sidebar]` | 浏览器半区的加载声明与 UI 依赖 |
| `engines` | `node >=22`, `dsh >=0.2.1-rc.5 <0.5.0` | 运行兼容声明（以 `package.json` 当前值为准） |

`cordis.patch.yml` 把插件作为一个 bundle 层插入：

```yaml
- insert:
    - id: ziwei-workbench
      name: '@local/ziwei-workbench'
      config: {}
```

## 2. Host 半（`index.js`）

### 2.1 依赖边界（重要）

插件以 `link:` 装进 profile，运行时**不能 `import` `@deepseek-ai/*`**。因此：

- **必需服务只有两个**：`inject = ['tools', 'systemPrompt']`。宿主会等它们就绪再 `apply()`。
- **可选服务一律 `ctx.get(...)`**：`agentDefaultModel` / `workspaceRegistry`
  不存在时做降级或明确报错，绝不放进 `inject`（否则整个插件永远不 apply）。
- **面板路由的服务走 `ctx.inject(['webServer', 'llm'], onRoutes)` 按需等待**：
  没有这两个服务的 profile 仍能正常注册 4 个排盘工具，只是没有面板解读通道。
- 工具定义手工构造（不 import `defineTool`），所以必须自己校验入参；schema 类型只能是
  `object/array/string/number/integer/boolean/null`（没有 `json`）。

### 2.2 注册内容

| 注册项 | 说明 |
| --- | --- |
| `ziwei_paipan` | 确定性排盘。只接原始四要素（日期 / 钟表时间 / 性别 / 经度），真太阳时校正与时辰索引在内部完成。可选的 `dst: true` 按 1986–1991 年的夏令时先减 1 小时（2026-12-08 起；不传时输出不变） |
| `ziwei_check` | 黄金用例四断言自检（工具损坏时必须停手，不带着坏工具出报告） |
| `ziwei_templates` | 紫微师方法论（人设 / 九诀 / 鲲鹏 14 部分 / 红线 / 交付前自检） |
| `ziwei_context` | 读取最近一次排好的命盘（进程级 `lastContext`：会话里 `ziwei_paipan` 排的，或 `/ziwei/context` 写进来的） |
| 系统提示词 | 排盘唯一来源、只传原始四要素、缺参追问、报告前取模板、文末免责声明 |

### 2.3 路由

| 路径 | 方法 | 作用 | 依赖 |
| --- | --- | --- | --- |
| `/ziwei/interpret` | POST（SSE） | 面板内解读：拼请求 → `llm` 服务流式输出 → `start/delta/thinking/done/error` 事件。请求体可以带 `model: { provider, model }` 指定模型，不带就用 DSH 的默认模型。模型正常结束但正文为空时在同一个请求里自动再问一次（发一个 `retry` 事件，最多一次） | `webServer`, `llm` |
| `/ziwei/models` | GET | 面板的模型选择：已接入的提供方、它们公布的模型、DSH 当前的默认模型。只读，不发模型请求 | `webServer`, `llm` |
| `/ziwei/version` | GET | 手动检查更新：只在用户点击时请求一次 npm registry | `webServer` |
| `/ziwei/context` | POST (JSON) | 把命盘文本存进进程内 `lastContext`，供 `ziwei_context` 取用。v6 面板没有调用它的入口 | `webServer` |
| `/ziwei/workspace` | GET | 排查用：返回当前工作区目标。目录在 DSH 0.2 / 0.3 取 `Workspace.path`，0.4 起取默认环境的主目录；取不到时是空串 | `webServer` |

鉴权/守卫（所有路由共用）：

1. 方法白名单 + POST 的 `Content-Type: application/json` 校验；
2. 来源检查和凭据验证分宿主版本：
   - **DSH 0.3 起**：webServer 按路由的 `auth`（默认 `required`）先做 Host/Origin 校验和凭据验证，再把选中的 Peer
     作为第三个参数传给 handler。守卫直接用这个 Peer，**不再重复准入**（官方口径；在插件 Context 里调
     `connection.admit` 会因为没有 inject `connection.authentication` 而抛错）；
   - **DSH 0.2**：handler 只拿到 `(req, res)`。`connection.requestRejection(req)` 复用宿主的 Host/Origin 校验与浏览器认证，
     `connection.admit(req)` 返回 Peer；
   - 没有 connection 服务时，退到 loopback 的 Host/Origin/`sec-fetch-site` 最小校验；
3. Peer **只接受 `owner`**（与 `/api` 精确 Fetch 路由同口径），
   防止 remote-access / 非 owner Peer 借道消耗 LLM 或让 Host 建会话。

### 2.4 沙箱与资源清理

- `index.js` 用 `node:vm` 加载 `engine-built.js` 与 `src/ziwei-core.js`，拿到 `ZWEngine` / `ZWCore`。
  Host 与浏览器跑的是**同一份**引擎和同一份人设，不会两边走样。
- 所有注册都通过 `ctx.effect(() => disposers)` 在卸载时清理。
- 诊断日志：`host-diag.log`（装载过程）、`interpret-diag.log`（每次解读一行），都在 `~/.dsh/logs/ziwei-workbench/`
  （`ZIWEI_LOG_DIR` 可改），各自 512KB 轮转；`ZIWEI_DIAG=0` 可关闭。两者都不进 npm 包。
  写入走一条异步队列，不等结果、失败只 warn：Host 里不做同步文件写（插件目录可能在 iCloud 里被换出，
  同步写会把 Host 主线程卡死，见 `docs/specs/2026-12-14_diag-log-off-main-thread.md`）。

## 3. Client 半（`client.js`）

`client.js` 是拼接产物，结构固定为：

```text
懒加载内核包装（__ziweiBootstrapKernel，定义但不执行）
  + engine-built.js（排盘引擎，挂 window.ZWEngine）
  + src/ziwei-core.js（紫微师内核，挂 window.ZWCore）
  + 3D 星图（__ziweiBootstrapSky，定义但不执行：vendor/three-r128.min.js + src/sky.js）
  + src/ui/ 拼接（React 面板，window.__ModuleLoader__.load({ id, factory })）
```

- **lazy-CJS 契约**：脚本加载期只调用 `__ModuleLoader__.load(...)` 注册 factory；
  引擎/内核在 factory 首次物化（materialization）时才求值。因此 `client.js` 加载时不写
  `window.ZWEngine`、不执行 226KB 引擎代码。`verify/verify.mjs` 有静态断言防回退。
  Three.js（约 600KB）和 3D 场景更晚：首页第一次可见、且设置里开着「首页 3D 星图」时才执行，
  用局部的 `module` / `exports` 接住 Three.js 的导出，不产生 `window.THREE`。
- `id` 必须等于**解析后的包名**：DSH 用包名标识浏览器模块。发布改名时
  `scripts/release-pack.mjs` 会同步改写这个 id（以及 `cordis.patch.yml` 的 `name`）。
- UI 只 `require('react')`（平台基线模块），不 `import` 任何 `@deepseek-ai/*` 客户端包。
- 面板入口：`ctx.slots.inject('sidebar.panellist', ...)` 注册「紫微斗数」，图标按宿主给的 `size` 画。
- 侧栏行尾：`ctx.slots.inject('sidebar.panellist.trailing', ...)` 注册报告进度（`SidebarMark`）。这个槽位 DSH 0.3 起才有，
  没有时回调不会被调用。它在面板之外一直挂着：等 `ZWSTORE.onDefaultStore` 通知、用 `store.watch` 收变化，
  不创建 store，也不算「面板在前台」。报告的结局记在 `session.reportMark`（只在内存里），由面板（`ProApp`）在前台时清掉。
- 紫微师面板的宽度（ADR-0006）：宽档里和主区域并排，宽度是 CSS 变量 `--zp-as-w`，默认随面板变（30%，360–560），
  左边缘可以拖，头部可以一键放大到 56%。根节点另有 `data-main`：主区域（顶栏、命盘页、报告页）自己的档位，
  被面板挤窄时换成窄档排法。算法只有一处，`src/ui/20-util.js` 的 `asLayoutOf`；约定在 `docs/ui-contract/layout.md`。
- 出生地：`src/ui/20-util.js` 的 `CITY_TABLE`（356 城：4 个直辖市、333 个地级单位、省直辖市、港澳和台湾六市）加 `src/ui/19-counties.js` 的
  `COUNTY_TABLE`（2831 个县级单位的经度，0.1°）。后者是生成的文件，不手改：由 `scripts/build-county-table.mjs`
  从民政部区划表、Wikidata 和 GeoNames 的原始文件生成（原始文件不入库，来源见 `THIRD_PARTY_NOTICES.md` §6、§7）。
  `parseBirthplace` 认省、市、县的各种写法，重名的县返回候选；`citySuggest` 给输入框出候选。
  查不到的名字只作出生地记录、不校正，不拦人。
- 报告导出（`src/ui/30-report.js` 的 `buildReportHtml`，自带样式、不依赖外部资源的单个 HTML）有两条路：
  「下载网页版」用临时 `<a download>` + blob 链接存成 `.html`（宿主不让 `window.open` 或整页跳到 blob）；
  「存为 PDF」把同一份文件（不带屏幕用的内联脚本）放进报告目录卡片里一个看不见的 iframe
  （`sandbox="allow-same-origin allow-modals"`），调它的 `print()`，用户在系统打印窗口里选「存储为 PDF」。
  PDF 由 Chromium 的打印引擎生成，字形子集嵌进文件、带 ToUnicode，所以中文不乱码、能复制；
  版式就是导出文件的 `PRINT_CSS`（A4、封面满版、命盘一页、一律浅色）。为什么不在插件里自己生成 PDF，
  见 `docs/specs/2026-12-10_report-pdf-download.md` §4.1。
- 退出：`ctx.layout.selectPanel(null)` 返回会话。面板不替用户新建或切换 DSH 会话
  （`inject` 里的 `uiWorkspace` 是历史遗留，没有调用）。
- 主题：颜色只走 `--dsw-alias-*` token；星曜/四化等内容色集中在插件级 `--zp-*` 变量。
  darwin 桌面端避让窗口 chrome：`--dsh-frame-top-clearance` / `--dsh-frame-leading-clearance` /
  `--dsh-frame-overlay-top`（均带 `0px` 兜底），并用 `isolation: isolate` 把内部 z-index 收进
  面板自身上下文，避免盖住 frame 的 `shell.leading` 退出控件。
- **浏览器 localStorage 存偏好、命盘库与解读记录**：`ziwei-pro.form`（表单）、
  `ziwei-pro.library`（命盘库）、`ziwei-pro.lastChart.v1`（上次命盘）、
  `ziwei-pro.readings.v2`（按命盘保存的当前对话/报告，最多 20 张盘；旧版 `ziwei-pro.readings.v1` 读到时迁过来）、
  `ziwei-pro.chats.v1`（按命盘保存的历史对话，每张盘最多 20 条；2026-11-24 新增）、
  `ziwei-pro.autopen`、`ziwei-pro.showadj`、`ziwei-pro.sky`（首页 3D 星图）、`ziwei-pro.v6`（一次性导入的标记）。
  均只在本机浏览器，不上传。键和记录结构沿用 v5；v6 新增了 `sky`、`v6`、`theme`、`model` 和 `chats.v1`，
  2026-12-08 新增 `aswidth`、`aswide`（紫微师面板拖出来的宽度、是否放大；清除本机记录时不删）。
  命盘库条目在不做真太阳时校正时多一个 `settings.trueSolar: false`；钟点落在 1986–1991 年夏令时区间里的条目
  多一个 `settings.dst`（`true` 按夏令时校正，`false` 用户关掉；没有这个字段是之前排的盘，不校正）。
  按夏令时校正的盘，命盘 key 末尾多一段 `|dst`，别的盘的 key 不变。
  **不存 API Key**；旧版本遗留的 `ziwei-workbench.apikey` 会在初始化时被清理。

## 4. 构建链（`build.mjs`）

```bash
node build.mjs
```

1. 读取 vendored 数据表 `src/lunar-data.js`（`LUNAR_INFO` / `LTERM_INFO`，各 201 项，
   由 `scripts/vendor-lunar-data.mjs` 从 `solarlunar@3.1.0` 的 ESM 产物抽取，**ISC**）。
   维护者本机有 `.ref/` 时，构建失败会回退到从 `.ref/` 重新抽取（仅维护者便利路径）。
2. 校验两项都是 201 项，数量不符直接失败。
3. 把数据表注入 `src/engine-core.js` 的两个占位符：
   `/*__LUNAR_INFO__*/`、`/*__LTERM_INFO__*/`。
4. 3D 星图：核对 `vendor/three-r128.min.js` 的 SHA-384（和 cdnjs 公布的一致，文件被改过就失败），
   与 `src/sky.js` 一起包进 `__ziweiBootstrapSky()`。
5. 界面：`src/ui/NN-*.js` 按文件名顺序拼进同一个 factory；`src/ui/css/*.css` 注入 CSS 占位符，
   `src/ui/i18n/*.json` 合成中英字典注入字典占位符，`package.json` 的版本号注入 `APP_VERSION`。
   拼接时拒绝：`\r`、缺结尾换行、i18n 键重复、重名的顶层声明、过不了语法检查。
6. 产出：
   - `engine-built.js`：只有引擎（Node/host 沙箱与测试用）；
   - `client.js`：懒加载内核包装 + 引擎 + `src/ziwei-core.js` + 3D 星图 + `src/ui/` 拼接结果。

产物提交进仓库；`verify/verify.mjs`（和 `verify/ui-v6.mjs`）会逐字节比较「当前产物」与「源码重新拼接的结果」，
所以**改了 `src/` 必须重新 `node build.mjs` 并一起提交**。`npm pack` 之前也要先构建，
否则打进去的是旧产物。

## 5. 数据流

### 5.1 排盘（纯本地）

```text
首页引导问答或生辰表单（日期/时间/性别/出生城市或经度）
  → ZWEngine.computeChart（浏览器内，纯函数）
  → UI 渲染十二宫 / 四化 / 大限 / 流年 / 流月 / 流日 / 格局
```

排盘在浏览器内完成，不把生辰发到 Host；只有「解读」才把**命盘文本**
（含出生四要素）发到本机 Host 路由。

时间的换算顺序：钟表时间 →（`settings.dst === true` 且落在 1986–1991 年的夏令时区间里）减 1 小时成标准时间，
零点段退到前一天 →（有经度、没选不校正）按经度和均时差换成真太阳时 → 定时辰。夏令时这一步是引擎
`computeChart` 开头的一层：换成标准时间的输入之后走的是原来的全部步骤，只在结果上多一个 `meta.dst`；
不带这个设置时输出逐字节不变。`ZWEngine.dstCheck(input)` 给界面判断一个生辰在不在区间里。

### 5.2 面板内解读（SSE）

面板这边拼请求体（`26-store.js` 的 `ask` → `buildInterpretBody`，spec `2026-12-14_assistant-chart-layer`）：

- **带哪一层**：现成的定位对象（起课）> `scope: true`（时间卡的按钮）> 问题里的时间词（`ZWUI.askIntent`）>
  命盘页当前这一层（输入区层标签没被点掉）> 只用本命。速览和报告只用本命。
- **定位**：`fullChartText` 的「当前定位」按这一层那一天的农历年和虚岁算（`ZWUI.layerOf`）；只用本命时按今天，也用农历年。
  引擎的 `yearlyForYear` 收的是农历年，旧做法用公历年近似，元旦到春节差一年。DSH 会话里的 `ziwei_paipan` 用同一口径
  （`index.js` 的 `sessionPosition`，spec `2026-12-14_session-tool-lunar-year`）；两边都传 `yearBasis: 'lunar'`，
  「当前定位」那句写「按农历年，正月初一换年」。`ZWCore.buildRequest` 自己拼定位时不传，仍是公历近似（fixture 锁定）。
- **拼在末尾**：大限、流年走 `meta.decadalFocus` / `yearlyFocus`；流月拼一段【当前定位 · 流月】；流日先拼它所在的流月、再拼流日；
  问答最后附一段【本轮带上的盘】（`ZWUI.layerInventory`），写明带了哪些层、没带哪些层、问到没带的怎么说。
  系统提示词不动（`verify/fixtures/build-request-corrected.json` 逐字锁定）。
- 带了层的用户消息记下 `layer: { tab, label, when }`（绝对叫法），对话里显示在气泡下面，重试和接着写沿用。

```text
面板 POST /ziwei/interpret
  → guard（方法/JSON/webServer 的 Peer 或 requestRejection/owner-only）
  → ZWCore.buildRequest（人设 + 命盘 + 模式 + 历史）
  → llm 服务流式生成
  → SSE: start → (thinking | delta)… → done
         （max-tokens/超时/断连 → error + 保留前文 + canContinue）
  → 面板：只有收到 done 才当写完；其它情况保留部分正文并给「继续生成」
```

### 5.3 交给会话（2026-12-08 去掉）

紫微师头部的「在新会话里继续」和 Host 的 `/ziwei/handoff` 已经去掉：它会在用户的项目里新建一个 DSH 会话并发出一大段提示词，
用户没有预期（`docs/specs/2026-12-08_novice-feedback.md` §3.1）。面板里的盘现在不会进入 DSH 会话；
要在会话里看盘，由会话里的 agent 调用 `ziwei_paipan`。

### 5.4 起课（纯本地）

```text
首页长按紫微天仪，或点「起一课」
  → castAt(此刻)（src/ui/28-cast.js，纯函数：农历月、日、时辰三步数出六神之一）
  → 场景演出来（src/sky.js 的 cast：三个环依次归位，每归位一个回调一下）
  → 首页的结果块跟着回调一步步显示；没有 3D、减弱动效时直接显示
  → 想细问：castQuote + castScope → store.ask → 走 5.2 的解读（聚焦那张盘，流日页签）
```

小六壬的课只由时刻决定，先算后演：场景演不演、演到哪一步都不影响结果。课不存盘，也不经过 Host；
带给紫微师的只有一段引用（进对话）和一段说明（只发给模型），Host 的提示词没有为它改。

## 6. 分发

| 方式 | 用途 | 备注 |
| --- | --- | --- |
| 本地 `link:` / `plugin_manager install_bundle` 绝对目录 | 开发、本机试用 | 详见 `docs/INSTALL.md`；Host 半改动需重启 DSH |
| npm 包 + 插件索引 | 对外发布 | `scripts/release-pack.mjs` 生成改名后的发布副本；详见 `docs/PUBLISHING.md` |

发布副本必须同时改写三处身份：`package.json.name`、`cordis.patch.yml` 的 `name`、
`client.js` 里 `__ModuleLoader__` 的 `id`。漏改任何一处都会出现「装上了但不生效」或
「Host 层生效、面板不出现」。

## 7. 自检地图（`verify/all.mjs`，9 组）

| 组 | 脚本 | 覆盖 |
| --- | --- | --- |
| 1 | `verify/verify.mjs` | 引擎契约、黄金用例、host 注册/路由、客户端 bundle 可求值、产物新鲜度（逐字节）、chrome 避让；夏令时在 `verify/engine-dst.mjs`（区间表和 Node 的 `Asia/Shanghai` 逐小时对账、对照用例、不开时逐字节不变），由它调用 |
| 2 | `verify/exports.mjs` | 宿主导出契约（`name` / `inject` / `apply`）、路由依赖走 `ctx.inject` |
| 3 | `verify/routes-auth.mjs` | 路由方法 / webServer 传入的 Peer（0.3）或 `requestRejection`（0.2）/ owner-only / JSON 守卫 |
| 4 | `verify/verify-tools.mjs` | 真实 `dsh-tools` 契约（本机最新的那份 DSH，打印版本）；无 DSH 环境时按退出码 3 显式跳过 |
| 5 | `verify/diff-runner.mjs` | 20 用例逐字段差分：有来源产品 runner 用 runner，无则用 `verify/fixtures/paipan-reference.json` |
| 6 | `verify/sse-hang.mjs` | SSE 超时解锁、max-tokens 不算 done、断连语义 |
| 7 | `verify/pack.mjs` | `npm pack --dry-run` 打包完整性（运行时文件齐全、日志不进包） |
| 8 | `verify/ui-contract.mjs` | 界面契约的可机械化检查（区域 / token / a11y，`scripts/audit-ui.mjs` 的包装；约定在 `docs/ui-contract/`） |
| 9 | `verify/ui-v6.mjs` | v6 界面：内存里重拼 `client.js` 并核对与磁盘一致，再跑 `verify/ui-v6-*.mjs`（公共的装载工具和假 React 在 `verify/client-harness.mjs`）。县级经度表的完整性在 `ui-v6-counties.mjs` |

不在 `all.mjs` 里的：`scripts/host-smoke.mjs` 启动真实的 `dsh web`（临时 `DSH_HOME`、本机假模型），检查装载、工具、路由和一次流式回答。
CI 的兼容矩阵（`ci.yml` 的 `compat`，默认不跑）和每周的 `dsh-next.yml` 用它。它测不到桌面端 App 自己的鉴权转发，也不看界面。

## 8. 已知限制

- 跟随 DSH **developer preview**：`@deepseek-ai/*` 私有/实验 API 可能随版本变化；兼容声明
  只看 `engines.dsh`，升级时可能需要发版。
- UI 没有浏览器端自动化测试：`verify` 只做静态断言与假 DOM 可求值，**视觉与交互仍需人工复核**
  （见 CONTRIBUTING「UI 改动必须亲眼看」）。
- 夏令时只管 1986–1991 年全国统一的那一段；港澳台、1949 年以前的夏令时和境外时区没有处理，境外出生地也查不到经度
  （只作出生地记录，不校正）。条目里分不出当初填的是钟点还是时辰。
- 命理内容属传统文化娱乐参考，不是现代科学结论；排盘数据含个人敏感信息，数据路径见
  `SECURITY.md`。
