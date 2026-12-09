# 操作手册（runbooks）

跟代码绑定的操作步骤放在仓库里，和代码一起改：代码改了，手册在同一个 PR 里跟着改。新写的操作手册放在本目录，命名 `<操作>.md`（例如 `recapture-fixture.md`）。

## 已有的操作手册

下面几份写于本目录建立之前，原地保留，不搬家（README、CONTRIBUTING、工作流和外部链接都指向现在的路径）：

| 操作 | 在哪 | 谁来执行 |
|---|---|---|
| 安装、更新、卸载插件 | `docs/INSTALL.md` | 用户或维护者手动执行；agent 不改 `~/.dsh/profiles/*`，不重启 DSH |
| 生成发布副本、npm 发布、发布后验证、发布前清单 | `docs/PUBLISHING.md`（清单在 §7） | 维护者；`.github/workflows/release.yml` 需要人工输入 `PUBLISH` 并通过环境审批 |
| 重新捕获差分 fixture | `CONTRIBUTING.md`「关于 `ZIWEI_ALLOW_SKIP=1`」：`node verify/diff-runner.mjs --write-fixture` | 只在装有来源产品 runner 的维护者机器上执行 |
| 重新生成农历数据表 | `docs/ARCHITECTURE.md` §4：`scripts/vendor-lunar-data.mjs` | 维护者；换了数据来源或版本时，同步更新 `THIRD_PARTY_NOTICES.md` |
| 人眼验收界面 | `docs/design/v3-review-checklist.md`、`.github/PULL_REQUEST_TEMPLATE.md` 的「UI 改动」一节 | 维护者在 DSH 里真机查看 |
