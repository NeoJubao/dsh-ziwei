# 实现计划：DSH 0.3 下面板路由改用 webServer 传入的 Peer

- Spec：docs/specs/2026-12-14_dsh-03-route-peer.md
- 分支：NeoJubao/hermit（Orca 工作树），验证通过后快进合并到 `main`
- 执行方式：单个会话

## 全局约束

- 只服务本机 owner 的口径不变。
- DSH 0.2.x 宿主（handler 只拿到 `(req, res)`）的行为不变；没有 connection 时走的兜底检查也不变。
- 不加依赖，也不 `import` `@deepseek-ai/*`。

## 文件清单

| 文件 | 新建或修改 | 负责什么 |
|---|---|---|
| `verify/routes-auth.mjs` | 修改 | `call()` 透传 peer；新增第 4 节，覆盖 0.3 宿主的情形 |
| `index.js` | 修改 | 守卫有 peer 时只核对 owner；五条路由把 peer 透传给守卫；`admit` 抛异常时写诊断 |
| `docs/ARCHITECTURE.md`、`README.md`、`CHANGELOG.md` | 修改 | 鉴权说明、踩过的坑、Unreleased/Fixed |

## 任务

### 任务 1：守卫接收 peer

- [ ] 在 `verify/routes-auth.mjs` 新增第 4 节：connection 桩没有 `requestRejection`，`admit` 抛异常并计数。分三种情况断言：
  - owner peer：五条路由都放行；
  - 非 owner peer：返回 403；
  - 方法不对返回 405，请求不是 JSON 返回 415；同时断言 `admit` 没有被调用。
- [ ] 运行 `node verify/routes-auth.mjs`，确认第 4 节失败（报的是 403「来源不可信」）。
- [ ] 实现 `index.js` 的改动。
- [ ] `node build.mjs && node verify/all.mjs`，确认全绿，并确认 `client.js` 没有变化。
- [ ] 提交 `fix(host): …`。

### 任务 2：文档

- [ ] 改 ARCHITECTURE 的鉴权段，以及 README、ARCHITECTURE 里的自检表和目录树。
- [ ] README「踩过的坑」加一条。
- [ ] CHANGELOG 加 Unreleased/Fixed。
- [ ] 提交 `docs: …`。

## 审查重点

- 传进来的 peer 是对象，但没有 `principal`（不合规的宿主或测试桩）时，按「不是 owner」拒绝，不能放行。
- peer 是 `undefined`、`null` 或者不是对象时，必须走 0.2 的老路，不能当成已准入。
- 有 peer 时方法检查（405）和 JSON 检查（415）照样生效。
- `/ziwei/interpret` 的 SSE 路径：守卫放行后 `handleInterpret(routeCtx, core, req, res)` 原样调用，不受影响。

## 风险与回滚

- 风险：以后的 DSH 如果传的 peer 结构变了（比如 `principal` 改名），所有请求都会被 403。这样会直接暴露出来，不会悄悄放行。
- 回滚办法：`git revert` 修复提交即可。0.2 的路径没有改。

## 验证

- 单项：`node verify/routes-auth.mjs`
- 全量：`node build.mjs && node verify/all.mjs`
- 0.3 真实包：用 scratchpad 里的复现脚本（从 app.asar 抽出 webServer、connection、桌面鉴权包），凭据正确时 `/ziwei/models` 应返回 200，`/ziwei/interpret` 空盘应返回 400。
- 真机：合并到 `main` 后由 Neo 重启 DSH，在面板里发一句话，`interpret-diag.log` 应该多出一行。
