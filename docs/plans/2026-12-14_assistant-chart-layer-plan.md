# 实现计划：紫微师面板带上正在看的那一层盘

- Spec：docs/specs/2026-12-14_assistant-chart-layer.md
- 分支：feat/assistant-chart-layer（Orca 工作树）
- 执行方式：单个会话，按任务逐个 TDD

## 顺序和文件

按项目规矩：先写 spec 和 plan，再用 TDD 一项一项落地，每项都过自检后再提交。在当前工作树 `NeoJubao/fix-dsh-0-3` 上新开分支 `feat/assistant-chart-layer`。

1. 写 `docs/specs/2026-12-14_assistant-chart-layer.md`（intent 照本文件写）和 `docs/plans/2026-12-14_assistant-chart-layer-plan.md`，提交 `docs(spec)`。
2. **层的计算**，改 `src/ui/24-scope.js`，测试写在 `verify/ui-v6-scope.mjs`。先写会失败的测试，再实现：
   - `layerOf(chart, tab, when, today)`：返回 `{ tab, when, key, label, labelAbs, outOfRange }`，复用 `scopeRel`、`lunarUnit`、`decadalInfo`；
   - `askIntent(text, chart, today)`：从问题里找时间词，返回 `{ tab, when }` 或 null；
   - `scopeRequest('daily')` 前面加上流月块；
   - `layerInventory(...)`：生成【本轮带上的盘】那一行。
   - 测试用例覆盖：闰月上半和下半、春节前后、童限、超出范围、下个月跨年、下个大限、`20xx 年`。
3. **请求组装**，改 `src/ui/26-store.js`，测试在 `verify/ui-v6-store.mjs`：
   - `ask()` 按上面的优先级决定带哪一层；
   - `buildInterpretBody` 的定位从这一层的 horoscope 取，并附上清单；
   - 用户消息写入 `layer`；
   - session 加 `layerMute`、动作 `setLayerMute(on)`，加给层标签用的选择器；
   - 速览传 `scope: false`（`70-chart.js` 的 `chartReadChart`、`80-assistant.js` 的 `AssistantStarts`）。
4. **存储**，改 `src/ui/21-storage.js` 的 `cleanThread`，测试在 `verify/ui-v6-storage.mjs`。
5. **界面**，改 `src/ui/80-assistant.js`：新增 `AssistantLayer`，放进工具行；`AssistantMsg` 加气泡标签。样式写进 `src/ui/css/80-assistant.css`（文件开头的结构注释一起更新），文案写进 `src/ui/i18n/80-assistant.json`（中英两份），测试在 `verify/ui-v6-assistant.mjs`。
6. 每项做完都跑 `node build.mjs && node verify/all.mjs`，`client.js` 和源码一起提交。最后更新 README 的功能说明、CHANGELOG（Unreleased 下的 Added / Fixed）、`docs/ARCHITECTURE.md` 的请求组装一节。

## 验证

- 每一步：`node verify/ui-v6-scope.mjs` / `ui-v6-store.mjs` / `ui-v6-storage.mjs` / `ui-v6-assistant.mjs` 先红后绿；全部完成后贴 `node build.mjs && node verify/all.mjs` 的末两行。`build-request-corrected.json` 不应该变（系统提示词没动）。
- 请求内容用黄金用例（1992-05-03 09:30，男，经度 105.97）逐层核对 `buildInterpretBody` 的输出，附上前后对比：
  - 本命：今天、春节前某天；
  - 大限：当前、下一个、童限；
  - 流年：今年、2030；
  - 流月：这个月、闰月下半、明年的某个月；
  - 流日：今天、明天；
  - 问题词：「你拿下流月的盘再看看」在本命页签下发出时带上当月流月。
- 视觉复核：在本机预览壳（`audit/preview-shell`，`v=5` 读刚构建的 `client.js`，`sse-mock` 打桩）里看浅色、深色，窄 420、中 900、宽三档。逐一看层标签的三种状态、点 ✕ 和恢复、换页签后自动恢复、气泡标签、长模型名时会不会截断，并截图。真实 DSH 里的复核要 Neo 来做：合并到 `main` 后刷新面板；如果还是旧界面就重启 DSH，因为插件包可能按启动缓存。在他看过之前，写明「真实 DSH 未做视觉复核」。

## 不做

- 不改人设、`ZWCore.buildRequest` 和 Host 半（`index.js`）。
- 不加流时。层标签不做下拉菜单，只有带上和只用本命两种状态。
- 2.4.1 暂缓发布（Neo 说还有问题，先不发）。这项做完后，和两个 Host 修复一起考虑发 2.5.0，到时再问他。
