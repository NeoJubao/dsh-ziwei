# 实现计划：新手反馈（县级出生地、夏令时、对话栏可调、去掉「在新会话里继续」）

- Spec：[docs/specs/2026-12-08_novice-feedback.md](../specs/2026-12-08_novice-feedback.md)
- 分支：`feat/novice-feedback`
- 执行方式：单个会话，一个任务一个提交，上一个全绿再做下一个。Neo 2026-12-08 在 Plan mode 里确认了这份计划。

## 全局约束

- 不手改 `client.js`、`engine-built.js`；自检过了再 `node build.mjs`（仓库目录挂在 Neo 的 DSH 里，构建一次他那边就换一次）。
- 已存的盘排出来的结果不变：引擎只在 `settings.dst === true` 时才按夏令时校正。
- 本机记录向后兼容：命盘 key 只在 `dst === true` 时多一段；新偏好键没有时按默认。
- 第三方数据入库前先补 `THIRD_PARTY_NOTICES.md`；原始文件不进仓库。
- 50–90 段的源码里注释之外不放中文字面量：界面文字走字典。字典键在源码里以 `'键名'` 的形式出现。
- 新的结构参数、区域里可以放的东西先进 `docs/ui-contract/layout.md`，新字号、间距按 `design.md` 的档位，和代码在同一个提交里。
- 自检只用黄金用例（1992-05-03 09:30，男，经度 105.97）和它的合成变体；地名只用作地名。
- 不 push、不发布、不重启 DSH。`README.md`、`CONTRIBUTING.md`、`.gitignore`、`docs/adr/README.md` 有未提交的他人改动，这几个文件不提交。

## 文件清单

| 文件 | 新建或修改 | 负责什么 |
|---|---|---|
| `docs/adr/0006-assistant-width-and-main-tier.md` | 新建 | 宽度可调、主区域单独分档 |
| `docs/ui-contract/layout.md` | 修改 | §2 `ASSISTANT` 行、§4.1 参数、§4.2 主区域档位 |
| `src/ui/80-assistant.js`、`css/80-assistant.css` | 修改 | 删交接；拖动条、放大键、行宽、字号 |
| `src/ui/90-app.js`、`css/10-base.css`、`css/70-chart.css`、`css/86-reportview.css`、`css/50-parts.css` | 修改 | `data-main`、`--zp-as-w`；主区域的窄档选择器改看 `data-main` |
| `src/ui/20-util.js` | 修改 | `asLayoutOf`、`parseBirthplace`、`citySuggest` |
| `src/ui/19-counties.js` | 新建（生成） | `COUNTY_TABLE` |
| `scripts/build-county-table.mjs` | 新建 | 从本机的原始文件生成上面那张表，带修正表 |
| `src/ui/21-storage.js`、`26-store.js` | 修改 | 宽度偏好；`dst` 进 key 和引擎输入；删 `handoff` |
| `src/ui/62-onboarding.js`、`64-sheets.js`、`70-chart.js` | 修改 | 城市和夏令时的界面 |
| `src/ui/50-parts.js`、`30-report.js` | 修改 | 图标；对话里的分隔线 |
| `src/ui/i18n/*.json` | 修改 | 文案 |
| `src/engine-core.js` | 修改 | `settings.dst`、`dstCheck`、`chartText` 的一行 |
| `index.js` | 修改 | 删 `/ziwei/handoff`、`handoffPrompt`；`ziwei_paipan` 的 `dst` |
| `verify/ui-v6-counties.mjs` | 新建 | 县级数据的完整性 |
| `verify/*.mjs` | 修改 | 各任务的断言 |
| `THIRD_PARTY_NOTICES.md`、`docs/ARCHITECTURE.md`、`CHANGELOG.md` | 修改 | 同步 |

## 任务

每个任务都是：先写失败的断言 → 跑对应的自检确认失败 → 实现 → 自检通过（只剩「和磁盘上的产物逐字节相同」那一类）→ 预览壳里看（界面改动）→ `node build.mjs && node verify/all.mjs` 全绿 → 提交（`src/`、自检、文档和重新生成的产物一起）。

### 任务 1：去掉「在新会话里继续」（spec §3.1）
- [x] 断言：头部没有交接键；store 没有 `handoff`；路由表里没有 `/ziwei/handoff`；`index.js` 不导出 `handoffPrompt`
- [x] 删客户端链路（按钮、选择器、store 动作、`openSession` 接线、图标、文案）和 Host 链路（路由、`handoffPrompt`）
- [x] `layout.md` §2、`ARCHITECTURE.md`

### 任务 2：对话里的分隔线（§3.10）
- [x] 断言（`ui-v6-report.mjs`）：`---` / `***` / `___` 输出 `zp-md-rule`，表格分隔行不受影响
- [x] `30-report.js`、`css/80-assistant.css`

### 任务 3：主区域档位（§3.2，行为不变的一步）
- [x] 断言（`ui-v6-shell.mjs`）：根节点有 `data-main`；面板关着或浮出时等于 `data-w`
- [x] `asLayoutOf`（宽度先固定 360）；`90-app.js` 传主区域档位给顶栏、命盘页、报告页；三份 CSS 的窄档选择器改看 `data-main`
- [x] 预览壳里对一遍三档，应和改动前一样

### 任务 4：宽度变量、默认值、偏好（§3.2）
- [x] 断言：§3.2 表里的数；偏好读写和清除；`--zp-as-w` 在根节点上；并排时主区域不足 720 → `data-main="narrow"`、命盘页出现页签
- [x] `21-storage.js`、`26-store.js`、`20-util.js`、`90-app.js`、`css/10-base.css`、`css/80-assistant.css`（中档浮出宽度）
- [x] `layout.md` §4.1、§4.2

### 任务 5：拖动条（§3.2）
- [x] 断言：`separator` 的属性；键盘 ← → Home End Enter；拖动只改变量、松手写偏好；拖动后放大取消
- [x] `80-assistant.js`、`css/80-assistant.css`、文案

### 任务 6：放大 / 还原，行宽和字号（§3.2）
- [x] 断言：放大键只在并排时有；按下后宽度和名字；行宽封顶的类和容器查询在 CSS 里
- [x] `80-assistant.js`、`50-parts.js`（图标）、`css/80-assistant.css`、文案
- [x] 预览壳：浅色和深色 × 1180 / 1440 / 1950 × 标准 / 放大；报告页并排；中档、窄档浮出

### 任务 7：县级数据（§3.3）
- [x] `THIRD_PARTY_NOTICES.md` 先补
- [x] `scripts/build-county-table.mjs`：读民政部表、Wikidata 导出、GeoNames 导出；三路比对；不一致的逐条看，写进脚本里的修正表
- [x] 断言（`ui-v6-counties.mjs`）：数量、范围、和地级的差、不重名、抽查值
- [x] 生成 `src/ui/19-counties.js`

### 任务 8：出生地解析（§3.4）
- [x] 断言（`ui-v6-storage.mjs`）：§3.4 的用例，原有用例不变，`citySuggest`
- [x] `20-util.js`（生辰表单暂时把重名当作查不到，任务 10 换成候选）

### 任务 9：引导问答的城市步（§3.5）
- [x] 断言（`ui-v6-onboarding.mjs`）：查不到放行、时辰时全收、重名 chip、省名的出口、候选 chip、`"null"` 的修正
- [x] `62-onboarding.js`、文案；预览壳里看过窄、中、宽（首页一直是深色星图）

### 任务 10：生辰表单的城市（§3.6）
- [x] 断言：候选随输入变；县级、重名、查不到的说明；字没打完但有候选时不报红字
- [x] `64-sheets.js`、文案

### 任务 11：夏令时，引擎（§3.7）
- [x] 断言（`verify/engine-dst.mjs`，由 `verify.mjs` 调用）：区间表对 Node 时区数据；`dstCheck`；等价于减 1 小时的盘；跨零点退一天；不传时逐字节不变；`chartText` 的一行；§3.7 表里的值
- [x] `src/engine-core.js`

### 任务 12：夏令时，存储和 store（§3.8）
- [x] 断言（`ui-v6-storage.mjs`、`ui-v6-store.mjs`）：key 的 `|dst`；引擎输入带 `dst`；旧版记录不套到校正的盘上
- [x] `21-storage.js`、`26-store.js`（store 本来就把 settings 整份交给引擎，只补了注释）

### 任务 13：夏令时，引导问答、表单、中宫（§3.8）
拆成三个提交：引导问答、生辰表单、中宫和报告。
- [x] 引导问答：断言（`ui-v6-onboarding.mjs`）默认校正、开关、时辰的提醒、区间外没有任何字；`62-onboarding.js`、`21-storage.js` 的 `dstCheckOf`、文案
- [x] 生辰表单：断言（表单的单选、默认值、保存的条目）；`64-sheets.js`、文案
- [x] 中宫和报告：断言（`ui-v6-chart.mjs`、`ui-v6-report.mjs`）中宫三种写法、报告的公历那一行；`70-chart.js`、`30-report.js`、文案

### 任务 14：Host 工具参数（§3.9）
- [x] 断言（`verify.mjs`）：传 `dst: true` 的输出里有夏令时一行；不传时逐字不变
- [x] `index.js`

### 任务 15：收尾
- [x] `CHANGELOG.md`（未发布一节）、`ARCHITECTURE.md`（另外改了 `verify/client-harness.mjs` 里一句提到 `/ziwei/handoff` 的旧注释）
- [x] `node verify/pack.mjs`（9 通过）、`node scripts/audit-ui.mjs --profile v6`（18 通过 / 0 警告 / 0 失败）
- [x] 预览壳总走查（深色 1440、900；浅色 1950、1180、420）；README 改在工作区里，不提交
  （除了「排盘口径」的两段，还去掉了「在新会话里继续」那一条，同步了出生城市、夏令时、本机存储清单和目录树）
- [x] 走查里发现并修掉一处：中宫的生日行在盘面小的时候会把县级地名从中间断开（`fdffa79`）
- 真实的 DSH 里没有打开过：界面和 Host 半的改动都只在预览壳和自检里验证，等 Neo 重启 DSH 后复核

## 审查重点

1. 存下来的对话栏宽度比现在的面板还宽（换了小屏）：渲染时夹回范围，主区域不能小于 440。
2. 县的简称出现在别的词里（「和平」「城关」「新城」）：没有省、市前缀时宁可给 `ambiguous` 或查不到，不要猜。
3. 夏令时开始日 02:00–02:59（钟表上不存在）和结束日 01:00–01:59（出现两次）的输入。
4. 农历输入的夏令时判断：要先换成公历。
5. 改生辰把日期移出夏令时区间：条目里不能留着 `dst`。

## 风险与回滚

- 风险：`data-main` 改了三十来条选择器，可能漏掉一条导致并排时某处还是宽档排法；县级数据里个别值不准；夏令时让新盘和同生辰的老盘不同（预期内）。
- 回滚办法：每个任务一个提交，可以单独 `git revert`。任务 3–6、7–10、11–14 三组之间互不依赖。

## 验证

- 全量：`node build.mjs && node verify/all.mjs`
- 人工：预览壳（`audit/preview-shell/`）里看浅色和深色、窄、中、宽三档，以及这次改到的状态。真实 DSH 里要 Neo 看；Host 半的改动重启 DSH 后才生效。
