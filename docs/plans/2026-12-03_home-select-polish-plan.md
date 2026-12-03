# 实现计划：首页选盘、恢复默认和命盘连线

- Spec：[docs/specs/2026-12-03_home-select-polish.md](../specs/2026-12-03_home-select-polish.md)
- 分支：`feat/xiaoliuren-cast`（接着起课的提交往下做）
- 执行方式：单个会话，一个任务一个提交，上一个全绿再做下一个。Neo 说今晚要发版，细节交给 Claude 定，不单独等确认。

## 全局约束

- 只改 Client 半；引擎、Host、本机记录的格式不动。
- 只有一张盘时，点一下星球照旧进入。
- 连线不压在中宫的字上。
- 自检过了再 `node build.mjs`；不 push、不发布、不重启 DSH。

## 文件清单

| 文件 | 新建或修改 | 负责什么 |
|---|---|---|
| `src/ui/26-store.js` | 修改 | `focusChart(id)` |
| `src/sky.js` | 修改 | `onBlank`；空实现补上 |
| `src/ui/60-home.js` | 修改 | 选中或进入；点空白、Esc、离开首页时收掉结果块；名字按钮的说明和标记 |
| `src/ui/i18n/60-home.json` | 修改 | 提示文字、按钮说明 |
| `src/ui/css/60-home.css` | 修改 | 选中的名字按钮 |
| `src/ui/css/70-chart.css` | 修改 | 中宫牌子半透明，连线透出来 |
| `verify/ui-v6-store.mjs`、`ui-v6-home.mjs`、`ui-v6-sky.mjs` | 修改 | 新断言；假星图加 `onBlank` |
| `docs/specs/2026-12-03_xiaoliuren-cast.md`、`CHANGELOG.md`、`README.md` | 修改 | 跟着改的说法 |

## 任务

每个任务：先写失败的断言 → `node verify/ui-v6.mjs` 确认失败 → 实现 → 自检通过 → `node build.mjs && node verify/all.mjs` 全绿 → 提交。

### 任务 1：选中和进入
- [x] 断言（`ui-v6-store.mjs`）：`focusChart` 设聚焦、写 `lastChart`、不改 `openedAt`、示例盘不记、再建 store 聚焦它
- [x] 断言（`ui-v6-home.mjs`）：spec §3.1（两张盘、一张盘、引导问答、飞入途中）和 §3.4
- [x] `26-store.js`、`60-home.js`、`60-home.json`、`60-home.css`

### 任务 2：恢复默认
- [x] 断言（`ui-v6-sky.mjs`、`ui-v6-home.mjs`）：spec §3.3
- [x] `sky.js` 的 `onBlank`；首页的点空白、Esc、离开首页

### 任务 3：命盘连线
- [x] `70-chart.css`：牌子半透明、去掉毛玻璃；预览壳里看深色和浅色，调到线看得见、字清楚

### 任务 4：收尾
- [x] 起课 spec 里跟着改的两处、`CHANGELOG.md`、`README.md`
- [x] 预览壳：两张盘的选中和进入、点空白、连线；浅色和深色、窄中宽
- [x] `node verify/pack.mjs`、`node scripts/audit-ui.mjs --profile v6`

## 执行记录（2026-12-03）

- 任务 1、2 合成一个提交（两处都改 `60-home.js` 和同一份自检，拆开要逐块挑），任务 3 一个提交；每次提交前
  `node build.mjs && node verify/all.mjs` 全绿（v6 界面 1829 条）。
- 预览壳里看过的（Chrome，真实 WebGL）：
  - 两张盘：在画布上点没选中的星球 → 状态句、名字的标记、按钮说明都换，不进命盘，`lastChart` 写了，刷新后默认还是它；
    双击另一颗 → 进入它的流日。
  - 起课出结果后点画布空白处 → 收掉；课在演的时候点 → 不打断；拖动之后（浏览器补的那个 click）→ 不收。
  - 没有 3D：点另一张盘的名字 → 换聚焦、结果还在、输入框里的盘名跟着换；点静态星图 → 收掉；输入框里按 Esc → 收掉。
  - 命盘页：深色和浅色各选一个宫，三条连线全程看得见，牌子底下那一段淡一些，字在上面。
- 同一晚还改了显示名：「紫微斗数 Pro」→「紫微斗数」（侧栏入口、Plugins 页的描述、现行文档；本机记录的键不动）。
- 没有看过的：真实 DSH；触屏上的双击；窄档的命盘页（那里格局在左栏，牌子小，没有专门截图）。

## 审查重点

1. 第一下选中之后界面还没重渲染就来了第二下：仍然要进入（按 store 里的聚焦判断，不按渲染时的闭包）。
2. 选中一张不在最近 8 张里的盘（只有名字按钮点不到它，不构成入口；确认不会因此出错）。
3. 结果块在的时候换了聚焦的盘：输入框里的盘名跟着换。
4. 点空白收掉结果块时，课如果还在演不能被打断。
5. 牌子半透明之后，浅色主题下中宫的字和四柱格子仍然清楚。

## 风险与回滚

- 风险：点星球的行为变了，老用户第一次会愣一下（提示文字和按钮说明是唯一的引导）；连线的浓淡只能靠眼睛调。
- 回滚办法：一个任务一个提交，`git revert` 对应的提交再 `node build.mjs`。

## 验证

- 全量：`node build.mjs && node verify/all.mjs`
- 人工：预览壳里看；真实 DSH 里的手感要 Neo 看
