# 实现计划：DSH 会话里的 ziwei_paipan 按农历年定位

- Spec：docs/specs/2026-12-14_session-tool-lunar-year.md
- 分支：fix/session-tool-lunar-year（Orca 工作树）
- 执行方式：单个会话

## 改动

1. **spec + plan**：`docs/specs/2026-12-14_session-tool-lunar-year.md`，plan 是 `docs/plans/2026-12-14_session-tool-lunar-year-plan.md`。改动面小，spec 只写 intent、验收标准、测试决定。提交 `docs(spec)`。

2. **先写会失败的测试**（`verify/verify.mjs` 第 2 节「host 插件」，`verify/exports.mjs`）：
   - `plugin.sessionPosition(engine, chart, date)` 是纯函数，日期由调用方给（不读时钟，方便测边界）。用黄金用例（1992-05-03 09:30，男，经度 105.97）测：
     - 2026-12-14 → `{ currentYear: 2026, currentAge: 35, yearBasis: 'lunar' }`；
     - 2027-01-20（春节前）→ 2026 / 35；
     - 2027-02-10 → 2027 / 36；
     - 引擎缺 `solar2lunar` 或换算抛错 → 退回公历近似 `{ currentYear: 公历年, currentAge }`，没有 `yearBasis`。
   - 工具输出：
     - 现有那条「流年 <公历年>：」的断言，改成用引擎算出今天的农历年；
     - 加一条：文本里是「（按农历年，正月初一换年）」，摘要行写「虚岁 N / 农历 YYYY 年」。
   - `exports.mjs`：导出 `sessionPosition`。
   - `verify/verify-tools.mjs` 只断言 gender、男女盘不同，不受影响，确认一下即可。

3. **实现**（`index.js`，只动 Host 半）：
   - `export function sessionPosition(engine, chart, date)`：用 `engine.solar2lunar(y, m, d)` 得到农历年，虚岁 = 农历年 − 出生农历年 + 1（和引擎运限盘的 `nominalAge` 一致：2026-11-19 是 35，2027-02-10 是 36）。换算不出来时退回原来的公历近似。
   - `apply` 里从 `kernel()` 同时拿 `engine`（现在只拿 `core`）。
   - `ziwei_paipan.execute`：改成 `const pos = sessionPosition(engine, chart, new Date())`，再调 `core.fullChartText(chart, pos)`。农历时，`yearBasis: 'lunar'` 让「当前定位」那句写「（按农历年，正月初一换年）」。摘要行跟着写成「当前定位（虚岁 35 / 农历 2026 年）」；退回公历时用原句。
   - `ziwei_context` 读的是 `lastContext` 里已经拼好的 `fullText`，自动跟上，不用改。

4. **文档**：
   - `CHANGELOG.md` 的 Unreleased / Fixed 加一条；
   - `docs/ARCHITECTURE.md` 定位那段补一句：会话工具和面板同一口径；
   - README 不用改，它没写到这个细节。
   - 提交 `fix(host): …` 和 `docs: …`。

## 验证

- `node verify/verify.mjs`、`node verify/exports.mjs`：先红后绿。
- `node build.mjs && node verify/all.mjs`，贴末两行。`client.js` 不应该变（只动 `index.js`）。build-request 那三条「逐字相同」照样通过。
- 前后对比：用黄金用例，在 2026-12-14 和 2027-01-20 两天，看 `sessionPosition` 和工具里「当前定位」那几行的输出，附在提交说明或回复里。
- 真机：这是 Host 半，合并到 `main` 后**要你重启 DSH** 才生效。之后在 DSH 会话里让 agent 调一次 `ziwei_paipan`（黄金用例），看「当前定位」那句是不是「按农历年」。

## 不做

- 不改 `ZWCore.buildRequest` 和 fixture；不动面板；不发版。
