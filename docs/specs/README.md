# 需求与设计（specs）

实质改动之前写一份 spec，回答“做成什么样才算对”。spec 以本目录里的文件为准；Issue 和 PR 里只贴链接。

- 命名：`YYYY-MM-DD_<slug>.md`。`<slug>` 用小写英文加连字符，同一个功能的 spec、plan 和分支名用同一个 slug（例如分支 `feat/<slug>`）
- 第一节是 intent，由维护者确认之后再写后面的部分
- 一行级小修可以不写 spec，在提交说明里写 `Trivial: 原因`
- 用 Matt Pocock skills 时，`/mattpocock-skills:to-spec` 的产物也放在这里

## 骨架

```markdown
# <功能名>

- 状态：草稿 / 已确认（确认人，日期）
- Issue：#<编号>
- 计划：docs/plans/YYYY-MM-DD_<slug>-plan.md（确认后再写）

## 1. Intent
- 要做什么：
- 为什么：
- 约束：
- 不做什么：
- 成功指标：

## 2. 用户故事
1. 作为<角色>，我想<做什么>，以便<得到什么>

## 3. 验收标准
（每条都能直接写成一个测试，正常路径和异常路径都要有）
- 当<触发条件>时，系统应<响应>
- 如果<异常情况>，系统应<响应>

## 4. 设计决定
- 涉及的模块和接口：
- 数据结构变更（含 localStorage 记录格式）：
- 关键决定：（难以逆转的，另写 ADR 放到 docs/adr/，在这里链接）

## 5. 测试决定
- 在哪些接口边界上测：
- 参照 verify/ 里已有的哪类自检：

## 6. 不在范围内

## 7. 开放问题
```

## 本目录建立前的设计文档

下面这些写于 2026-11-18 之前，放在 `docs/design/`，原地保留、不搬家：

| 文档 | 内容 | 状态 |
|---|---|---|
| `docs/design/v3-ui-redesign.md` | v3 界面重构：信息架构、布局、时间导航 | 已实现 |
| `docs/design/v3.2-ai-drawer-and-report.md` | v3.2 解读抽屉降噪与精装报告表格 | 已实现 |
| `docs/design/v5-chart-studio-plan.md` | v5 命盘工位：调研、方案和分阶段计划合在一份里 | Phase 0–2 在 dogfood 分支，Phase 3–4 未做 |
| `docs/design/ui-history.md` | 界面 v2–v3.3 每一版的改法（原在 README，2026-12-09 移来） | 已被 v6 取代 |
