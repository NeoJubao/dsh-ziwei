# DSH 0.3 下面板路由改用 webServer 传入的 Peer

- 状态：已确认（Neo，2026-12-14，随实现计划一起批准）
- Issue：无（Neo 当面反馈）
- 计划：docs/plans/2026-12-14_dsh-03-route-peer-plan.md

## 1. Intent

- 要做什么：桌面端 DSH 升到 0.3.0-rc.1 之后，面板里发消息只显示「来源不可信 / 重试」。修好它，让面板的五条路由（`/ziwei/interpret`、`/ziwei/context`、`/ziwei/version`、`/ziwei/models`、`/ziwei/workspace`）在 0.3 上正常工作。
- 为什么：「来源不可信」是 `index.js` 的路由守卫自己返回的，不是 DSH 返回的。DSH 0.3 改了 Web 路由的鉴权：
  - 页面跑在 `dsh-app://app`，由 Electron 主进程把请求转发给 Host，转发时带上桌面凭据；
  - webServer 按路由的 `auth`（默认 `required`）先做来源检查和凭据验证，再把选中的 Peer 作为第三个参数传给 handler，即 `handler(req, res, peer)`；
  - `connection.requestRejection` 已删除；
  - 官方说明是「网络 handler 使用 WebServer 选定的 Peer，不重复准入」。

  我们的守卫仍按 0.2 的做法再调用一次 `connection.admit(req)`。在插件自己的 Context 里，这一步会抛出 `cannot get property "connection.authentication" without inject`，被 `catch` 当成 403。
- 约束：
  - 安全口径不变：只服务本机 owner；
  - DSH 0.2.x 宿主（handler 只拿到 `(req, res)`）和没有 connection 的组合，行为一点不变；
  - 不加依赖，不能 `import` `@deepseek-ai/*`。
- 不做什么：不显式声明路由的 `auth`；不动面板（`src/`）；不改版本号，也不发版。
- 成功指标：
  - 用 DSH 0.3 的真实 webServer、connection 和桌面鉴权包组装出 Host，凭据正确时 `/ziwei/models` 返回 200，`/ziwei/interpret` 进入 handler；
  - Neo 重启 DSH 后，面板发消息能收到回复，`interpret-diag.log` 出现新的一行。

## 2. 用户故事

1. 作为用桌面端 DSH 0.3 的用户，我想在紫微面板里提问时照常收到解读，以便不用退回旧版 DSH。
2. 作为维护者，我想在宿主还是 0.2 时，鉴权和以前完全一样，以便已经装了旧版 DSH 的用户不受影响。

## 3. 验收标准

- 当 handler 收到 `principal.kind === 'owner'` 的 Peer 时，守卫只做方法检查和 JSON 检查，不调用 `connection.requestRejection` 或 `connection.admit`。合法请求进入 handler：
  - `/ziwei/models`、`/ziwei/version`、`/ziwei/workspace` 返回 200；
  - `/ziwei/interpret`、`/ziwei/context` 空盘返回 400，并且不触发 LLM。
- 如果 Peer 不是 owner，返回 403「仅允许本机所有者会话调用」。
- 如果带着 owner Peer 但方法不对，返回 405 并带 `Allow` 头；如果是不带 JSON Content-Type 的 POST，返回 415。
- 当 handler 没有收到 Peer 时（0.2 宿主），沿用原有的 `requestRejection` + `admit` 两步；没有 connection 时沿用原有的 fallback 检查。`verify/routes-auth.mjs` 第 2、3 节原样通过。
- 如果 `connection.admit` 抛异常，仍然返回 403；每次都在 `host-diag.log` 记一行异常信息，并通过 `ctx.logger.warn` 报一次（自检里诊断日志是关着的，断言的是 warn）。

## 4. 设计决定

- 涉及的模块和接口：只改 `index.js` 的 `makeGuard` 和五条路由的 handler（多接一个 `peer` 参数，透传给守卫）。
- 数据结构变更：无。
- 关键决定：
  - 判断 0.3 宿主看的是「handler 是否收到 Peer 对象」，不看 DSH 版本号，也不看 `requestRejection` 在不在。理由：
    - 只有完成了准入的 webServer 才会传 Peer；
    - 0.2 只传两个参数。
  - 收到 Peer 后不再重复准入。来源检查和凭据验证由宿主负责，我们只保留 owner 这一条业务口径，与 `/api` 精确 Fetch 路由一致。

## 5. 测试决定

- 测试边界：路由 handler，即 `webServer.register` 拿到的 `{ path, handler }`。用桩请求调用 `handler(req, res, peer)`。
- 参照：`verify/routes-auth.mjs` 已有的第 2、3 节，新增第 4 节。第 4 节的 connection 桩模拟 0.3：没有 `requestRejection`，`admit` 会抛出上述错误，并统计调用次数。
- 在仓库之外，用 DSH 0.3 真实包手动复现一次。仓库里没有 0.3 的宿主包，这一步不进自检。

## 6. 不在范围内

- 发 2.4.1、更新本机的 DSH 命令行、在自检里加对 0.3 真实包的契约检查。

## 7. 开放问题

- 无。
