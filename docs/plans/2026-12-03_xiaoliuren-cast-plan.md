# 实现计划：浑天仪起课（小六壬时课）

- Spec：[docs/specs/2026-12-03_xiaoliuren-cast.md](../specs/2026-12-03_xiaoliuren-cast.md)
- 分支：`feat/xiaoliuren-cast`
- 执行方式：单个会话，一个任务一个提交，上一个全绿再做下一个。Neo 2026-12-03 说「写好了就可以开始执行了」，计划不再单独等确认。

## 全局约束

- 只改 Client 半：`index.js`、`src/ziwei-core.js`、`src/engine-core.js` 不动；`engine-built.js` 不应有变化。
- 课只由时间决定，计算是纯函数，不依赖星图。
- 不写 localStorage，不加依赖，不新增数据表。
- 不手改 `client.js`；自检过了再 `node build.mjs`（仓库目录挂在 Neo 的 DSH 里，构建一次他那边就换一次）。
- 50–90 段的源码里注释之外不放中文字面量：界面文字走字典；给模型的说明放在 `28-cast.js`。
- 字典键要在源码里以 `'键名'` 的形式出现（自检按这个查引用），不拼键名。
- 自检只用时刻，不用真实生辰；命盘用黄金用例（1992-05-03 09:30，男，经度 105.97）。
- 不 push、不发布、不重启 DSH。

## 文件清单

| 文件 | 新建或修改 | 负责什么 |
|---|---|---|
| `src/ui/28-cast.js` | 新建 | `castAt`、`castView`、`castQuote`、`castScope`；挂到 `ZWUi.cast` |
| `src/ui/i18n/28-cast.json` | 新建 | 六神的名字、等级、诀、释义；引用和默认问题的文字 |
| `src/ui/26-store.js` | 修改 | 对外的 `nowMs()`；`ask` 的 `scope` 收现成的对象 |
| `src/sky.js` | 修改 | 长按识别、蓄力、`onCast`、`cast`（三环归位、闪光着色）；空实现补接口 |
| `src/ui/60-home.js` | 修改 | 「起一课」、结果块、和场景的接线、带课提问 |
| `src/ui/i18n/60-home.json` | 修改 | 快捷项、按钮、占位文字、操作提示 |
| `src/ui/css/60-home.css` | 修改 | 结果块的样式 |
| `verify/ui-v6-cast.mjs` | 新建 | 纯函数、引用、定位的断言 |
| `verify/ui-v6-sky.mjs`、`ui-v6-home.mjs` | 修改 | 新断言；假星图加 `cast` / `onCast` |
| `docs/ui-contract/layout.md`、`design.md` | 修改 | `HOME_TALK` 可以放的内容；起课动画的豁免说明 |
| `docs/ARCHITECTURE.md`、`CHANGELOG.md` | 修改 | 模块说明；未发布一节 |

## 任务

每个任务都是：先写失败的断言 → `node verify/ui-v6.mjs` 确认失败 → 实现 → 自检通过（只剩「和磁盘上的 client.js 逐字节相同」那一条）→ `node build.mjs && node verify/all.mjs` 全绿 → 提交（`src/`、自检和重新生成的 `client.js` 一起）。

### 任务 1：起课的纯函数和文字
- [x] 断言（`ui-v6-cast.mjs`）：spec §3.1 的十行用例和口径（同一时辰结果相同、晚子时按当天、闰月按本月、超出范围返回 `null`）；§3.2 六神的等级和文字；§3.4 的引用三行
- [x] `28-cast.js` 的 `castAt`、`castView`、`castQuote`，`28-cast.json`

### 任务 2：store 的时钟和现成的定位
- [x] 断言（`ui-v6-cast.mjs`、`ui-v6-store.mjs`）：`store.nowMs()` 等于注入的时钟；`castScope` 带流月、流日两段，有没有写事时说明不同；`store.ask(q, { scope: 对象, quote })` 发出去的请求体里命盘文本末尾有两段定位、问题以说明开头，气泡里没有说明
- [x] `castScope`；`26-store.js` 的 `nowMs` 和 `ask`

### 任务 3：星图
- [x] 断言（`ui-v6-sky.mjs`）：接口清单加 `cast`、`onCast`；空实现的 `cast` 依次回调 1 到 4；不传回调不抛错
- [x] `sky.js`：长按识别（浑天仪范围内、不在星球上、600ms、移动不到 6px、主键）、蓄力（环加速、星变亮）、`onCast`、`cast`（外三环依次归位，每环回调一次；第四下内环归位、闪光、波纹；约 1 秒后放开）、闪光和光束按 `tint` 着色；飞入和停放时作废；减弱动效时直接回调
- [x] `docs/ui-contract/design.md` §5.2 补一句

### 任务 4：首页
- [x] 断言（`ui-v6-home.mjs`）：四个快捷项；点「起一课」→ 场景收到 `cast`，按回调逐步显示，第四下出课名、等级、诀和释义，状态句让位；场景不回调时 3 秒后直接显示；没有 3D 时直接显示完整结果；`onCast` 触发同样的流程；引导问答时没有「起一课」、`onCast` 不起课；「收起」恢复；细说按钮和带字提交发出的请求（流日页签、面板打开、引用、两段定位、说明）；结果块不在时提交和现在逐字相同
- [x] `60-home.js`、`60-home.json`、`60-home.css`
- [x] `docs/ui-contract/layout.md` §2 的 `HOME_TALK` 一行

### 任务 5：收尾
- [x] `docs/ARCHITECTURE.md`、`CHANGELOG.md`
- [x] 预览壳里看：长按、三环归位、闪光的颜色、结果块；浅色和深色、窄中宽三档；关掉 3D
- [x] `node verify/pack.mjs`、`node scripts/audit-ui.mjs --profile v6`

## 执行记录（2026-12-03）

- 任务 1–5 都做完了，一个任务一个提交；每次提交前 `node build.mjs && node verify/all.mjs` 全绿（9 组，其中 v6 界面 1797 条），
  `node verify/pack.mjs` 9 项通过，`node scripts/audit-ui.mjs --profile v6` 18 项通过。`engine-built.js` 没有变化。
- 和计划不一样的地方：
  - 任务 2 的断言都放在 `ui-v6-cast.mjs`（请求体也在那里查），没有动 `ui-v6-store.mjs`。
  - 出了结果之后，「细说」「收起」两个按钮放在输入框下面快捷项的那一行，不在结果块里面：首页的高度基本不变，窄档也是一屏。
    spec §3.3 跟着改了。「细说」用的是 `.zp-chip.zp-on`，不是主按钮（一屏只有发送键一个主按钮）。
  - 等级的颜色用 `--zp-mu-lu` / `--zp-mu-ji`。spec 草稿里写的 `--zp-good` / `--zp-bad` 是原型的变量名，面板里没有。
  - 引用里的农历月、日在字典里分成两个占位（英文里中间要有分隔）。
- 预览壳里看过的（`audit/preview-shell/`，Chrome，真实 WebGL）：
  - 深色宽档：长按 → 蓄力 → 三环依次归位 → 闪光和波纹 → 放开，逐帧截过图；吉（偏绿）、凶（偏红）、中平（不上色）三种闪光。
  - 浅色中档、深色窄档、没有 3D 的窄档：结果块都在一屏里，没有横向溢出。
  - 手势：按住再拖开、短按、右键长按、按在浑天仪外面都不起课；按在浑天仪边缘起课。
  - 细说：飞入聚焦的盘，流日页签，紫微师面板里是引用加问题（回答是预览壳打桩的）。
- 没有看过的：真实 DSH 里的表现；触屏；紫微师在真实模型上的回答；英文界面只读过字典，没有在界面上走。
- 已知的不足：浅色外观下闪光基本是白的，结果色看不出来（晨光场景太亮，叠加上去的颜色显不出来）。

## 审查重点

1. 长按和拖动的区分：按在浑天仪上稍停再拖，不应起课，也不应留下蓄力的状态。
2. 起课动画进行中点星球飞入、面板被卸载：不应再有迟到的回调去改已经卸载的组件。
3. 聚焦的盘今天排不出运限（未来的生日、超出最后一个大限）：细说仍然带着引用和说明发得出去。
4. 英文界面：引用、结果块没有拼出半中半英的句子。
5. 结果块在时用键盘能走到细说和收起，读屏读得到课名。

## 风险与回滚

- 风险：三环归位的手感和闪光的颜色只能靠眼睛调，预览壳和真实 DSH 的 WebGL 表现可能不同；真实模型未必照说明反问。
- 回滚办法：每个任务一个提交，`git revert` 对应的提交再 `node build.mjs`。任务 3、4 可以单独回退而不影响任务 1、2。

## 验证

- 全量：`node build.mjs && node verify/all.mjs`
- 人工：预览壳（`audit/preview-shell/`）里看浅色和深色、窄中宽三档；真实 DSH 里的长按、动画和紫微师的回答要 Neo 看
