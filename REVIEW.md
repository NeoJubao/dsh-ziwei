# 审查规则

写给 AI 审查者（PR 上的 Claude Code Review、异构模型二审、Matt 的 code-review）。本地 `/code-review` 不读本文件，所有审查者都必须遵守的规则写在 `CLAUDE.md`。发起异构模型二审时，把本文件一起交给它。

## 风险分级

| 级别 | 什么样的改动 | 合并前必须的检查 | 谁能批准 |
|---|---|---|---|
| L0 | 文档、注释、截图、`docs/design/` 历史稿 | CI 通过 | 作者本人 |
| L1 | 面板界面（`src/ui/`、`src/sky.js`）、解读提示词措辞、`locale/*.json` 文案、新增自检脚本 | L0 + 本地 `node build.mjs && node verify/all.mjs` 全绿 + 内置 `/code-review`；界面改动附浅色和深色截图，写明看过哪些状态 | 维护者 |
| L2 | 排盘口径（`src/engine-core.js`、`src/lunar-data.js`、`verify/fixtures/`）、紫微师内核（`src/ziwei-core.js`）、Host 路由与鉴权（`index.js`）、`package.json` 的 `exports` / `files` / `engines` / `dsh`、`cordis.patch.yml`、CI 与发布工作流、`scripts/release-pack.mjs` | L1 + 另一个模型家族独立二审；改路由或鉴权时加 `/security-review`；排盘结果有变化时附受影响用例和前后对比 | 维护者 |
| L3 | 对外不可逆或会改写用户本机数据：npm 发布与 dist-tag、本机记录格式迁移（`ziwei-pro.readings.v2` 等 localStorage 键或结构）、重新捕获差分 fixture（会改变“与来源产品一致”的基准） | L2 + 回滚方案（旧记录能读回、发布版本能 deprecate）+ `docs/PUBLISHING.md` §7 发布前清单 | 维护者 + 一位没参与编写的人；一人团队走例外流程：隔一晚再看、二审高危项全部处理、回滚演练过 |

- 拿不准级别时，按高的算
- 写代码的 agent 不能批准、也不能合并自己的 PR

## 什么算 Important

只有下面几类问题标 Important，阻塞合并：

- 排盘结果错误，或与来源产品不一致却没有说明
- Host 路由绕过 `requestRejection` / owner 校验，非 owner Peer 能借道调用 LLM 或建会话
- 日志、诊断文件或报错里出现用户生辰、姓名或会话内容
- 发布副本的三处身份（`package.json.name`、`cordis.patch.yml` 的 `name`、`client.js` 的模块 id）不一致
- 旧版本的本机记录读不回，或迁移会丢数据
- 新增运行期依赖，或 Host 半 `import` 了 `@deepseek-ai/*`

风格、命名、重构建议最多算 Nit。

## 每次都要检查

- 新增或修改的路由走同一套鉴权，`verify/routes-auth.mjs` 有对应断言
- `interpret-diag.log` 只记录模型、档位、预算、结束原因、用量
- `locale/zh.json` 与 `locale/en.json` 的键保持一致
- 改了 localStorage 键或记录结构：有迁移，旧记录能读回，设置里的“清除本机记录”仍能清干净
- `docs/ui-contract/audit-baseline.json` 的欠账数只许减少；增加要说明原因
- 差分 fixture（`verify/fixtures/paipan-reference.json`）有变化时，说明是用哪个来源版本重新捕获的
- 代码、fixture、截图里没有真实生辰、姓名、经度
- 引入第三方代码或数据时，`THIRD_PARTY_NOTICES.md` 已补全原始许可证

## 不要报告

- CI 已经检查的：构建可复现（产物与源码一致）、`verify/all.mjs` 九组自检、打包完整性
- 生成文件 `client.js`、`engine-built.js`：审查 `src/` 里对应的改动即可
- `src/lunar-data.js` 的数据表内容：它由 `scripts/vendor-lunar-data.mjs` 生成，只审脚本
- `docs/assets/` 里的图片

## Nit 上限

每次审查最多报 5 条 Nit。

## 证据要求

关于代码行为的结论，要给出“文件:行号”，不能只凭命名推断。
