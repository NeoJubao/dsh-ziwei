# 实现计划：适配 DSH 0.4，并把报告进度放到侧栏

- Spec：docs/specs/2026-12-27_dsh-04-compat.md
- 分支：`NeoJubao/fix-dsh-0-4`（Orca 工作树），验证通过后快进合并到本机 `main`（Neo 已同意；不推送、不发布）
- 执行方式：单个会话

## 全局约束

- DSH 0.2.x、0.3.x 上的行为不变；判断宿主能力看接口在不在，不看版本号。
- 不加依赖，不 `import` `@deepseek-ai/*`；不动排盘引擎。
- 不碰 `~/.dsh`；真实宿主只在临时 `DSH_HOME` 里启动。

## 文件清单

| 文件 | 新建或修改 | 负责什么 |
|---|---|---|
| `index.js` | 修改 | 工作区目录兼容 0.4；截断提示用宿主给的真实上限 |
| `src/ui/26-store.js`、`src/ui/90-app.js`、`src/ui/i18n/90-app.json` | 修改 | 报告标记、侧栏行尾组件、图标尺寸 |
| `docs/detail.zh.md`、`docs/detail.en.md` | 新建 | 插件页的介绍 |
| `locale/*.json`、`package.json` | 修改 | `meta.detail`、`files`、`engines.dsh`、版本号 |
| `scripts/host-smoke.mjs` | 新建 | 真实宿主冒烟 |
| `.github/workflows/ci.yml`、`.github/workflows/dsh-next.yml` | 修改、新建 | 兼容矩阵；每周对 `@next` 跑冒烟 |
| `verify/routes-auth.mjs`、`sse-hang.mjs`、`ui-v6-store.mjs`、`ui-v6-shell.mjs`、`client-harness.mjs`、`pack.mjs`、`verify-tools.mjs` | 修改 | 自检 |
| README、CONTRIBUTING、CHANGELOG、`docs/*.md`、`docs/ui-contract/tokens.md` | 修改 | 版本范围和说明 |

## 任务

每个任务先写会失败的自检，再实现，`node build.mjs && node verify/all.mjs` 全绿后提交。

- [x] 1. 工作区目录（`fix(host)`）
- [x] 2. 截断提示的真实上限（`fix(host)`）
- [x] 3. 侧栏的报告进度和图标尺寸（`feat(sidebar)`）
- [x] 4. 插件页介绍（`docs(plugin-page)`）
- [x] 5. `verify-tools.mjs` 说明测的是哪一版（`test`）
- [x] 6. `scripts/host-smoke.mjs`，在 0.2.1-rc.5、0.3.0-rc.5、0.4.0-rc.1 上跑（`test`）；CI（`ci`）
- [x] 7. 放宽 `engines.dsh`（`fix`），第 6 步三个版本都过了才做
- [x] 8. 文档、CHANGELOG、2.6.0（`docs`、`chore(release)`）

## 审查重点

- `environments.mainDirectory` 抛错时，不能让 `/ziwei/workspace` 变成 500，也不能丢掉 id 和标题。
- 侧栏组件先于面板渲染：那时默认 store 还不存在，不能由它创建。
- 两张盘先后写报告：一份写完、另一份还在写时，显示「写报告中」。
- 有旧报告时重写失败会恢复旧报告，这种情况也要显示「报告中断」。

## 风险与回滚

- 风险：以后的 DSH 改了 `environments` 或行尾槽位，`cwd` 会变成空串，侧栏标记会不显示；面板和提问不受影响。
- 回滚办法：每个任务一个提交，单独 `git revert`。

## 验证

- 全量：`node build.mjs && node verify/all.mjs`
- 真实宿主：`node scripts/host-smoke.mjs --dsh <安装目录>`，三个版本
- 人工：真实 0.4 Web 宿主里看侧栏的几种状态（展开、收起）、面板提问、写报告时切走再回来、插件页概述；浅色和深色、窄、中、宽三档
- 留给 Neo：桌面端 App 里的效果、真实模型的回答
