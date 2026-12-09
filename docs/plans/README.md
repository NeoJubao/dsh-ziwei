# 实现计划（plans）

spec 确认之后、写代码之前，在 Plan mode 里让 Claude 读 spec 出计划，存到这里。计划回答“怎么做”：改哪些文件、按什么顺序、每一步用什么命令证明做对了。维护者确认计划之后才开始改文件。改动大的话，计划写完就关掉这个会话，开一个新会话只读计划来执行。

- 命名：`YYYY-MM-DD_<slug>-plan.md`，`<slug>` 和对应的 spec 一致
- 实现中途发现要改需求：先改 spec 和 plan，再改代码

## 骨架

```markdown
# 实现计划：<功能名>

- Spec：docs/specs/YYYY-MM-DD_<slug>.md
- 分支：feat/<slug>
- 执行方式：单个会话 / 拆成工单 / 子 agent 逐个任务执行

## 全局约束
（从 spec 原样抄过来的硬性要求）

## 文件清单
| 文件 | 新建或修改 | 负责什么 |
|---|---|---|

## 任务
### 任务 1：<名称>
- [ ] 写失败的自检：<脚本和断言>
- [ ] 运行 `node verify/<脚本>.mjs`，确认失败
- [ ] 实现
- [ ] `node build.mjs && node verify/all.mjs`，确认全绿
- [ ] 提交（`src/` 和重新生成的 `client.js`、`engine-built.js` 一起提交）

## 审查重点
（spec 隐含、但上面的自检都没覆盖的输入或失败情况，最多 5 条）

## 风险与回滚
- 风险：
- 回滚办法：

## 验证
- 全量：`node build.mjs && node verify/all.mjs`
- 人工：在 DSH 里打开面板，看浅色和深色、窄、中、宽三档，以及这次改到的状态
```

## 本目录建立前的计划

`docs/design/v5-chart-studio-plan.md` 的 §3「路线图」是 v5 的分阶段实施计划（Phase 0–4），和设计写在同一份里，原地保留。
