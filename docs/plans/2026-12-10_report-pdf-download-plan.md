# 实现计划：报告存为 PDF

- Spec：[docs/specs/2026-12-10_report-pdf-download.md](../specs/2026-12-10_report-pdf-download.md)
- 分支：`NeoJubao/feature-report-pdf-download`（Orca 建的工作树）
- 执行方式：单个会话，一个任务一个提交。Neo 2026-12-10 在 Plan mode 里批准了计划，并说了「发包」。

## 全局约束

- 不手改 `client.js`、`engine-built.js`；自检过了再 `node build.mjs`。
- 只改 Client 半；导出的网页版逐字节不变。
- 50–90 段注释之外不写中文；界面文字走 `src/ui/i18n/85-report.json`。
- 打印用的 iframe 挂在面板里，不挂 `document.body`；`sandbox` 只给 `allow-same-origin allow-modals`。
- 不提交工作区里多出来的 `pnpm-lock.yaml`。
- `npm publish` 由 Neo 做；推送、tag、Release 按下面「发布」一节的顺序，打 tag 之前等 Neo 在 DSH 里确认。

## 文件清单

| 文件 | 新建或修改 | 负责什么 |
|---|---|---|
| `src/ui/85-reportview.js` | 修改 | `rvFileBase`、`rvPrintPdf`、iframe 的生命周期、底栏按钮 |
| `src/ui/30-report.js` | 修改 | `buildReportHtml` 的 `{ script: false }`（实现时在真实 Chromium 里看到控制台报「脚本被拦」，才加上的） |
| `verify/ui-v6-report.mjs` | 修改 | `{ script: false }` 只去掉脚本，默认输出不变 |
| `src/ui/i18n/85-report.json` | 修改 | 新增五个键，`rvDownload` 改名 |
| `verify/ui-v6-reportview.mjs` | 修改 | 存为 PDF 的断言，网页版下载改按钮名 |
| `client.js` | 构建产物 | `node build.mjs` 重新生成 |
| `docs/ui-contract/layout.md`、`docs/ARCHITECTURE.md`、`README.md` | 修改 | REPORT_TOC 的内容、报告导出一节、功能说明 |
| `CHANGELOG.md`、`package.json`（版本号）、`docs/PUBLISHING.md` | 修改 | 2.4.0 |

## 任务

### 任务 0：确认打印出来的 PDF 可用（已做，2026-12-10）

- [x] 用本机无界面 Chrome 的 `Page.printToPDF` 打印黄金用例的长报告（不打印背景），结果见 spec §4.1。

### 任务 1：存为 PDF

- [ ] 在 `verify/ui-v6-reportview.mjs` 写失败的断言（spec §3 每一条一个），网页版下载改用「下载网页版」。
- [ ] `node verify/ui-v6.mjs`，确认新断言失败、其余照旧。
- [ ] 实现 `rvFileBase`、`rvPrintPdf`、`ReportToc` 的改动和字典。
- [ ] `node verify/ui-v6.mjs` 全绿 → `node build.mjs && node verify/all.mjs` → `node scripts/audit-ui.mjs --profile v6`。
- [ ] 用无界面 Chrome 装载构建好的 `client.js`，在真实 DOM 里点「存为 PDF」：确认 iframe 的属性、标题、`print()` 被调用；再把 iframe 里的文档用 `Page.printToPDF` 打一遍，和任务 0 的结果比较。
- [ ] 用预览壳做视觉复核：浅色和深色 × 窄 / 中 / 宽，看底栏按钮和提示。
- [ ] 提交 `feat(report): save the report as PDF via the system print dialog`（源码、字典、自检、`client.js`）。

### 任务 2：文档

- [ ] `docs/ui-contract/layout.md` REPORT_TOC 一行，`docs/ARCHITECTURE.md` 报告导出，README 功能说明。
- [ ] 提交 `docs: describe saving the report as PDF`。

### 任务 3：发布 2.4.0

- [ ] `package.json` 版本号、CHANGELOG、`docs/PUBLISHING.md`。
- [ ] 在 scratchpad 的干净克隆里预演：Node 24 / 22、`TZ=UTC`、Docker 跑 Linux（`ZIWEI_ALLOW_SKIP=1`），`node scripts/release-pack.mjs`，解开 tarball 跑包检查。
- [ ] 提交 `chore(release): 2.4.0`，推分支，`gh workflow run ci.yml`，三个系统都绿后快进推到 `main`。
- [ ] **停下来请 Neo 在 DSH 里点一次「存为 PDF」**：桌面端挂的是主检出，他拉一下 `main` 再刷新面板就行，Host 没改不用重启。
- [ ] 他确认后：签名 tag `v2.4.0` → GitHub Release（附 tarball 和 sha256）。`npm publish` 留给他。

## 审查重点

- `print()` 是同步阻塞的（Chromium、Electron 都是），所以 iframe 在 `afterprint` 里撤。不要在 `print()` 返回之前撤，否则在异步实现的环境里打印会断。
- 提示要在 `print()` 之前出：`print()` 一阻塞，界面就不刷新了。点击时就出，iframe 加载要一个任务以上的时间，正好让提示先画出来。
- `beforeprint` 是在打印窗口出来之前触发的；用户取消时可能不会有 `afterprint`。所以 `print()` 返回后，如果 iframe 还在，就留到下一次打印或卸载时再撤。
- 面板卸载时（切到别的面板）要撤掉 iframe，不留游离节点。

## 风险与回滚

- 风险：DSH 桌面端拦了打印。表现是点了没有打印窗口，只出「这里不允许打印」的错误提示，「下载网页版」照常能用。
- 回滚办法：撤掉「存为 PDF」那一个按钮即可，网页版下载不受影响。

## 验证

- 全量：`node build.mjs && node verify/all.mjs`，`node scripts/audit-ui.mjs --profile v6`。
- 人工：预览壳的六种组合；Neo 在 DSH 桌面端点一次。
