# DSH 会话里的 ziwei_paipan：当前定位按农历年

- 状态：已确认（Neo，2026-12-14，「继续处理掉」，随计划一起批准）
- Issue：无
- 计划：docs/plans/2026-12-14_session-tool-lunar-year-plan.md

## 1. Intent

- **要做什么**：DSH 会话里 agent 调的 `ziwei_paipan` 工具，「当前定位」改按今天的农历年和虚岁算，和面板同一个口径（面板的改动见 `docs/specs/2026-12-14_assistant-chart-layer.md`）。
- **为什么**：工具现在用公历年近似（`index.js` 里的 `new Date().getFullYear()`）。元旦到春节之间，流年和虚岁都早一年。比如 2027-01-20 实际是农历 2026 年丙午、虚岁 35，工具给的是 2027 年丁未、虚岁 36。引擎的 `yearlyForYear` 收的本来就是农历年。
- **约束**：
  - 只动 Host 半（`index.js`）；
  - `ZWCore.buildRequest` 不动，fixture 逐字不变；
  - 农历换算不出来时退回原来的公历近似，不能报错。
- **不做什么**：不改面板、不改人设、不发版。
- **成功指标**：黄金用例在 2027-01-20 的「当前定位」是农历 2026 年、虚岁 35；在 2027-02-10 是 2027 年、虚岁 36；那一句写明「按农历年，正月初一换年」。

## 3. 验收标准

- `sessionPosition(engine, chart, date)` 是纯函数，日期由调用方给。黄金用例的期望值：

  | 日期 | 结果 |
  |---|---|
  | 2026-12-14 | `{ currentYear: 2026, currentAge: 35, yearBasis: 'lunar' }` |
  | 2027-01-20 | 2026 / 35 |
  | 2027-02-10 | 2027 / 36 |

- 引擎没有 `solar2lunar`，或者换算抛错、返回空：返回公历近似 `{ currentYear: 公历年, currentAge: 公历年 − 出生农历年 + 1 }`，不带 `yearBasis`。
- `ziwei_paipan` 的输出：
  - 「当前定位」那句是「（按农历年，正月初一换年）」；
  - 摘要行是「当前定位（虚岁 N / 农历 YYYY 年）……」；
  - 流年段用的是今天的农历年；
  - 退回公历时，两处都照原样。
- `ziwei_context` 读的是同一份文本，自动一致。
- `ZWCore.buildRequest` 的三条「和改提示词之前逐字相同」照旧通过；`client.js` 不变。

## 5. 测试决定

- `verify/verify.mjs` 第 2 节（host 插件）：直接调导出的 `sessionPosition` 测边界日期；执行工具，看输出的措辞和年份（年份用引擎算出今天的农历年来比，不写死）。
- `verify/exports.mjs`：确认导出了 `sessionPosition`。
