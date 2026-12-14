# 诊断日志搬出插件目录、改成异步写

- 状态：已确认（Neo，2026-12-14，选了「换位置 + 异步写」）
- Issue：无（真机故障）
- 计划：docs/plans/2026-12-14_diag-log-off-main-thread-plan.md

## 1. Intent

- 要做什么：Host 半的两个诊断日志（`host-diag.log`、`interpret-diag.log`）改为：
  - 写到 `~/.dsh/logs/ziwei-workbench/`，不再写进插件目录；
  - 改成异步写入，不等结果、不抛错。
- 为什么：2026-12-14 真机故障。
  - 现场：仓库在 iCloud 同步的 `~/Documents` 里，开着「优化存储」，`interpret-diag.log` 被换成了只占位、内容在云端的文件。
  - 卡死经过：面板答完一问后，Host 用 `appendFileSync` 写这一行。写之前要先从 iCloud 下载，下载卡住，Host 主线程就一直停在同步 `open()` 上（`sample` 看到 `uv_fs_open → __open`）。
  - 后果：整个 DSH Host 不再响应，面板每次提问都是「Failed to fetch」，诊断行也没写进去。
  - 为什么会碰上：以 `link:` 装载时插件目录就是仓库，被换出的风险一直存在。
- 约束：
  - 日志内容和格式不变（`interpret-diag.log` 仍是每次解读一行）；
  - `ZIWEI_DIAG=0` 仍然关闭全部诊断；
  - 写日志失败不影响主流程；
  - 不加依赖。
- 不做什么：
  - 不迁移旧位置的日志文件（旧文件本来就被 `.gitignore` 忽略，可以手动删除）；
  - 启动时用 `readFileSync` 读 `package.json`、`engine-built.js`、`src/ziwei-core.js` 的写法不改（只在装载时执行一次，而且 Host 本来就要从同一个目录加载 `index.js`）；
  - 不处理「仓库放在 iCloud 里」这件事本身，这由 Neo 决定。
- 成功指标：
  - `index.js` 里不再有同步写文件（`appendFileSync` / `writeFileSync`）；
  - 自检确认日志写在新目录、写入是异步的、写不进去也不会抛错或卡住请求。

## 2. 用户故事

1. 作为面板用户，我希望不会因为插件写一行诊断日志，整个 DSH 就卡住不动。
2. 作为维护者，我希望排查问题时诊断日志总在固定的位置（`~/.dsh/logs/ziwei-workbench/`），不管插件是用 link 挂载还是从 npm 安装的。

## 3. 验收标准

- `index.js` 源码中不出现 `appendFileSync`、`writeFileSync`。
- 没设 `ZIWEI_LOG_DIR` 时，日志目录是 `<homedir>/.dsh/logs/ziwei-workbench`；设了就用它，自检里用临时目录。
- `apply()` 返回的那一刻，`host-diag.log` 还没有被创建，说明写入是异步的。等 `flushDiagLogs()` 之后，文件出现在日志目录里，内容含 `=== apply start ===`；插件目录里的旧文件没有被改动。
- 一次解读结束后，等 `flushDiagLogs()`，日志目录的 `interpret-diag.log` 里多出一行 `interpret mode=brief …`。
- `interpret-diag.log` 和 `host-diag.log` 超过 512KB 后，下一次写入会重写文件，而不是继续追加。
- 如果日志目录建不出来（比如路径上有一段是普通文件），解读请求照常完成，不抛错，`flushDiagLogs()` 照常 resolve。
- `ZIWEI_DIAG=0` 时什么都不写，日志目录也不会被创建。

## 4. 设计决定

- 涉及的模块和接口：只改 `index.js`。
  - 新增内部函数 `diagWrite(fileName, row)`：所有写入排进一条 Promise 队列，顺序就是调用顺序；目录按需 `mkdir -p`；超过上限就重写；出错只 `console.warn`。
  - 新增导出 `diagLogDir()`、`flushDiagLogs()`，只给自检用。
  - `diag()` 和 `diagInterpret()` 都改走 `diagWrite`。
- 数据结构变更：无。日志位置变了，内容不变。
- 关键决定：位置选 `~/.dsh/logs/ziwei-workbench/`。`~/.dsh` 是 DSH 自己的数据目录，不在 iCloud 里，而且不管插件怎么安装都是同一个位置。不碰 `~/.dsh/profiles/`。

## 5. 测试决定

- 测试边界：模块导出（`apply`、`handleInterpret`、`diagLogDir`、`flushDiagLogs`）和日志目录里的文件；另外用静态检查确认源码里没有同步写。
- 参照：新增 `verify/diag-log.mjs`，桩对象的写法照搬 `verify/sse-hang.mjs`，再加进 `verify/all.mjs`。

## 6. 不在范围内

- 仓库搬出 iCloud，或者关掉「优化存储」。
- 日志里的 `console.warn` 改走 DSH 的 logger。

## 7. 开放问题

- 无。
