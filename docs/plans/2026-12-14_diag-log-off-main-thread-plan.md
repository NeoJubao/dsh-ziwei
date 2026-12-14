# 实现计划：诊断日志搬出插件目录、改成异步写

- Spec：docs/specs/2026-12-14_diag-log-off-main-thread.md
- 分支：NeoJubao/fix-dsh-0-3（Orca 工作树），验证后快进合并到 `main`
- 执行方式：单个会话

## 全局约束

- 日志内容和格式不变；`ZIWEI_DIAG=0` 仍然关闭全部诊断；写日志失败不影响主流程；不加依赖。

## 文件清单

| 文件 | 新建或修改 | 负责什么 |
|---|---|---|
| `verify/diag-log.mjs` | 新建 | 日志位置、异步、轮转、失败不抛、源码里没有同步写 |
| `verify/all.mjs` | 修改 | 把新自检加进列表 |
| `index.js` | 修改 | `diagWrite` 异步队列；`diag` / `diagInterpret` 改走它；导出 `diagLogDir` / `flushDiagLogs` |
| `README.md`、`docs/ARCHITECTURE.md`、`SECURITY.md`、`docs/INSTALL.md`、`CHANGELOG.md` | 修改 | 日志的新位置；Unreleased/Fixed |

## 任务

### 任务 1：日志异步写到新目录

- [ ] 写 `verify/diag-log.mjs`，覆盖 spec 第 3 节的每一条，并加进 `verify/all.mjs`。
- [ ] 运行 `node verify/diag-log.mjs`，确认失败。
- [ ] 实现 `index.js` 的改动。
- [ ] `node build.mjs && node verify/all.mjs`，确认全绿，并确认 `client.js` 没有变化。
- [ ] 提交 `fix(host): …`。

### 任务 2：文档

- [ ] 改 README、ARCHITECTURE、SECURITY、INSTALL 里写到日志位置的地方。
- [ ] CHANGELOG 的 Unreleased/Fixed 加一条。
- [ ] 提交 `docs: …`。

## 审查重点

- 队列里某一次写入失败，不能让后面的写入全部停掉：每一环都要单独 catch。
- 测「`apply()` 返回时文件还不存在」之前，要先确认日志目录是新建的空目录。
- 轮转判断用的 `stat` 也要异步。

## 风险与回滚

- 风险：`~/.dsh` 没有写权限时，日志写不进去，只会 `console.warn`，不影响功能。
- 回滚办法：`git revert` 修复提交。

## 验证

- 单项：`node verify/diag-log.mjs`
- 全量：`node build.mjs && node verify/all.mjs`
- 真机：合并后 Neo 重启 DSH，在面板提问。`~/.dsh/logs/ziwei-workbench/interpret-diag.log` 应该多出一行；不带凭据请求 Host 端口，应该立刻返回 401。
