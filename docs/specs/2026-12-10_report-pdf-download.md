# 报告存为 PDF

- 状态：已确认（Neo，2026-12-10，在 Plan mode 里选了「系统打印」这条路并批准计划；按钮名、提示措辞等细节交给实现方定，见 §4.3）
- Issue：无（用户反馈）
- 计划：[docs/plans/2026-12-10_report-pdf-download-plan.md](../plans/2026-12-10_report-pdf-download-plan.md)
- 前一份：[2026-11-19_v6-redesign.md](2026-11-19_v6-redesign.md)（§3.6 报告导出）

## 1. Intent

- **要做什么**：报告页写完以后，除了下载网页版，还可以直接「存为 PDF」。存下来的 PDF 版式就是导出文件的打印版式（A4、封面单独一页、命盘一页、浅色），字是矢量的，能选中、复制、搜索，换哪台机器、用哪个阅读器打开，中文都不乱码。
- **为什么**：2026-12-10 的用户反馈，报告那里下载没有 PDF 的选项。现在只能下载 `人生鲲鹏计划_<称呼>_<日期>.html`，要 PDF 得自己用浏览器打开它，再点里面的「打印 / 存为 PDF」，很多人找不到。Neo 另外提出两点：一是要考虑下载后中文字体乱码；二是不接受「每页一张图片」的 PDF，因为没法复制。
- **约束**：
  - 禁区不变：不加 npm 依赖，不手改构建产物，不碰 profile，不重启 DSH，`npm publish` 由 Neo 做。
  - 只改 Client 半；Host 半（`index.js`、`engine-built.js`）不动，装完刷新面板就生效。
  - 导出的网页版逐字节不变。
  - 面板里的界面文字走字典，50–90 段注释之外不写中文；不往 `document.body` 上长期挂东西。
- **不做什么**：
  - 不在插件里自己生成 PDF 文件（栅格化或嵌字体都不做，理由见 §4.1）；
  - 不改报告的打印版式；
  - 不给网页版加新功能。
- **成功指标**：
  - 在 DSH 桌面端点「存为 PDF」会弹出系统打印窗口，选「存储为 PDF」存下来的文件：
    - `pdffonts` 显示字体全部嵌入，并带 ToUnicode；
    - `pdftotext` 和 macOS PDFKit 抽出来的中文正确；
    - 版式和网页版的打印版式一致。
  - `node build.mjs && node verify/all.mjs` 全绿，`node scripts/audit-ui.mjs --profile v6` 没有 FAIL。

## 2. 用户故事

1. 作为写完报告的用户，我想在报告页一键得到 PDF，以便发给家人或者自己存档。
2. 作为收到 PDF 的人，我想在手机、微信、Acrobat、「预览」里都能看到正确的中文，还能复制里面的段落。
3. 作为在打印窗口里不知道怎么存 PDF 的人，我想看到一句提示告诉我选哪一项。

## 3. 验收标准

- 报告写完时，目录卡片底部依次是：「存为 PDF」「下载网页版」「复制全文」「重新写」。没写完或没写时不出现（和现在一样）。
- 点「存为 PDF」时：
  - 系统用 `buildReportHtml(meta, report.text, { script: false })` 生成导出文件全文，`meta` 和网页版下载用的一样。这一份和网页版只差屏幕用的那段小脚本，因为 iframe 本来就不许跑脚本，带着它，控制台会报「脚本被拦」；
  - 把全文放进面板里一个看不见的 iframe：`sandbox` 只给 `allow-same-origin allow-modals`；有 `title`、`aria-hidden="true"`、`tabindex="-1"`；
  - iframe 挂在报告目录卡片里，不挂 `document.body`。
- iframe 加载完、字体就绪后，系统应该：
  - 把它的文档标题设成 `人生鲲鹏计划_<称呼>_<yyyymmdd>`（打印窗口把它当默认文件名）；
  - 先出提示「在打印窗口里选『存储为 PDF』……」；
  - 再调用一次 `print()`。
- 打印窗口关掉（`afterprint`）、再点一次「存为 PDF」、或者报告页卸载时，系统应撤掉那个 iframe，每个 iframe 只撤一次。
- 从点击到 `print()` 返回之前，「存为 PDF」不能再点（`disabled`、`aria-busy`）；连点也只会建一个 iframe。
- 如果出现下面任一情况，系统应出错误提示「没能打开打印窗口：<原因>。可以先下载网页版，用浏览器打开后打印」，撤掉 iframe，并恢复按钮：
  - 生成全文、建 iframe、读 iframe 的文档或 `print()` 抛错；
  - `print()` 在 300ms 内返回，并且没有触发 `beforeprint`（宿主拦了打印）。
- 用户在打印窗口里点了取消（`print()` 超过 300ms，或者已触发 `beforeprint`）时，系统不出错误提示。
- 「下载网页版」的行为、文件名、提示和以前的「下载报告」完全一样，只是按钮改了名。

## 4. 设计决定

### 4.1 为什么用系统打印（Neo 2026-12-10 选定）

做过三种方案的比较，原型在 2026-12-10 用本机无界面 Chrome 跑过：

| 方案 | 中文 | 能复制 | 文件（18 页左右） | 代价 |
|---|---|---|---|---|
| 逐页栅格成图片，自己写 PDF | 不乱码（没有字体） | 不能 | 约 7~8MB | 字是图片 |
| 嵌入中文字体子集，自己排版写 PDF | 不乱码 | 能 | 约 1MB | 包要大 5~10MB，还要写子集化和排版，这一版做不完 |
| **系统打印，存储为 PDF** | 不乱码（Chromium 嵌入字形子集，带 ToUnicode） | 能 | 0.93MB | 多一步打印窗口；DSH 是否放行打印要真机确认 |

系统打印那一行是在本机用 `Page.printToPDF` 打印黄金用例的一份约 1.8 万字的长报告得到的，按 Electron 的默认设置，不打印背景：
- 18 页、A4；
- 宋体是 CID TrueType 子集，苹方、SF 是 Type 3 矢量字形，全部 `emb yes`、`uni yes`；
- `pdftotext` 和 PDFKit 抽出来的中文正确；
- 封面渐变、四化印、中宫底色靠 `print-color-adjust: exact` 照常印出；
- 表格跨页时重复表头。

### 4.2 涉及的模块和接口

- `src/ui/85-reportview.js`：新增 `rvPrintPdf` 和打印用的 iframe 的生命周期；`ReportToc` 加卡片的 ref 和「打印中」状态；新增纯函数 `rvFileBase(name, ymd)`，`rvFileName` 改成在它后面加 `.html`。
- `src/ui/i18n/85-report.json`：新增 `rvSavePdf`、`rvPdfHint`、`rvPdfFailed`、`rvPdfBlocked`、`rvPrintFrame`；`rvDownload` 改成「下载网页版」。
- `src/ui/30-report.js`：`buildReportHtml(meta, md, opts)` 多一个可选参数，`opts.script === false` 时不带内联脚本；不传时输出逐字节不变（用改动前后的 `client.js` 对黄金用例的长报告比过）。打印版式不改，本来就在 `PRINT_CSS` 里。
- 数据结构、本机记录：不变。

### 4.3 交给实现方定的细节

- 按钮叫「存为 PDF」，不叫「下载 PDF」：点了之后弹的是打印窗口，不是直接下载。
- 原来的「下载报告」改名「下载网页版」，和「存为 PDF」并列，让人看得出是两种格式。
- 提示：「在打印窗口里选『存储为 PDF』（Windows 选 Microsoft Print to PDF）」。
- 判断「被拦了」的阈值是 300ms：人点取消不会这么快。
- iframe 放在 `left/top: -10000px`，大小按 A4（794 × 1123）。不用 `display:none` 或 `visibility:hidden`，以免影响打印；放在负坐标，就不会撑出任何滚动区域。
- 文档标题用文件名（不带扩展名），这样打印窗口里的默认文件名和网页版一致。

### 4.4 已知限制

- 页眉页脚、纸张大小、要不要背景图形，由用户在打印窗口里定。用浏览器访问（`dsh web`）时，Chrome 的打印预览默认勾着「页眉和页脚」，页脚会印出 `about:srcdoc`，需要用户自己取消勾选。DSH 桌面端没有打印预览，默认不印页眉页脚。
- PDF 的文件名、存到哪里，由打印窗口决定，插件管不了。

## 5. 测试决定

- 在哪些接口边界上测：
  - 报告页的视图：`verify/ui-v6-reportview.mjs`，用假 DOM，给目录卡片节点补上 `appendChild` / `removeChild`；
  - 假 iframe：可以触发 `onload`；`contentWindow` 的 `print` / `focus` / `addEventListener` 可控；时钟通过 `window.performance.now` 可控。
- 要断言的：
  - 按钮的顺序和文字；
  - iframe 的属性和 `srcdoc`、挂在哪里、标题、`print()` 只调一次、提示的文字；
  - 三种撤掉 iframe 的时机；
  - 两种失败；
  - 取消不报错；
  - 连点；
  - 网页版下载原有的断言。
- 不在自检里测：真实的打印窗口和 PDF 内容（没有浏览器）。这部分在本机用无界面 Chrome 的 `Page.printToPDF` 和预览壳检查，结果写进提交说明和 CHANGELOG；DSH 桌面端由 Neo 在发布前点一次确认。
