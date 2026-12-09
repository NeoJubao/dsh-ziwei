# 0001：仓库内包名固定为 `@local/ziwei-workbench`，发布名只在 `dist/` 副本里改写

- 状态：已采纳
- 日期：2026-11-08（据 `docs/PUBLISHING.md` §0.7 回填，本文写于 2026-11-18）
- 决策人：Neo
- 相关：`docs/PUBLISHING.md` §0.7、§1；`scripts/release-pack.mjs`；`docs/ARCHITECTURE.md` §6

## 背景

这个插件同时有四个名字：GitHub 仓库 `NeoJubao/dsh-ziwei`、npm 发布包 `dsh-ziwei`、仓库内 `package.json` 的 `@local/ziwei-workbench`、插件显示名「紫微斗数 Pro」。维护者本机的 DSH profile 用 `link:` 挂载这个仓库，挂载认的是 `package.json` 里的 `name`。

## 决定

仓库里的 `package.json` 一直保持 `name=@local/ziwei-workbench`、`private=true`。对外发布时，由 `scripts/release-pack.mjs` 生成 `dist/` 副本，在副本里同时改写三处身份：`package.json.name`、`cordis.patch.yml` 的 `name`、`client.js` 里 `__ModuleLoader__` 的 `id`。仓库文件一个字节不改。

## 为什么没选别的

| 方案 | 没选的原因 |
|---|---|
| 仓库里直接把 `name` 改成 `dsh-ziwei` | 维护者本机正在用的插件会失效；`private=true` 也就挡不住误发布 |
| 只改 `package.json.name`，其余两处不管 | 三处漏改任何一处，都会出现“装上了但不生效”或“Host 层生效、面板不出现” |

## 后果

- 好处：本机挂载和对外发布互不影响；`private=true` 挡住了在仓库根目录误执行 `npm publish`
- 代价：第一次读代码的人会困惑包名为什么是 `@local/*`；对外发布只能用 `release-pack.mjs` 生成的副本
- 什么情况下要重新考虑：维护者不再用 `link:` 挂载本仓库
