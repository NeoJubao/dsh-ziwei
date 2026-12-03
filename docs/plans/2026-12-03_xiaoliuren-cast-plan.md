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
| `verify/ui-v6-store.mjs`、`ui-v6-sky.mjs`、`ui-v6-home.mjs` | 修改 | 新断言；假星图加 `cast` / `onCast` |
| `docs/ui-contract/layout.md`、`design.md` | 修改 | `HOME_TALK` 可以放的内容；起课动画的豁免说明 |
| `docs/ARCHITECTURE.md`、`CHANGELOG.md` | 修改 | 模块说明；未发布一节 |

## 任务

每个任务都是：先写失败的断言 → `node verify/ui-v6.mjs` 确认失败 → 实现 → 自检通过（只剩「和磁盘上的 client.js 逐字节相同」那一条）→ `node build.mjs && node verify/all.mjs` 全绿 → 提交（`src/`、自检和重新生成的 `client.js` 一起）。

### 任务 1：起课的纯函数和文字
- [ ] 断言（`ui-v6-cast.mjs`）：spec §3.1 的十行用例和口径（同一时辰结果相同、晚子时按当天、闰月按本月、超出范围返回 `null`）；§3.2 六神的等级和文字；§3.4 的引用三行
- [ ] `28-cast.js` 的 `castAt`、`castView`、`castQuote`，`28-cast.json`

### 任务 2：store 的时钟和现成的定位
- [ ] 断言（`ui-v6-cast.mjs`、`ui-v6-store.mjs`）：`store.nowMs()` 等于注入的时钟；`castScope` 带流月、流日两段，有没有写事时说明不同；`store.ask(q, { scope: 对象, quote })` 发出去的请求体里命盘文本末尾有两段定位、问题以说明开头，气泡里没有说明
- [ ] `castScope`；`26-store.js` 的 `nowMs` 和 `ask`

### 任务 3：星图
- [ ] 断言（`ui-v6-sky.mjs`）：接口清单加 `cast`、`onCast`；空实现的 `cast` 依次回调 1 到 4；不传回调不抛错
- [ ] `sky.js`：长按识别（浑天仪范围内、不在星球上、600ms、移动不到 6px、主键）、蓄力（环加速、星变亮）、`onCast`、`cast`（外三环依次归位，每环回调一次；第四下内环归位、闪光、波纹；约 1 秒后放开）、闪光和光束按 `tint` 着色；飞入和停放时作废；减弱动效时直接回调
- [ ] `docs/ui-contract/design.md` §5.2 补一句

### 任务 4：首页
- [ ] 断言（`ui-v6-home.mjs`）：四个快捷项；点「起一课」→ 场景收到 `cast`，按回调逐步显示，第四下出课名、等级、诀和释义，状态句让位；场景不回调时 3 秒后直接显示；没有 3D 时直接显示完整结果；`onCast` 触发同样的流程；引导问答时没有「起一课」、`onCast` 不起课；「收起」恢复；细说按钮和带字提交发出的请求（流日页签、面板打开、引用、两段定位、说明）；结果块不在时提交和现在逐字相同
- [ ] `60-home.js`、`60-home.json`、`60-home.css`
- [ ] `docs/ui-contract/layout.md` §2 的 `HOME_TALK` 一行

### 任务 5：收尾
- [ ] `docs/ARCHITECTURE.md`、`CHANGELOG.md`
- [ ] 预览壳里看：长按、三环归位、闪光的颜色、结果块；浅色和深色、窄中宽三档；关掉 3D
- [ ] `node verify/pack.mjs`、`node scripts/audit-ui.mjs --profile v6`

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
