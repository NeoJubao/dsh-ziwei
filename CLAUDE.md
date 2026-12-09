# 紫微斗数工作台（dsh-ziwei）

DSH（DeepSeek Harness）插件：确定性紫微斗数排盘，加面板内 AI 解读。单包、零运行期依赖，仓库根目录就是 npm 包根目录；对外包名 `dsh-ziwei`，仓库是公开的。

## 技术栈与结构
- Node ≥ 22，ESM，纯 JavaScript；没有 `npm install` 这一步
- Host 半 `index.js`：工具、系统提示词、路由，用 `node:vm` 加载引擎；运行时不能 `import` `@deepseek-ai/*`
- Client 半 `client.js`：由 `src/` 构建（`engine-core.js` 排盘引擎、`ziwei-core.js` 紫微师内核、`ui/` 面板（`NN-*.js` 按文件名拼接，`css/`、`i18n/` 构建时注入）、`sky.js` 首页 3D 星图（用 `vendor/three-r128.min.js`）、`lunar-data.js` 农历数据表）

## 常用命令
- 构建：`node build.mjs`，正常输出末行是 `built: engine-built.js, client.js`；改了 `src/` 必须跑
- 全量自检：`node verify/all.mjs`，正常输出末行是 `全部自检通过。`；本机没有 DSH 时加 `ZIWEI_ALLOW_SKIP=1`，跳过项标 ⚠️「已跳过，未验证」，不算通过
- 打包完整性：`node verify/pack.mjs`
- 发布计划（只打印，不写文件）：`node scripts/release-pack.mjs --dry`

## 工作方式
- 实质改动先写 spec（`docs/specs/YYYY-MM-DD_<slug>.md`，第一节是 intent），再写 plan（`docs/plans/`）。顺序是先 `/mattpocock-skills:to-spec`，再 `/mattpocock-skills:tdd`。一行级小修可以不写，但要在提交说明里写 `Trivial: 原因`
- 先用 Plan mode 出计划，我确认后再改文件
- 说“完成”之前，贴出 `node build.mjs && node verify/all.mjs` 的结果
- `src/ui/`、`src/sky.js` 的可视改动：要在 DSH 里真的打开面板，看浅色和深色、窄、中、宽三档。没看过就写“未做视觉复核”
- 排盘结果有变化时，附上受影响的用例（日期、时间、性别、经度）和改动前后的对比
- 有人说“以前是这样的”，先查 git 历史，再把它当约束
- 提交信息用 Conventional Commits 风格，一个提交只做一件事

## 禁区（CRITICAL）
- 不手改 `client.js`、`engine-built.js`：它们是构建产物，自检会逐字节比对
- 不改 `package.json` 的 `name`（`@local/ziwei-workbench`）和 `private`：本机 `link:` 挂载靠它们。发布名由 `scripts/release-pack.mjs` 在 `dist/` 副本里改写
- 不改 `~/.dsh/profiles/*`，不重启 DSH，不执行 `npm publish`：安装、重启、发布都由我手动做
- 不执行 `git push --force`、`git reset --hard`、`git rebase`、`git commit --amend`；确实需要时停下来问我
- 不提交 `.env*`、`.npmrc.local`、`*.log`、`dist/`、`audit/`；不用 `git add -f` 绕过 `.gitignore`
- 代码、fixture、截图和 issue 里不放真实生辰、姓名、经度；用黄金用例：1992-05-03 09:30，男，经度 105.97
- 不加 npm 运行期依赖；第三方代码或数据入库前，先补 `THIRD_PARTY_NOTICES.md`（Three.js 入库的决定见 `docs/adr/0004-vendored-three-for-home-scene.md`）

## 文档在哪
- 架构 `docs/ARCHITECTURE.md`；安装 `docs/INSTALL.md`；发布 `docs/PUBLISHING.md`；贡献规则 `CONTRIBUTING.md`
- 需求与设计 `docs/specs/`；实现计划 `docs/plans/`；决策 `docs/adr/`；操作手册 `docs/runbooks/`；复盘 `docs/retros/`。每个目录的 README 写了命名规则和已有文档的位置
- 界面结构约定 `docs/ui-contract/`；本目录体系建立前的设计稿 `docs/design/`
- PR 审查规则 `REVIEW.md`；历史踩坑见 README「踩过的坑」
