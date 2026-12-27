# 安装 / Installation

本插件是一个 **DSH（DeepSeek Harness）插件**。它没有独立应用，必须装进某个 DSH
profile 里使用。三种安装方式按用途选一种即可。

> ⚠️ **Host 半（`index.js`：工具 / 提示词 / 路由）装完或更新后必须重启 DSH 才生效**；
> 只改浏览器半（`client.js`：面板 UI）刷新页面即可。插件不会自己重启 DSH。

> 兼容性：Node.js **>= 22**；DSH 兼容范围以 `package.json` 的 `engines.dsh` 为准
> （当前 `>=0.2.1-rc.5 <0.5.0`）。首次安装前建议先用 `dsh --version` 确认。

---

## 方式一：本地 link（开发 / 本机试用）

适合自己改代码、调试插件。**推荐用 `plugin_manager` 的 `install_bundle`**，它会先
inspect 再写 profile、失败回滚；不要手写 `~/.dsh/profiles/*`。

### 1.1 先用 Plugins 页 / `install_bundle` 装绝对目录

在 DSH Web 的 **Settings → Plugins** 里添加本地插件目录，或让 agent 调用
`plugin_manager` 工具：

- `action: install_bundle`
- `target: /绝对路径/到/ziwei-workbench`（必须是包含 `package.json` 的目录）

> `install_bundle` 需要 `danger-full-access` 或用户审批；被 pnpm 拦的构建脚本需要
> `approvedBuilds`。本插件零依赖、无构建脚本，正常情况下不需要。

### 1.2 或者用 CLI 转发给 pnpm

```bash
dsh plugin --profile <profile> add "/绝对路径/到/ziwei-workbench"
```

安装后检查 profile 里出现 `link:` 依赖（本机示例）：

```jsonc
// ~/.dsh/profiles/<profile>/package.json
{ "@local/ziwei-workbench": "link:/绝对路径/到/ziwei-workbench" }
```

### 1.3 重启并验证

```bash
# 手动重启 DSH（关闭后重新启动；不要由插件/脚本自动重启）
dsh --profile <profile> --dump-config | grep -F "# == @local/ziwei-workbench"
```

看到 `# == @local/ziwei-workbench` 这一行，说明 bundle 层被加载；在侧栏应出现
「紫微斗数」入口。

**开发时的构建**：改 `src/` 后先 `node build.mjs`，再按「Host 改重启 / Client 改刷新」生效。
`npm pack` 之前也要先 `node build.mjs`，否则打进去的是旧产物。

---

## 方式二：`plugin_manager install_bundle`（绝对目录 / tarball）

与方式一其实同一条通道，只是 target 可以是构建好的 tarball：

```text
plugin_manager({
  action: 'install_bundle',
  target: '/绝对路径/dist/dsh-ziwei/dsh-ziwei-2.6.0.tgz'
})
```

也可以在 DSH Web Plugins 页粘贴该 tarball 的路径。装完同样**手动重启 DSH**。

> tarball 由 `node scripts/release-pack.mjs` 生成（会先要求 `node build.mjs` 产物就绪）。
> 发布名与仓库内名不同：仓库内是 `@local/ziwei-workbench`，tarball 里是发布名
> （默认 `dsh-ziwei`）。两者不要混用。

---

## 方式三：npm + 插件索引（对外用户，发布后可用）

> 这一节假设维护者已经按 `docs/PUBLISHING.md` 把包发布到 npm。**未发布前该包不存在**，
> 请用方式一/二。

### 3.1 从 npm 安装

```bash
dsh plugin --profile <profile> add dsh-ziwei@2.6.0
```

或在 DSH Web **Settings → Plugins → Add plugin** 里输入包名安装。装完**手动重启 DSH**，
并在 `dsh --profile <profile> --dump-config` 里确认出现 `# == dsh-ziwei`。

### 3.2 通过插件索引（Discover）

若维护者提供了 **format-1 的 `index.json`**（见 `docs/PUBLISHING.md`）：

1. DSH Web → **Plugins → Discover → Add index source**；
2. 填入索引 URL（必须是可直接访问的 https 静态地址，不要跟随重定向，15s 超时）；
3. 在 Discover 里找到 Zi Wei Dou Shu Workbench → 安装 → **手动重启**。

没有索引也可以直接按 3.1 用包名安装。

---

## 更新

插件是普通 npm 包，更新走 DSH 的插件管理（底层是 pnpm），不会自动更新：

```bash
# 更新到当前主版本内的最新补丁/次版本（profile 里存的是 ^1.3.x 时）
dsh plugin --profile <profile> update dsh-ziwei

# 指定版本（强制装到某一版）；跨大版本时用这一条，例如从 1.x 升到 2.x
dsh plugin --profile <profile> add dsh-ziwei@2.6.0
```

> **从 1.x 升到 2.x**：`update` 按 profile 里记下的版本范围取新版，记的是 `^1.x` 时它停在 1.x（这一点没有在真实 profile 上实测过）。
> 用上面第二条显式安装，装完手动重启 DSH。2.0.0 换了整个界面，本机存的命盘库、表单和设置照常读出，见 `CHANGELOG.md`。
>
> **从 2.0.0 升到 2.1.0**：两条命令都可以（`update` 同样没有实测过）。2.1.0 改了 Host 侧的提示词，装完一定要重启 DSH，
> 否则「没做真太阳时校正的盘写不出报告」那一项修复不生效。
>
> **从 2.1.0 升到 2.2.0**：两条命令都可以（`update` 同样没有实测过）。2.2.0 只改了面板这一半，装完重启 DSH 让它加载新包即可；
> 本机记录的键和格式没有变。侧栏入口的名字从「紫微斗数 Pro」变成了「紫微斗数」。
>
> **从 2.2.0 升到 2.3.0**：两条命令都可以（`update` 同样没有实测过）。2.3.0 改了 Host 半（少一条路由、`ziwei_paipan` 多一个 `dst` 参数、
> 引擎多了 1986–1991 年的夏令时），装完一定要重启 DSH。本机记录多两个键（紫微师面板的宽度），已有的记录照常读出；
> 以前排的盘不会因为夏令时自动改，见 `CHANGELOG.md` 的「升级前先看」。
>
> **从 2.3.0 升到 2.4.0**：两条命令都可以（`update` 同样没有实测过）。2.4.0 只改了面板这一半（报告页多了「存为 PDF」），
> 装完重启 DSH 让它加载新包即可；本机记录的键和格式没有变。
>
> **从 2.4.0 升到 2.5.0**：两条命令都可以（`update` 同样没有实测过）。2.5.0 改了 Host 半和面板（支持 DSH 0.3、诊断日志换位置、
> 紫微师按正在看的那一层回答），装完一定要重启 DSH。对话记录里带了层的提问多一个可选字段，已有的记录照常读出。
>
> **从 2.5.0 升到 2.6.0**：两条命令都可以（`update` 同样没有实测过）。DSH 0.4 上 2.5.0 会被宿主跳过加载，必须装 2.6.0。
> Host 半和面板都改了，装完一定要重启 DSH；本机记录的键和格式没有变。

也可以在 **DSH Web → Settings → Plugins** 里看到已装版本；插件市场/Discover 有新版时会提供
更新入口（取决于你配置的索引源）。

更新后：

- **Host 半（工具 / 提示词 / 路由）改动 → 重启 DSH**；
- **只改浏览器半（面板 UI）→ 刷新页面即可**；
- 本插件 1.3.3 起会对旧版本持久化的「月柱=农历月」默认值做一次迁移，刷新后自动改写为「节气」。

> 插件**不会**自己检查更新、也不会在后台联网。是否升级由你在 DSH 插件管理里决定；
> 我们不希望一个排盘插件偷偷向外部发请求。

## 卸载

```bash
dsh plugin --profile <profile> remove dsh-ziwei
# 本地 link 安装时用仓库名：
dsh plugin --profile <profile> remove @local/ziwei-workbench
```

或从 DSH Web Plugins 页移除。移除后**手动重启 DSH**。插件不写用户级全局配置；
浏览器端 `localStorage` 里的偏好/命盘库如需清除，在浏览器开发者工具里删除
`ziwei-pro.*` 键即可（旧版遗留的 `ziwei-workbench.apikey` 会在启动时被自动清理）。

## 常见问题

| 现象 | 可能原因 | 处理 |
| --- | --- | --- |
| 提示「此插件仅支持 DSH …，宿主已跳过加载」 | DSH 升级了，装着的插件版本还没声明支持它 | 更新插件（见上面「更新」）再重启 DSH；还没有新版时到 GitHub 提 issue |
| 侧栏没有「紫微斗数」 | Host 半没生效 / bundle 层没加载 | 确认 `--dump-config` 有 `# == <包名>`；重启 DSH |
| 面板出现但排盘报错 | `engine-built.js` / `src/ziwei-core.js` 缺失（历史打包事故） | 重新安装；运行 `node verify/pack.mjs` 检查包内容 |
| 解读提示「未挂载 sessionController」 | profile 缺该服务 | 改用「读取工作台命盘上下文」：在会话里让 agent 调 `ziwei_context` |
| 解读一直「思考中」后中断 | 模型 `max-tokens` / 超时被截断 | 面板会保留已生成部分并给「接着写」；看 `~/.dsh/logs/ziwei-workbench/interpret-diag.log` 的 `finish=` |
| 装完没变化 | 只刷新了页面但改的是 Host 半 | 重启 DSH（Host 半在启动时装载） |
| `link:` 安装后改 `src/` 无效 | 忘了构建 | `node build.mjs`，再重启/刷新 |

更多排障：`SECURITY.md`（数据与权限边界）、`docs/ARCHITECTURE.md`（模块分工）。
