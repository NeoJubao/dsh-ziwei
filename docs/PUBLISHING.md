# 发布 / Publishing

本文是维护者发布插件的手册。**普通贡献者不需要读**，也不要执行
`npm publish`、不要改本机 profile。

>

## 0. 先明确两条底线

1. **仓库里的包名不动。** `package.json` 的 `name=@local/ziwei-workbench` 与
   `private=true` 是本机 DSH profile `link:` 挂载的前提。对外发布名由
   `scripts/release-pack.mjs` 在 `dist/` 发布副本里改写，**仓库文件一个字节不改**。
2. **本机 profile 不做改动。** 发布脚本只写 `<repo>/dist/`；不碰 `~/.dsh/profiles/*`、
   不执行 `dsh plugin add`、不重启 DSH、不调用 `npm publish`。发布是独立动作。

## 0.5 发布前人工闸门（全过才可公开 / 发布）

以下各项**不由脚本代替判断**。工程侧已完成项用 `[x]`，需要人确认的保持 `[ ]`：

- [x] **README 真实截图**：2026-11-08 补入 `docs/assets/screenshot-light.png`（真实 DSH 宿主，
      浅色主题，本命盘工作台）；深色/窄屏截图待补。
- [x] **真机视觉验收**：2026-11-08 作者在真实 DSH 宿主按 `docs/design/v3-review-checklist.md`
      走查浅/深色、侧栏展开/折叠、窄屏与键盘，确认无阻塞问题（记录见 CHANGELOG / Release v1.3.1）。
      后续发现问题按 patch 版本修。
- [x] **内容再分发授权**：2026-11-08 作者确认「紫微师 / 金聚」为自有内容，可随 MIT 仓库分发
      （人设 / 九诀 / 鲲鹏 14 部分 / 红线，见 `src/ziwei-core.js` 与 `index.js` 系统提示词）。
- [x] **差分 fixture 来源确认**：`verify/fixtures/paipan-reference.json` 由自有「紫微师」产品 runner
      捕获（20 用例），作者确认可公开；如需更保守，可改用 iztro（MIT）重生成。
- [x] 私密路径脱敏：`verify/runner-path.mjs` 已改为 env / `.ziwei-runner/` / `~/ziwei-runner/`；
      内部审计底稿 已 gitignore，不进入公开仓库。
- [x] **仓库元信息确认**：owner `NeoJubao`，仓库 `https://github.com/NeoJubao/dsh-ziwei`
      （private）；发布名默认 `dsh-ziwei`；版权人 `Neo / 2026`。
      本机 `gh api user` 实际登录为 `NeoJubao`（keyring 标签显示旧名，属显示问题）。
- [x] **联系方式**：Private vulnerability reporting 已启用（`GET repos/.../private-vulnerability-reporting`
      返回 `{"enabled":true}`）；公开联系邮箱 `neo2025new@gmail.com` 已写入 README / SECURITY /
      CODE_OF_CONDUCT / package.json（注意：公开邮箱会被爬虫抓取）。
- [ ] **v1.6.0 界面真机走查**：解读抽屉「打开不自动解读 + 空态动作卡」只在无头 Chrome
      （源码 CSS + 等效标记的静态渲染）与自动断言里验过，**未在真实 DSH 宿主点过**。
      发布前需作者点一遍：亮/暗色、464 宽与窄屏满宽、键盘 Tab、两个动作真的发起请求。
- [ ] **v6 界面真机走查（2.0.0）**：作者在真实 DSH 桌面端用过 `2.0.0-dogfood.1`（2026-11-20）和
      `2.0.0-dogfood.2`（2026-11-21）两轮，反馈都已改（记录在 `docs/plans/2026-11-20_v6-polish-plan.md`）；
      2026-11-22 作者决定发布 2.0.0。**没有记录的**：浅色和深色、窄 / 中 / 宽三档、首页 3D 与静态星图的逐项走查；
      第二轮之后的两处修复（模型调不通时的说明、换模型后自动重问）没有在真实 DSH 里看过。这一格由作者勾。
- [ ] **2.1.0 真机走查**：这一版（真太阳时可选、城市表、历史对话、没校正的盘出报告）只在本机预览壳和自动断言里验过，
      **没有在真实 DSH 里看过**。要看的：重启 DSH 后在一张没校正的盘上点「重新生成」，报告能不能写完
      （真实模型会不会照新的提示词写，没有实测）；引导确认步的校正开关、生辰表单的「真太阳时」、历史对话列表，
      浅色和深色、窄 / 中 / 宽三档。这一格由作者勾。
- [ ] **2.2.0 真机走查**：起课的第一版作者在真实 DSH 里用过（2026-12-03）；按反馈改完的这一版（盘名在输入框里、点星球先选中、
      点空白收起、连线透出来、入口改名）只在本机预览壳和自动断言里验过。要看的：长按紫微天仪起课、两张盘之间选中和进入、
      点空白处收掉结果、命盘页选宫后的连线，浅色和深色、窄 / 中 / 宽三档；点「先讲讲这一课」后真实模型怎么读、会不会反问一句。
      这一格由作者勾。
- [ ] **2.3.0 真机走查**：这一版（县级出生地、城市那一步不拦人、紫微师面板拖宽和放大、1986–1991 年夏令时）只在本机预览壳和自动断言里验过；
      2026-12-09 作者的桌面端（DSH 0.2.2-rc.5）从仓库加载过发布前的构建，Host 半启动正常，面板有没有逐项看过没有记录。
      要看的：引导问答里填县名、重名的区、查不到的名字；1986–1991 年夏天的钟点在确认步和生辰表单里的夏令时说明和开关，
      中宫的「夏令时」一项；拖紫微师的左边缘、放大和还原，拖到主区域换成窄档排法；会话里让 agent 带 `dst` 调 `ziwei_paipan`。
      浅色和深色、窄 / 中 / 宽三档。这一格由作者勾。
- [ ] **2.6.0 真机走查**：真实的 DSH 0.4.0-rc.1 Web 宿主里看过（2026-12-27，本机假模型）：侧栏的「写报告中」「报告好了」「报告中断」和收起时的小点、
      面板提问、插件页概述，浅色和深色、窄 / 中 / 宽三档。**桌面端 App 里没有看过**，也没有接真实模型。要看的：重启 DSH 后侧栏重新出现「紫微斗数」，
      面板里发一句话能答；写完整报告时切到别的会话，侧栏的字对不对。这一格由作者勾。
- [ ] **2.5.0 真机走查**：DSH 0.3 下面板能发消息、诊断日志写在 `~/.dsh/logs/ziwei-workbench/`、写完一问 Host 不卡，这三项作者在真实 DSH 0.3.0-rc.1
      里用过（2026-12-14）。紫微师的层标签（三种状态、点掉和恢复、气泡下的层）和会话里 `ziwei_paipan` 的「按农历年」只在本机预览壳和自动断言里验过，
      发布前由作者在真实 DSH 里看一次：本命页签问「你拿下流月的盘再看看」、流月页签点 ✕ 再换页签、浅色和深色。这一格由作者勾。
- [ ] **2.4.0 真机走查**：「存为 PDF」只在本机无界面 Chrome、预览壳和自动断言里验过。要看的：DSH 桌面端在报告页点「存为 PDF」
      会不会弹出系统打印窗口（Electron 里是不是放行 `print()`），选「存储为 PDF」存下来的文件中文对不对、能不能复制；
      打印窗口里点取消之后面板是否正常。浅色和深色、窄 / 中 / 宽三档的底栏。这一格由作者勾。
- [x] **干净环境安装冒烟（配置层）**：2026-11-08 用 `DSH_HOME=/tmp/dsh-smoke-home` 新建 `smoke` profile，
      对发布 tarball 执行 `dsh plugin --profile smoke add <tgz>`，`dsh --profile smoke --dump-config`
      已出现 `# == dsh-ziwei` 与 bundle 行；**未做 GUI 启动/点击**。
      正式发布前建议再做一次带界面的启动冒烟（同样用临时 DSH_HOME，不碰现有 profile）。

## 0.6 远端仓库状态（2026-11-08）

- 本地 `git init -b main`，首次提交 `75ec44f`；`audit/`、`dist/`、`*.log`、`.ref/`、
  `.ziwei-runner/` 均被 gitignore，未入库（62 文件 / 约 2.35 万行）。
- 仓库已从 private 转为 **public**：`https://github.com/NeoJubao/dsh-ziwei`（2026-11-08）。
- 公开版本：**v1.3.0**（首个公开 tag）、**v1.3.1**（首个 npm 发布版）、**v1.3.2**（四柱月柱
  默认口径修复）。三个 tag 均已推远端，GitHub Release 均含 tarball 附件。
- 其后陆续发布 **v1.3.3 / v1.4.0 / v1.5.0 / v1.5.1 / v1.5.2**（2026-11-08），远端 tag 与
  GitHub Release 齐全，`v1.5.2` 为 npm 与 Release 的 Latest。
- **npm 已发布 `dsh-ziwei@1.5.2`**（latest，2026-11-08，publisher `neomemoryai`，周下载约 1.1k）：
  含 1.3.3 旧缓存月柱迁移、1.4.0 手动「检查更新」、1.5.0 格局摘要、1.5.1/1.5.2 左栏顺序修复。
- **npm 已发布 `dsh-ziwei@1.6.0`**（latest，2026-11-15；tag `v1.6.0` 与 GitHub Release 齐全）：
  界面 v3.2 / v3.3（抽屉不再自动解读、空态动作卡、报告表格渲染）与关于 / README / 报告落款署名。
- **npm 已发布 `dsh-ziwei@2.0.0`**（2026-11-22；tag `v2.0.0` 与 GitHub Release 齐全）：界面 v6。发布提交在 `feature/v6-redesign`，`main` 快进到它之后打 `v2.0.0`、
  建 GitHub Release（附 tarball，sha256 写在 Release 说明里）。最后一步由作者执行：
  `npm publish dist/dsh-ziwei/dsh-ziwei-2.0.0.tgz --access public`（需 2FA。2026-11-22 这台机器的 npm 没有登录，仓库也没有配置 `release.yml` 要的 `RELEASE_ENABLED` 变量和 `npm-publish` 环境，所以只有这一条路）。
  registry 记录的发布时间是 2026-11-22T04:25Z（2026-11-26 查到的）；§4 的第 2、3 步有没有做没有记录。
- **npm 已发布 `dsh-ziwei@2.1.0`**（latest，2026-11-26；tag `v2.1.0` 与 GitHub Release 齐全）：真太阳时可选、出生城市补全、按命盘的历史对话。
  发布提交在 `feat/chat-history`（它叠在 `feat/solar-time-option` 上，两个功能都在）。顺序和 2.0.0 一样：推分支、手动触发 CI
  （三平台 × Node 22/24 全绿，run `45792378022`），`main` 快进到发布提交，打 `v2.1.0`、建 GitHub Release（附 tarball，sha256 写在
  Release 说明里），最后作者在本机 `npm publish dist/dsh-ziwei/dsh-ziwei-2.1.0.tgz --access public`。
  发布后查过：registry 上 `latest` 是 2.1.0，包的 shasum 和 integrity 与本机打出的 tarball（也就是 Release 的附件）一致。
  §4 的第 2、3 步（装进一次性 profile、启动确认）没有做；§0.5 的「2.1.0 真机走查」也还没有勾。
- **npm 已发布 `dsh-ziwei@2.2.0`**（2026-12-05；tag `v2.2.0` 与 GitHub Release 齐全）：起课（小六壬时课）、首页先选中再进入、命盘连线、入口改名为「紫微斗数」。
  发布提交在 `feat/xiaoliuren-cast`，顺序和前两版一样；tag 和 GitHub Release 是 2026-12-03 建的，作者后来在本机执行的 `npm publish`
  （registry 记录的时间是 2026-12-05T07:18Z，2026-12-09 查到的）。§4 的第 2、3 步有没有做没有记录。
  README 的截图 2026-12-04 重拍过，那个提交随 2.3.0 一起进 `main`。
- **npm 已发布 `dsh-ziwei@2.3.0`**（latest，2026-12-09；tag `v2.3.0` 与 GitHub Release 齐全）：出生地认到县级、城市那一步不拦人、紫微师面板可以拖宽和放大、去掉「在新会话里继续」、
  1986–1991 年夏令时。发布提交在 `feat/novice-feedback`，顺序和前几版一样：推分支、跑 CI，`main` 快进到发布提交，打 `v2.3.0`、建 GitHub Release
  （附 tarball，sha256 写在 Release 说明里），作者在本机执行的 `npm publish`（registry 记录的时间是 2026-12-09T08:48Z，当天查到的）。
  §4 的第 2、3 步有没有做没有记录。README「界面预览」的截图还是 2.2.0 的，要重拍。
- **npm 已发布 `dsh-ziwei@2.4.0`**（latest，registry 记录的时间是 2026-12-10T16:52Z，2026-12-14 查到的；tag `v2.4.0` 与 GitHub Release 齐全）：报告页「存为 PDF」（系统打印窗口，文字能复制、中文不乱码），原来的「下载报告」改名「下载网页版」。
  只改了面板这一半。发布提交在 `NeoJubao/feature-report-pdf-download`，顺序和前几版一样；这一版在打 tag 之前多一道：
  作者先在真实 DSH 桌面端点一次「存为 PDF」，确认弹出打印窗口。`npm publish dist/dsh-ziwei/dsh-ziwei-2.4.0.tgz --access public` 由作者执行。
- **npm 已发布 `dsh-ziwei@2.5.0`**（registry 记录的时间是 2026-12-14T15:49Z；npm 上的 shasum 和 integrity 与本机打出的 tarball、也就是 Release 的附件一致；tag `v2.5.0` 与 GitHub Release 齐全）：支持 DSH 0.3（路由用 webServer 交来的 Peer）、诊断日志改到 `~/.dsh/logs/ziwei-workbench/` 并异步写、
  紫微师按正在看的那一层回答（层标签、问题里的时间词）、流年和虚岁按农历年。Host 半和面板都改了。发布提交在 `chore/release-2.5.0`，顺序和前几版一样；
  CI run `49325024247` 全绿后 `main` 快进到发布提交 `355f828`，作者在本机执行 `npm publish`（第一次报 E404，是本机 npm 登录失效，`npm login` 后重发成功），
  之后打签名 tag `v2.5.0`、建 GitHub Release（附 tarball，sha256 写在 Release 说明里）。§0.5 的「2.5.0 真机走查」由作者勾。
- **npm 已发布 `dsh-ziwei@2.6.0`**（latest，registry 记录的时间是 2026-12-27T15:00Z；从 npm 下载的包和本机打出的 tarball、也就是 Release 的附件逐字节相同；tag `v2.6.0` 与 GitHub Release 齐全）：
  支持 DSH 0.4、侧栏显示报告进度、插件页有单独的介绍。Host 半和面板都改了。发布提交是 `180f6a9`，在 `NeoJubao/fix-dsh-0-4`。这一次先把 `main` 快进并推送，再看 CI
  （run `52124697744` 三平台全绿；`dsh-next.yml` 手动跑了一次，run `52124735230`，16 项全过），然后作者在本机执行 `npm publish`。
  npm 回的是 202「正在处理」，约 3 分钟后才查得到，期间 404 不用重发。之后打签名 tag、建 GitHub Release。§0.5 的「2.6.0 真机走查」由作者勾。
- **从 1.x 升到 2.0.0 的路径没有实测**：1.6.0 面板里「检查更新」给的命令是 `dsh plugin … update dsh-ziwei`，
  它会不会越过 profile 里记下的 1.x 范围不确定；README、INSTALL、CHANGELOG 里写的是显式安装 `dsh-ziwei@2.0.0`。
- **CI 已绿**：三平台 × Node 22/24（run `42480774977`，workflow `ci.yml`）；
  Windows 的两处兼容问题（动态 import 的 file:// URL、npm.cmd 调用）已在主分支修复。
- 已加 topics：`dsh-plugin`、`dsh`、`deepseek-harness`、`ziwei`、`ziwei-doushu`。
- 发布 tarball 由 `node scripts/release-pack.mjs` 生成（`dist/`，gitignored）。
- 真机验收（v1.3.1 基线）、真实截图、私密漏洞报告均已完成；v1.6.0 的界面走查见 §0.5 待办。
- **DSH 插件市场提交**：2026-11-08 已向 dsh-plugin.org 提交收录 issue
  `https://github.com/dshplugin/dsh-plugin-hub/issues/682`（含 repo / 一句话价值 / 分类 /
  安装命令 / npm 包 / License / 自检项）。审核与索引刷新由对方流程决定。
- **awesome-dsh-plugin / dshmarket.com**：其规则要求仓库满 1 天，本仓库创建于 2026-11-08，
  需次日再提 PR（文件格式 `data/plugins/<owner>__<repo>.yml`，category: ui）。

## 0.7 命名分层（为什么仓库叫 dsh-ziwei，而 package.json 还叫 @local/*）

DSH 社区里插件命名没有强制前缀：既有 `dsh-plugin-<name>`，也有很多直接用 `dsh-<name>`
（GitHub topic `dsh-plugin` 才是官方推荐的发现方式）。本项目从 2026-11-08 起统一用短名
`dsh-ziwei`（作者决定）。插件显示名从 2026-12-03 起是「紫微斗数」（之前叫「紫微斗数 Pro」）。四个名字各有用途，不要混：

| 层 | 名字 | 作用 | 是否对外 |
|---|---|---|---|
| GitHub 仓库 | `NeoJubao/dsh-ziwei` | 代码托管与发现 | 是 |
| npm 发布包 | `dsh-ziwei` | `dsh plugin add` / 插件索引 | 是 |
| 仓库内 package.json | `@local/ziwei-workbench`（`private: true`） | 本机 profile `link:` 挂载的前提；**不能改**，改了正在用的插件会失效 | 否 |
| 插件显示名 | 紫微斗数（侧栏入口，`src/ui/i18n/00-common.json`）/ 紫微斗数工作台（Plugins 页，`locale/*.json`） | Plugins 页、侧栏入口 | 是 |

发布脚本会在 `dist/` 副本里把仓库内包名改写成 npm 发布名，并同步 `cordis.patch.yml` 与
`client.js` 的模块 id；仓库文件一个字节不改。

## 1. 发布包名

二选一，本仓库默认选 **A**：

| 方案 | 名字 | 优缺点 |
| --- | --- | --- |
| **A（默认）** | `dsh-ziwei` | 无 scope，任何有 npm 账号的人都能直接发布；短、好记，配合 GitHub topic `dsh-plugin` 被发现 |
| B | `@neojubao/dsh-ziwei` | 需要拥有对应 npm scope；适合作者名下多插件统一管理 |

切换方式：`node scripts/release-pack.mjs --name @neojubao/dsh-ziwei`，
或修改脚本顶部 `DEFAULT_PUBLISH_NAME`。显示名与图标不取决于包名：
Plugins 页和插件索引读的是 `locale/*.json` 的 `meta.title/meta.description` 与 `icon`。

## 2. 生成发布副本

```bash
# 1) 先构建（产物提交进仓库；npm pack 前必须是最新产物）
node build.mjs

# 2) 只打印计划，不写任何文件、不执行 npm pack
node scripts/release-pack.mjs --dry

# 3) 真正生成 dist/ 并打包 tarball（仍不发布）
node scripts/release-pack.mjs
```

脚本会做这些事：

- 按 `package.json.files`（含目录与 `dir/*.ext` glob）+ 必附文件复制到
  `dist/<发布包名>/`，必附 `README.md`、`LICENSE`、`THIRD_PARTY_NOTICES.md`、`CHANGELOG.md`；
- 发布副本里改写：`name` → 发布名、`private` → `false`、`publishConfig.access` → `public`、
  `files` 增补必附文件；
- 同步改写三处身份（漏一处就会「装上了不生效」）：
  1. `package.json.name`
  2. `cordis.patch.yml` 的 `name:`
  3. `client.js` 里 `__ModuleLoader__` 的 `id:`（DSH 用解析后的包名标识浏览器模块）
- 校验：`LICENSE` 是 MIT、`THIRD_PARTY_NOTICES.md` 含 solarlunar ISC 全文标记
  （`solarlunar`/`ISC`/`yize`/`3.1.0`）、README 与 docs 无本机绝对路径、
  `dsh.bundle`/`dsh.client`/`dsh.manifestVersion` 齐全；
- 执行 `npm pack` 生成 tarball（**不执行 `npm publish`**）。

> **在干净的检出里打包。** 脚本从工作区拷文件，不看 git：工作区有没提交的改动时，它们会一起进发布包，
> 包就和 tag 上的提交对不上了。稳妥的做法是另外克隆一份（或 `git worktree add`）到 tag 上，在那里
> `node build.mjs && node verify/all.mjs && node scripts/release-pack.mjs`，再把 `dist/<包名>/` 拷回来。

产物示例：

```text
dist/dsh-ziwei/
├── package.json          # 发布名 / private=false / access=public
├── cordis.patch.yml      # name 已同步
├── client.js             # 模块 id 已同步
├── index.js, engine-built.js, src/…, locale/…, icon.svg
├── LICENSE, THIRD_PARTY_NOTICES.md, README.md, CHANGELOG.md
└── dsh-ziwei-1.2.0.tgz
```

## 3. 发布前必须完成的一次性配置（npm OIDC）

发布工作流 `.github/workflows/release.yml` **默认不会执行**：它需要人工触发 +
人工确认 + 以下配置全部就位。缺任何一项，它都不会发布任何东西。

1. **npm Trusted Publishing**：在 npmjs.com 打开该包 → Settings → Publishing access →
   Trusted Publisher 选 GitHub Actions，填：
   - Organization or user：`<GitHub owner>`
   - Repository：`ziwei-workbench`
   - Workflow filename：`release.yml`
   - Environment：`npm-publish`
   （即 OIDC 发布，不使用长期 npm token。）
2. **GitHub Environment**：仓库 → Settings → Environments → 新建 `npm-publish`，
   配置 **Required reviewers**（发布前必须有人点批准）。
3. **仓库 Variables**：Settings → Variables → 新建 `RELEASE_ENABLED = 1`。
4. **版本与标签**：把 `package.json` 的 `version` 升到本次发布版本（SemVer，
   由维护者决定；**当前仓库保持 1.2.0 不受发布流程影响**），然后：
   ```bash
   git tag -a v<version> -m "v<version>"
   git push origin v<version>
   ```
5. **Actions 权限**：release.yml 已声明 `id-token: write` + `contents: write`；
   若组织策略禁用了 OIDC，需要组织管理员放行。

### 触发发布

GitHub → Actions → **Release** → Run workflow：

- `confirm` 输入 `PUBLISH`（其他值直接跳过）；
- `npm_tag` 默认 `latest`（预发可填 `next` / `alpha`）。

工作流会：构建 → 全量自检（`ZIWEI_ALLOW_SKIP=1`，只让 verify-tools 在无 DSH 的
runner 上标「已跳过」）→ 生成 dist 发布副本 → 校验 `v<version>` 标签在 HEAD 上 →
`npm publish ./dist/<包名> --provenance --access public` → 创建 GitHub Release。

### 手动发布（备用路径）

如果暂时不配 OIDC，也可以在可信机器上手动执行（需要 npm 2FA 与发布权限）：

```bash
node build.mjs
node scripts/release-pack.mjs
npm publish "./dist/dsh-ziwei" --access public
```

> 手动发布没有 `--provenance` 证明，安全性弱于 OIDC；发布后建议在 npm 页面补上
> Trusted Publishing，后续版本走 workflow。

两处容易看错的现象（2026-11-26 发 2.1.0 时遇到）：

- `npm publish` 报 `E404 … PUT https://registry.npmjs.org/dsh-ziwei`，说包不存在或没有权限：多半是本机 npm 的登录失效了。
  `npm whoami` 返回 401 就是这种情况（registry 对没有权限的发布请求回 404）。重新 `npm login` 再发。
- 发布命令成功退出之后，registry 上不一定马上查得到：那次发布请求拿到的是 `202`，新版本大约两分半钟后才出现在
  `npm view` 和 registry 接口里。先等几分钟再判断有没有发上去。

## 4. 发布后验证

```bash
# 1) npm 上确实有该版本
npm view dsh-ziwei version dist-tags

# 2) 装进一个一次性 profile 并确认 bundle 层生效（不要用生产 profile）
dsh plugin --profile oss-test add dsh-ziwei@<version>
dsh --profile oss-test --dump-config | grep -F "# == dsh-ziwei"

# 3) 启动一次，确认侧栏出现「紫微斗数」
```

## 5.（可选）自建 format-1 插件索引

DSH 没有官方插件市场，但 `plugin_market` / Plugins → Discover 支持第三方索引：
一份 **format-1 JSON**，source 只支持 npm 或 git(commit pin)。

最小示例（字段以官方 `dsh-plugin-market-index` 为准，`publishTimestamp` 用毫秒时间戳）：

```json
{
  "format": 1,
  "title": "Zi Wei Dou Shu Workbench",
  "description": "紫微斗数排盘工作台（DSH 插件）",
  "metadata": { "categories": ["astrology"], "labels": ["ziwei"], "sortKeys": ["ziwei-workbench"] },
  "plugins": [
    {
      "name": "dsh-ziwei",
      "title": "紫微斗数工作台",
      "icon": "https://example.com/icon.svg",
      "author": "Neo",
      "homepage": "https://github.com/NeoJubao/dsh-ziwei#readme",
      "repository": "https://github.com/NeoJubao/dsh-ziwei",
      "metadata": { "categories": ["astrology"], "labels": ["ziwei"] },
      "dist-tags": { "latest": "1.2.0" },
      "versions": [
        {
          "version": "1.2.0",
          "publishTimestamp": 0,
          "source": { "type": "npm" },
          "engines": { "dsh": ">=0.2.1-rc.5 <0.5.0" }
        }
      ]
    }
  ]
}
```

托管建议：

- 静态托管（GitHub Pages / 对象存储）都可以；**Host 不跟随重定向、默认 15s 超时、
  最大 128MiB**，GitHub Pages 在慢网络下可能超时。
- 社区常用做法：把 `index.json` 作为 npm 包发布，用 jsDelivr 托管
  （`https://cdn.jsdelivr.net/npm/<pkg>/index.json`），绕开 15s 限制。
- 用户侧：Plugins → Discover → Add index source → 填 URL → 安装 → 手动重启。

## 6. GitHub 仓库设置（发布后）

- **Description**：一句话（含「DSH 插件」「紫微斗数」）。
- **Topics**：`dsh-plugin`（官方用来发现插件）、`deepseek-harness`、`ziwei`、`doushu`、`astrology`。
  官方 CONTRIBUTING 明确把「给仓库加 `dsh-plugin` topic」列为主推的社区贡献方式。
- **Security**：开启 GitHub Security Advisories（`SECURITY.md` 的私密报告入口依赖它）。
- **Releases**：release.yml 会用 `gh release create` 创建 Release 与 tarball 附件。

## 7. 发布前 checklist

- [ ] `node build.mjs && node verify/all.mjs` 全绿（CI 里 `verify-tools` 在无 DSH 环境会标「已跳过」，属预期）
- [ ] `node scripts/release-pack.mjs --dry` 通过（README/docs 无本机绝对路径、notices 标记齐全）
- [ ] `engines.dsh` 覆盖本次声明支持的 DSH 版本；兼容性表已更新
- [ ] `node scripts/host-smoke.mjs --install <版本>` 在范围的下限和范围内每个 0.x 的最新版上全过
- [ ] `cordis.patch.yml` 的 `name` 与发布包名一致（发布副本由脚本自动改，检查 `dist/` 里的内容）
- [ ] `client.js` 的模块 `id` 与发布包名一致（同上）
- [ ] `locale/en.json` + `locale/zh.json` 的 `meta.title/description/detail` 齐全，`docs/detail.*.md` 和这一版的功能对得上
- [ ] `THIRD_PARTY_NOTICES.md` 含 solarlunar ISC 全文与 three.js r128 MIT 全文（`client.js` 里拼着 Three.js）；`LICENSE` 年份/署名正确
- [ ] README 无本机路径、无内部产品名；截图/录屏是当前版本（暂缺时已明确标注「待补」）
- [ ] `npm pack` 文件清单无日志、无 `.ref`、无私有目录（`verify/pack.mjs` 有断言）
- [ ] 版本号已升、`v<version>` 标签已推送；npm Trusted Publisher / Environment / Variables 已配置
- [ ] 发布后按第 4 节在一个**一次性 profile** 里验证安装与层生效
