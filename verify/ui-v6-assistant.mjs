/**
 * verify/ui-v6-assistant.mjs — 紫微师面板（80-assistant.js，T6）
 *
 * 由 verify/ui-v6.mjs 调用（不单独运行）。用 client-harness 的极简 React 运行时真挂载 ProApp（effect 会跑、
 * setState 会重渲染、有假 DOM 和焦点），通过 store 的动作改状态，在树上断言。覆盖 plan T6 的检查：
 *   - 宽档是并排的 aside（没有 role=dialog、没有遮罩）；中、窄档有遮罩、role=dialog、aria-modal、名字、焦点陷阱，
 *     点遮罩关、Esc 由 ProApp 关（输入法组字时不关）
 *   - 打开面板不发请求；空态：一句话、速览（本地算的，不是气泡）、起手动作、三个示例问题
 *   - 对话区 div.zp-chat-thread[role=log][aria-live=polite]，流式时 aria-busy；输入指示（思考 / 回答）；
 *     空回答不出空气泡；生成中发送键换成停止键
 *   - 错误条：可接着写的给「接着写」，其余给「重试」（重试不重复用户气泡）
 *   - 时间卡提问带定位、气泡只显示看得见的那句；自己打的问题不带定位；「问这一宫」带 palaceQuoteText
 *   - 报告引用截到 600 字、发出后清掉；引用条可以取消
 *   - 新对话可撤销；头部不再有「在新会话里继续」（spec 2026-12-08_novice-feedback §3.1）
 *   - 草稿按盘放在 store 里：关面板再开、面板卸载再挂载都还在，不写进存储；Enter 发送、Shift+Enter 换行、组字时不发
 *   - 离底部 48px 以内才跟随
 *   - 流式代价：前面的消息的 __html 对象不变；头部、上下文行、输入框、速览不跟着增量重渲染
 *   - 面板关着时答完：提示带「查看」，点了打开面板；报告写完后的四个追问建议
 *   - 源码：注释以外没有中文字面量；字典里的键都被引用
 * 只用黄金用例（1992-05-03 09:30，男，经度 105.97）。"今天"固定为 2026-11-19。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { bootRuntime, classesOf, find, findByClass, memoryStorage, settle, text } from './client-harness.mjs';

const GOLDEN = {
  name: '', calendar: 'solar', year: 1992, month: 5, day: 3, isLeap: false, hour: 9, minute: 30, gender: 'male',
  longitude: '105.97', city: '', place: '', occupation: '',
  settings: { yearDivide: 'normal', monthDivide: 'exact', dayDivide: 'current', fixLeap: true }
};
const NOW = new Date(2026, 10, 19, 10, 0, 0).getTime();
const J = (v) => JSON.stringify(v);

const ZH = {
  title: '紫微师',
  resize: '调整紫微师面板的宽度',
  enlarge: '放大',
  restore: '还原',
  context: '甲 · 木三局 · 命宫 癸丑',
  l1: '想问什么，直接说。',
  quickHeads: ['命宫', '格局', '这十年', '今天'],
  quickLines: [
    '命宫在癸丑，坐太阳、太阴。光明之星，主名声、公益与付出。坐命者热情坦荡、乐于助人；庙旺显达，落陷则劳碌。',
    '日月同宫：日月同守一宫（丑未），性格刚柔并济，早年顺遂，得父母长辈之荫。',
    '双禄交流：禄存与化禄同宫或对拱，财禄双美，进财顺遂，理财有方。',
    '现在走田宅大限（33–42 岁），重心在家和住处。',
    '流日命宫在父母，太阴化禄、巨门化忌；重心在长辈与文书。'
  ],
  starts: ['读这张盘', '写完整报告'],
  openReport: '查看完整报告',
  /* 引导问题常驻在输入框上方：选中的宫、当前时间层级（本命下是这十年）、两条通用的。空对话 4 条，有对话 3 条；
     报告写完、又有对话时第三条换成「说得再通俗一点」 */
  sugEmpty: ['讲讲命宫', '这十年要注意什么', '我适合做什么工作', '感情上要注意什么'],
  sugThread: ['讲讲命宫', '这十年要注意什么', '我适合做什么工作'],
  sugReport: ['讲讲命宫', '这十年要注意什么', '说得再通俗一点'],
  inputLabel: '问紫微师',
  placeholder: '问紫微师',
  waitChat: '正在回答，写完再问下一个',
  send: '发送',
  stop: '停止',
  close: '关闭',
  newChat: '新对话',
  handoff: '在新会话里继续',
  thinking: '紫微师正在思考…',
  writing: '正在回答…',
  reportRunning: '完整报告正在写，在「报告」里看进度',
  cont: '接着写',
  retry: '重试',
  stopped: '已停止，内容可能不完整，可以接着写',
  stoppedEmpty: '已停止',
  disconnected: '连接断了，内容可能不完整，可以接着写',
  quoteRemove: '取消引用',
  disclaimer: '传统文化解读，仅供参考，不构成专业建议',
  continuePrompt: '请接着上文继续写：从断处接着写，不要重复已写内容，也不要重新开头。',
  quoteDefault: '请针对这段展开说说。',
  cleared: '已清空对话',
  history: '历史对话',
  historyBack: '返回对话',
  archived: '已存到历史对话',
  chatRemoved: '已删除这条对话',
  historyBusy: '紫微师正在回答，答完再切换',
  historyEmpty: '这张盘还没有历史对话。点「新对话」时，当前这条会存到这里。',
  undo: '撤销',
  answerReady: '紫微师回答好了',
  view: '查看'
};

const attr = (el, k) => (el && el.props ? el.props[k] : undefined);
const one = (tree, cls) => findByClass(tree, cls)[0] || null;
const buttons = (tree) => find(tree, (n) => n.type === 'button');
const byLabel = (tree, label) => buttons(tree).find((n) => attr(n, 'aria-label') === label || text(n) === label) || null;
const labelOf = (n) => attr(n, 'aria-label') || text(n);

export default async function assistantChecks(t) {
  const { ok, section } = t;
  const eq = (name, got, want) => ok(name, J(got) === J(want), `got ${J(got)} want ${J(want)}`);
  const safe = async (name, fn) => {
    try { await fn(); } catch (e) { ok(name, false, 'threw: ' + String((e && e.stack) || e).split('\n').slice(0, 4).join(' | ')); }
  };

  /* ---------------------------------------------------------------- */
  section('紫微师：源码');
  const src = readFileSync(join(t.root, 'src', 'ui', '80-assistant.js'), 'utf8');
  const code = src.replace(/\/\*[\s\S]*?\*\//g, '').replace(/(^|[^:'"\\])\/\/.*$/gm, '$1');
  ok('80-assistant.js 注释以外没有中文字面量', !/[\u3000-\u303f\u4e00-\u9fff\uff00-\uffef]/.test(code));
  let dict = {};
  try { dict = JSON.parse(readFileSync(join(t.root, 'src', 'ui', 'i18n', '80-assistant.json'), 'utf8')); } catch { dict = {}; }
  const keys = Object.keys(dict);
  ok('i18n/80-assistant.json 有键，且都以 as 开头', keys.length > 0 && keys.every((k) => /^as[A-Z0-9]/.test(k)), keys.filter((k) => !/^as[A-Z0-9]/.test(k)).join(', '));
  const unused = keys.filter((k) => !code.includes(`'${k}'`));
  ok('字典里的每个键都在 80-assistant.js 里被引用', keys.length > 0 && unused.length === 0, 'unused: ' + unused.join(', '));
  ok('80-assistant.js 定义 function AssistantPanel', /^function AssistantPanel\(/m.test(src));
  ok('顶层名字都以 Assistant / as / AS_ 开头',
    [...src.matchAll(/^(?:function|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm)].every((m) => /^(Assistant|as[A-Z]|AS_)/.test(m[1])),
    [...src.matchAll(/^(?:function|const|let|var|class)\s+([A-Za-z_$][\w$]*)/gm)].map((m) => m[1]).filter((n) => !/^(Assistant|as[A-Z]|AS_)/.test(n)).join(', '));

  /* ---------------------------------------------------------------- */
  section('紫微师：装载（极简 React 运行时）');
  const storage = memoryStorage();
  const env = t.client ? bootRuntime(t.client, { now: NOW, storage }) : { error: new Error('没有 v6 bundle') };
  ok('v6 bundle 在运行时里装载、apply()、建默认 store', !env.error, env.error && env.error.message);
  if (env.error) return;
  const { rt, store, h, pipe, win } = env;
  const ZW = win.ZWUi;
  const entry = store.addChart(GOLDEN, '甲');
  store.openChart(entry.id);
  const chart = store.currentChart();

  const tree = () => rt.tree();
  const panel = (tr = tree()) => one(tr, 'zp-assistant');
  const log = (tr = tree()) => one(tr, 'zp-chat-thread');
  const ta = (tr = tree()) => find(panel(tr), (n) => n.type === 'textarea')[0] || null;
  const sendBtn = (tr = tree()) => one(panel(tr), 'zp-send');
  const last = () => pipe.calls[pipe.calls.length - 1];
  const interpretCalls = () => pipe.calls.filter((c) => c.url === '/ziwei/interpret');
  const meTexts = (tr = tree()) => findByClass(log(tr), 'zp-me').map((n) => text(n.children.filter((c) => !(c && c.type === 'q'))));
  const botCount = (tr = tree()) => findByClass(log(tr), 'zp-bot').length;
  const typing = (tr = tree()) => one(log(tr), 'zp-typing');
  const errBar = (tr = tree()) => one(panel(tr), 'zp-as-error');
  const step = async (n = 6) => { await settle(n); rt.flush(); };
  const typeDraft = (value) => { ta().props.onChange({ target: { value } }); rt.flush(); };
  const finish = async (p, body = '好') => { p.send('done', { text: body }).end(); await step(); };
  const mount = (width) => { rt.width = width; rt.mount(h(env.Main)); };
  const open = async () => { store.setPanel(true); rt.flush(); await step(); };

  /* ---------------------------------------------------------------- */
  section('紫微师：开合与三档');
  await safe('宽档', async () => {
    mount(1300);
    eq('面板关着：不渲染 aside.zp-assistant', panel(), null);
    const rootAttr = (k) => attr(one(tree(), 'zp-root'), k);
    eq('宽档、面板关着：data-w = data-main = wide', [rootAttr('data-w'), rootAttr('data-main')], ['wide', 'wide']);
    const before = pipe.calls.length;
    await open();
    const a = panel();
    eq('宽档打开：aside.zp-assistant[data-region=ASSISTANT]，没有 role=dialog / aria-modal，没有遮罩',
      [a && a.type, attr(a, 'data-region'), attr(a, 'role'), attr(a, 'aria-modal'), findByClass(tree(), 'zp-as-mask').length],
      ['aside', 'ASSISTANT', undefined, undefined, 0]);
    eq('打开面板不发请求', pipe.calls.length - before, 0);
    eq('宽档、面板并排（1300 宽）：data-w 还是 wide，主区域是 mid', [rootAttr('data-w'), rootAttr('data-main')], ['wide', 'mid']);
    const asVar = () => { const st = rootAttr('style'); return st ? st['--zp-as-w'] : undefined; };
    eq('并排：根节点的 --zp-as-w 是默认宽度（1300 的 30% = 390px）', asVar(), '390px');
    const panes = () => findByClass(tree(), 'zp-panes').length;
    eq('主区域是 mid：命盘页两栏，没有三张卡的页签', panes(), 0);
    store.setPref('asWidth', 700); rt.flush();
    eq('拖到 700：--zp-as-w 跟着变，主区域 600 → data-main=narrow，data-w 不变', [asVar(), rootAttr('data-main'), rootAttr('data-w')], ['700px', 'narrow', 'wide']);
    eq('主区域是 narrow：命盘页出现三张卡的页签（盘在上、卡在下的排法）', panes(), 1);
    ok('紫微师还是并排的（没有遮罩、不是对话框）', findByClass(tree(), 'zp-as-mask').length === 0 && attr(panel(), 'role') === undefined);
    store.setPref('asWidth', 5000); rt.flush();
    eq('存的宽度比能用的大：夹到面板宽 − 440，偏好里的值不改写', [asVar(), store.getState().prefs.asWidth], ['860px', 5000]);
    store.setPref('asWidth', null); store.setPref('asWide', true); rt.flush();
    eq('放大：1300 的 56% = 728px，主区域 572 → narrow', [asVar(), rootAttr('data-main')], ['728px', 'narrow']);
    store.setPref('asWide', false); rt.flush();
    eq('还原：回到默认宽度', [asVar(), rootAttr('data-main'), panes()], ['390px', 'mid', 0]);
    ok('打开面板：焦点在输入框', !!ta() && rt.doc.activeElement === ta().node);
    rt.click(byLabel(panel(), ZH.close));
    eq('点「关闭」：面板关上、aside 不在了', [store.getState().session.panelOpen, panel()], [false, null]);
    eq('面板关上：根节点不带 --zp-as-w，主区域回到 wide', [rootAttr('style'), rootAttr('data-main')], [undefined, 'wide']);
    eq('开、关都不发请求', pipe.calls.length - before, 0);
    rt.unmount();
  });

  for (const [tier, width] of [['中档', 900], ['窄档', 500]]) {
    await safe(tier, async () => {
      mount(width);
      const before = pipe.calls.length;
      await open();
      const a = panel();
      eq(`${tier}：遮罩 div.zp-as-mask + aside[role=dialog][aria-modal=true][aria-label=紫微师]`,
        [findByClass(tree(), 'zp-as-mask').length, attr(a, 'role'), attr(a, 'aria-modal'), attr(a, 'aria-label'), attr(a, 'data-region')],
        [1, 'dialog', 'true', ZH.title, 'ASSISTANT']);
      eq(`${tier}：打开不发请求`, pipe.calls.length - before, 0);
      eq(`${tier}：浮出不占列，data-main 等于 data-w`, attr(one(tree(), 'zp-root'), 'data-main'), attr(one(tree(), 'zp-root'), 'data-w'));
      store.setPref('asWide', true); store.setPref('asWidth', 700); rt.flush();
      eq(`${tier}：浮出时宽度偏好不起作用（根节点不带 --zp-as-w，主区域档位不变）`,
        [attr(one(tree(), 'zp-root'), 'style'), attr(one(tree(), 'zp-root'), 'data-main') === attr(one(tree(), 'zp-root'), 'data-w')], [undefined, true]);
      store.setPref('asWide', false); store.setPref('asWidth', null); rt.flush();
      ok(`${tier}：焦点进了面板`, a.node.contains(rt.doc.activeElement));
      const list = win.ZWUi.parts.focusablesIn(a.node);
      list[list.length - 1].focus();
      rt.key(list[list.length - 1], 'Tab');
      ok(`${tier}：焦点陷阱（最后一个控件上 Tab 回到第一个）`, list.length > 2 && rt.doc.activeElement === list[0]);
      rt.key(list[0], 'Tab', { shiftKey: true });
      ok(`${tier}：第一个控件上 Shift+Tab 到最后一个`, rt.doc.activeElement === list[list.length - 1]);
      rt.key(ta(), 'Escape', { isComposing: true });
      eq(`${tier}：输入法组字时的 Esc 不关面板`, store.getState().session.panelOpen, true);
      const r = rt.key(ta(), 'Escape');
      eq(`${tier}：Esc 关面板（由 ProApp 处理）`, [store.getState().session.panelOpen, panel()], [false, null]);
      ok(`${tier}：Esc 一路冒泡到 ProApp 才停`, r.stopped === true);
      await open();
      rt.click(one(tree(), 'zp-as-mask'));
      eq(`${tier}：点遮罩关面板`, store.getState().session.panelOpen, false);
      rt.unmount();
    });
  }

  /* ---------------------------------------------------------------- */
  /* 2026-12-08（spec 2026-12-08_novice-feedback §3.2）：并排时可以拖左边缘调宽度。拖的过程只改根节点的 CSS 变量，
     松手（或主区域跨档）时才写进 store，所以盘面不会逐帧重渲染 */
  section('紫微师：拖动条');
  await safe('拖动条', async () => {
    mount(1300);
    await open();
    const rootEl = () => one(tree(), 'zp-root');
    const bar = () => one(panel(), 'zp-as-resizer');
    const asVar = () => { const st = attr(rootEl(), 'style'); return st ? st['--zp-as-w'] : undefined; };
    const live = () => rootEl().node.style.getPropertyValue('--zp-as-w');
    const prefs = () => [store.getState().prefs.asWidth, store.getState().prefs.asWide];
    const b0 = bar();
    eq('并排：aside 里有 div.zp-as-resizer[role=separator][aria-orientation=vertical]，可聚焦，有名字',
      [b0 && b0.type, attr(b0, 'role'), attr(b0, 'aria-orientation'), attr(b0, 'tabIndex'), attr(b0, 'aria-label')],
      ['div', 'separator', 'vertical', 0, ZH.resize]);
    eq('aria-valuenow / min / max = 当前宽度 390、下限 360、上限 1300 − 440', [attr(b0, 'aria-valuenow'), attr(b0, 'aria-valuemin'), attr(b0, 'aria-valuemax')], [390, 360, 860]);
    ok('拖动条是 aside 的第一个子节点（Tab 先到它）', !!b0 && classesOf(panel().children[0]).includes('zp-as-resizer'));

    rt.key(bar(), 'ArrowLeft');
    eq('←：加宽 16px，写进偏好', [prefs(), asVar(), attr(bar(), 'aria-valuenow')], [[406, false], '406px', 406]);
    rt.key(bar(), 'ArrowRight'); rt.key(bar(), 'ArrowRight');
    eq('→ 两次：收窄 32px', [prefs(), asVar()], [[374, false], '374px']);
    rt.key(bar(), 'ArrowRight');
    eq('再 →：到下限 360 为止', [prefs(), asVar()], [[360, false], '360px']);
    rt.key(bar(), 'End');
    eq('End：到上限 860；主区域 440 → 窄档排法', [prefs(), asVar(), attr(rootEl(), 'data-main')], [[860, false], '860px', 'narrow']);
    rt.key(bar(), 'ArrowLeft');
    eq('上限上再 ←：不动', prefs(), [860, false]);
    rt.key(bar(), 'Home');
    eq('Home：到下限 360', [prefs(), attr(rootEl(), 'data-main')], [[360, false], 'mid']);
    const kEnter = rt.key(bar(), 'Enter');
    eq('Enter：恢复默认（偏好清掉，宽度回到 390）', [prefs(), asVar(), kEnter.prevented], [[null, false], '390px', true]);
    const kOther = rt.key(bar(), 'a');
    eq('别的键不管', [prefs(), kOther.prevented], [[null, false], false]);
    store.setPref('asWide', true); rt.flush();
    rt.key(bar(), 'ArrowRight');
    eq('放大着的时候按 →：从放大的宽度（728）收 16，放大取消', [prefs(), asVar()], [[712, false], '712px']);
    rt.key(bar(), 'Enter');

    /* 拖：把手在面板左边缘，往左是加宽 */
    const appRenders = () => rt.count('ProApp');
    const r0 = appRenders();
    const down = rt.fire(bar(), 'pointerdown', { pointerId: 7, button: 0, clientX: 910 });
    eq('按下：不选中文字（preventDefault）、抓住指针、根节点加 zp-resizing；还没动，什么都没写',
      [down.prevented, bar().node.hasPointerCapture(7), rootEl().node.classList.contains('zp-resizing'), prefs()], [true, true, true, [null, false]]);
    rt.fire(bar(), 'pointermove', { pointerId: 7, clientX: 860 });
    eq('往左拖 50：只改根节点的 --zp-as-w（440px），偏好没动，ProApp 没有重渲染',
      [live(), prefs(), appRenders() - r0], ['440px', [null, false], 0]);
    rt.fire(bar(), 'pointermove', { pointerId: 7, clientX: 700 });
    eq('再拖到 600：主区域 700 → 跨进窄档，这一下立刻写进偏好，命盘页换排法',
      [prefs(), attr(rootEl(), 'data-main'), findByClass(tree(), 'zp-panes').length], [[600, false], 'narrow', 1]);
    rt.fire(bar(), 'pointermove', { pointerId: 7, clientX: 100 });
    eq('拖过头：停在上限 860', live(), '860px');
    rt.fire(bar(), 'pointermove', { pointerId: 7, clientX: 760 });
    const r1 = appRenders();
    rt.fire(bar(), 'pointerup', { pointerId: 7, clientX: 760 });
    eq('松手：最后的宽度（540）写进偏好，放开指针，zp-resizing 去掉',
      [prefs(), asVar(), bar().node.hasPointerCapture(7), rootEl().node.classList.contains('zp-resizing')], [[540, false], '540px', false, false]);
    ok('松手只引起一轮重渲染', appRenders() - r1 <= 2, String(appRenders() - r1));
    rootEl().node.style.setProperty('--zp-as-w', 'untouched');
    rt.fire(bar(), 'pointermove', { pointerId: 7, clientX: 300 });
    eq('松手之后再动：不跟了（不写偏好，也不碰根节点的变量）', [prefs(), live()], [[540, false], 'untouched']);

    rt.fire(bar(), 'pointerdown', { pointerId: 8, button: 0, clientX: 760 });
    rt.fire(bar(), 'pointerup', { pointerId: 8, clientX: 760 });
    eq('点一下没拖：偏好不变', prefs(), [540, false]);
    rt.fire(bar(), 'pointerdown', { pointerId: 9, button: 2, clientX: 760 });
    eq('右键按下：不进入拖动', [rootEl().node.classList.contains('zp-resizing'), bar().node.hasPointerCapture(9)], [false, false]);
    store.setPref('asWide', true); rt.flush();
    rt.fire(bar(), 'pointerdown', { pointerId: 10, button: 0, clientX: 572 });
    rt.fire(bar(), 'pointermove', { pointerId: 10, clientX: 592 });
    rt.fire(bar(), 'pointercancel', { pointerId: 10, clientX: 592 });
    eq('放大着拖：从放大的宽度（728）起算，拖完放大取消；pointercancel 也按松手算', [prefs(), rootEl().node.classList.contains('zp-resizing')], [[708, false], false]);
    rt.fire(bar(), 'dblclick', {});
    eq('双击：恢复默认', [prefs(), asVar()], [[null, false], '390px']);
    /* 拖到一半面板没了（Esc、换档）：根节点上不能留着 zp-resizing（它禁用了文字选择） */
    const rootNode = rootEl().node;
    rt.fire(bar(), 'pointerdown', { pointerId: 11, button: 0, clientX: 910 });
    rt.fire(bar(), 'pointermove', { pointerId: 11, clientX: 880 });
    store.setPanel(false); rt.flush();
    eq('拖到一半关掉面板：zp-resizing 去掉，没松手的那一段不写偏好', [rootNode.classList.contains('zp-resizing'), prefs()], [false, [null, false]]);
    rt.unmount();
  });
  /* 「放大 / 还原」在原来「在新会话里继续」的位置：一键把对话栏放到面板的 56%，盘面收成一栏；再按回到原来的宽度 */
  section('紫微师：放大和还原');
  await safe('放大和还原', async () => {
    mount(1300);
    await open();
    const rootEl = () => one(tree(), 'zp-root');
    const asVar = () => { const st = attr(rootEl(), 'style'); return st ? st['--zp-as-w'] : undefined; };
    const prefs = () => [store.getState().prefs.asWidth, store.getState().prefs.asWide];
    const acts = () => buttons(one(panel(), 'zp-as-actions'));
    const big = () => byLabel(one(panel(), 'zp-as-actions'), ZH.enlarge);
    const small = () => byLabel(one(panel(), 'zp-as-actions'), ZH.restore);
    eq('并排、没放大：有「放大」（aria-pressed=false，type=button，带提示），没有「还原」',
      [!!big(), attr(big(), 'aria-pressed'), attr(big(), 'type'), !!attr(big(), 'title'), small()], [true, 'false', 'button', true, null]);
    eq('「放大」排在「关闭」前面', acts().map(labelOf).slice(-2), [ZH.enlarge, ZH.close]);
    const before = pipe.calls.length;
    rt.click(big());
    eq('点「放大」：偏好 asWide = true，宽度 728px（1300 的 56%），主区域换成窄档排法', [prefs(), asVar(), attr(rootEl(), 'data-main')], [[null, true], '728px', 'narrow']);
    eq('按钮换成「还原」（aria-pressed=true），位置不变', [big(), attr(small(), 'aria-pressed'), acts().map(labelOf).slice(-2)], [null, 'true', [ZH.restore, ZH.close]]);
    ok('焦点还在这个按钮上（没有掉到 body）', !!small() && rt.doc.activeElement === small().node);
    rt.click(small());
    eq('点「还原」：回到默认宽度', [prefs(), asVar(), attr(rootEl(), 'data-main')], [[null, false], '390px', 'mid']);
    store.setPref('asWidth', 500); rt.flush();
    rt.click(big());
    eq('拖过再放大：宽度是放大的宽度，拖出来的宽度留着', [prefs(), asVar()], [[500, true], '728px']);
    rt.click(small());
    eq('还原：回到拖出来的 500', [prefs(), asVar()], [[500, false], '500px']);
    eq('放大、还原都不发请求', pipe.calls.length - before, 0);
    store.setPref('asWidth', null); rt.flush();
    rt.unmount();
  });
  for (const [tier, width] of [['中档', 900], ['窄档', 500]]) {
    await safe(tier + '没有拖动条', async () => {
      mount(width);
      await open();
      eq(`${tier}（浮出）：没有拖动条`, findByClass(tree(), 'zp-as-resizer').length, 0);
      eq(`${tier}（浮出）：头部没有「放大」「还原」`, [byLabel(panel(), ZH.enlarge), byLabel(panel(), ZH.restore)], [null, null]);
      store.setPref('asWide', true); rt.flush();
      eq(`${tier}（浮出）：就算偏好里放大着，也没有「还原」`, [byLabel(panel(), ZH.enlarge), byLabel(panel(), ZH.restore)], [null, null]);
      store.setPref('asWide', false); rt.flush();
      store.setPanel(false); rt.flush();
      rt.unmount();
    });
  }

  /* ---------------------------------------------------------------- */
  section('紫微师：空态');
  await safe('空态', async () => {
    mount(1300);
    await open();
    const a = panel();
    const head = one(a, 'zp-as-head');
    eq('头部：header.zp-as-head > b「紫微师」、small 上下文（盘名 · 五行局 · 选中的宫）',
      [head && head.type, text(find(head, (n) => n.type === 'b')[0]), text(find(head, (n) => n.type === 'small')[0])],
      ['header', ZH.title, ZH.context]);
    eq('头部动作（并排）：没有对话时是「放大」和「关闭」（没有「新对话」，也不再有「在新会话里继续」）',
      buttons(one(head, 'zp-as-actions')).map(labelOf), [ZH.enlarge, ZH.close]);
    const lg = log();
    eq('对话区：div.zp-chat-thread[role=log][aria-live=polite][aria-busy=false]',
      [lg && lg.type, attr(lg, 'role'), attr(lg, 'aria-live'), attr(lg, 'aria-busy')], ['div', 'log', 'polite', 'false']);
    const empty = one(lg, 'zp-as-empty');
    ok('空着：对话区里是 div.zp-as-empty', !!empty);
    eq('一句话 p.zp-l1', text(one(empty, 'zp-l1')), ZH.l1);
    const quick = one(empty, 'zp-quick');
    eq('速览 section.zp-quick：小标题 命宫 / 格局 / 这十年 / 今天',
      [quick && quick.type, find(quick, (n) => n.type === 'h4').map(text)], ['section', ZH.quickHeads]);
    eq('速览的内容是 ZWUI.quickLook 本地算的（命宫主星和解释、两个格局、大限、流日）',
      find(quick, (n) => n.type === 'p').map(text), ZH.quickLines);
    ok('速览不是对话气泡（不在 .zp-msg 里，自己也不带 zp-msg）',
      findByClass(lg, 'zp-msg').length === 0 && !classesOf(quick).includes('zp-msg'));
    const starts = one(empty, 'zp-as-starts');
    eq('起手动作 div.zp-as-starts > button.zp-btn：读这张盘、写完整报告',
      buttons(starts).map((b) => [text(b), classesOf(b).includes('zp-btn')]), ZH.starts.map((s) => [s, true]));
    const sug = one(a, 'zp-suggest');
    eq('引导问题不在空态里，而是常驻在对话区外、输入框上方：div.zp-suggest[role=group]（有名字）> button，空对话时 4 条',
      [one(empty, 'zp-suggest'), one(lg, 'zp-suggest'), attr(sug, 'role'), attr(sug, 'aria-label'), buttons(sug).map(text), buttons(sug).every((b) => attr(b, 'type') === 'button')],
      [null, null, 'group', '可以这样问', ZH.sugEmpty, true]);
    eq('空态下没有错误条、引用条；引导条只有一排',
      [errBar(), findByClass(a, 'zp-suggest').length, one(a, 'zp-quote')], [null, 1, null]);
    const form = one(a, 'zp-as-form');
    const area = ta();
    eq('输入框：form.zp-as-form > textarea（aria-label 问紫微师、占位文字）+ button.zp-send（发送，没字时禁用）',
      [form && form.type, attr(area, 'aria-label'), attr(area, 'placeholder'), attr(area, 'value'), attr(sendBtn(), 'aria-label'), !!attr(sendBtn(), 'disabled'), classesOf(sendBtn()).includes('zp-stop')],
      ['form', ZH.inputLabel, ZH.placeholder, '', ZH.send, true, false]);
    eq('免责声明 div.zp-as-foot', text(one(a, 'zp-as-foot')), ZH.disclaimer);
    const before = pipe.calls.length;
    rt.click(byLabel(starts, ZH.starts[1]));
    eq('点「写完整报告」：去报告页，不发请求；宽档面板留着',
      [store.getState().session.stage, pipe.calls.length - before, store.getState().session.panelOpen], ['report', 0, true]);
    store.setStage('board');
    rt.unmount();
    mount(900);
    await open();
    rt.click(byLabel(one(panel(), 'zp-as-starts'), ZH.starts[1]));
    eq('中档点「写完整报告」：去报告页，浮着的面板收起，不发请求',
      [store.getState().session.stage, store.getState().session.panelOpen, pipe.calls.length - before], ['report', false, 0]);
    store.setStage('board');
    rt.unmount();
  });

  /* ---------------------------------------------------------------- */
  section('紫微师：读这张盘、输入指示、停止、接着写、重试');
  mount(1300);
  await open();
  await safe('读这张盘', async () => {
    const n0 = interpretCalls().length;
    rt.click(byLabel(one(panel(), 'zp-as-starts'), ZH.starts[0]));
    await step();
    const p = last();
    eq('点「读这张盘」：发一次 /ziwei/interpret，问题为空（速览）', [interpretCalls().length - n0, p.url, p.body.question], [1, '/ziwei/interpret', '']);
    eq('没有用户气泡；空态让位给输入指示', [meTexts(), one(log(), 'zp-as-empty'), !!typing()], [[], null, true]);
    eq('输入指示 div.zp-typing > span.zp-pulse + 「正在回答…」；对话区 aria-busy=true',
      [findByClass(typing(), 'zp-pulse').length, text(typing()), attr(log(), 'aria-busy')], [1, ZH.writing, 'true']);
    eq('生成中：发送键换成停止键 button.zp-send.zp-stop（aria-label 停止）',
      [classesOf(sendBtn()), attr(sendBtn(), 'aria-label'), !!attr(sendBtn(), 'disabled')], [['zp-send', 'zp-stop'], ZH.stop, false]);
    p.send('thinking', { chars: 12 });
    await step();
    eq('思考中：「紫微师正在思考…」', text(typing()), ZH.thinking);
    p.send('delta', { text: '   ' });
    await step();
    eq('只收到空白：不出空气泡，输入指示还在（正在回答…）', [botCount(), text(typing())], [0, ZH.writing]);
    rt.click(sendBtn());
    await step();
    eq('点停止（还没写出字）：错误条「已停止」+「重试」，输入指示消失',
      [text(find(errBar(), (n) => n.type === 'span')[0]), buttons(errBar()).map(text), typing(), attr(log(), 'aria-busy')],
      [ZH.stoppedEmpty, [ZH.retry], null, 'false']);
    eq('停下后：停止键变回发送键', classesOf(sendBtn()), ['zp-send']);
    const n1 = interpretCalls().length;
    rt.click(byLabel(errBar(), ZH.retry));
    await step();
    const p2 = last();
    eq('点「重试」：同一个问题（空，速览）再问一次，不出用户气泡', [interpretCalls().length - n1, p2.body.question, meTexts()], [1, '', []]);
    eq('重试开始：错误条消失', errBar(), null);
    p2.send('delta', { text: '## 命宫\n太阳坐命' });
    await step();
    const bot = one(log(), 'zp-bot');
    const md = one(bot, 'zp-md');
    ok('回答 div.zp-msg.zp-bot > div.zp-md，走 mdToChatHtml（zp-md-h）',
      !!md && /class="zp-md-h zp-md-h2"/.test(String((attr(md, 'dangerouslySetInnerHTML') || {}).__html)));
    rt.click(sendBtn());
    await step();
    eq('写出字后停止：「已停止，内容可能不完整，可以接着写」+「接着写」',
      [text(find(errBar(), (n) => n.type === 'span')[0]), buttons(errBar()).map(text)], [ZH.stopped, [ZH.cont]]);
    const n2 = interpretCalls().length;
    rt.click(byLabel(errBar(), ZH.cont));
    await step();
    eq('点「接着写」：发续写请求（v5 的续写提示），错误条消失', [interpretCalls().length - n2, last().body.question, errBar()], [1, ZH.continuePrompt, null]);
    await finish(last(), '，接着写完。');
    eq('写完：一个回答气泡，输入指示消失，aria-busy=false', [botCount(), typing(), attr(log(), 'aria-busy')], [1, null, 'false']);
  });

  await safe('转义', async () => {
    store.ask('试一下');
    await step();
    const p = last();
    p.send('delta', { text: '<img src=x onerror=alert(1)>' });
    await step();
    const html = String((attr(findByClass(log(), 'zp-md').slice(-1)[0], 'dangerouslySetInnerHTML') || {}).__html);
    ok('回答里的尖括号被转义（不出 <img>）', !/<img/.test(html) && /&lt;img/.test(html), html);
    await finish(p, '<b>x</b>');
  });

  await safe('断连可接着写', async () => {
    typeDraft('今年事业怎么样');
    rt.key(ta(), 'Enter');
    await step();
    const p = last();
    eq('输入框里按 Enter：发出问题，气泡就是这句', [p.body.question, meTexts().slice(-1)], ['今年事业怎么样', ['今年事业怎么样']]);
    p.send('delta', { text: '写了一半' });
    await step();
    p.end();
    await step();
    eq('断连（已有正文）：「连接断了…可以接着写」+「接着写」',
      [text(find(errBar(), (n) => n.type === 'span')[0]), buttons(errBar()).map(text)], [ZH.disconnected, [ZH.cont]]);
    rt.click(byLabel(errBar(), ZH.cont));
    await step();
    await finish(last(), '写完了');
  });

  await safe('重试不重复气泡', async () => {
    typeDraft('我适合做什么工作');
    rt.key(ta(), 'Enter');
    await step();
    rt.click(sendBtn());
    await step();
    eq('没写出字就停：给「重试」', buttons(errBar()).map(text), [ZH.retry]);
    rt.click(byLabel(errBar(), ZH.retry));
    await step();
    eq('重试：同一个问题，对话里只有一个这句气泡', [last().body.question, meTexts().filter((x) => x === '我适合做什么工作').length], ['我适合做什么工作', 1]);
    await finish(last(), '答');
  });

  /* ---------------------------------------------------------------- */
  section('紫微师：时间卡定位、问这一宫');
  let natalText = '';
  await safe('定位', async () => {
    natalText = interpretCalls().slice(-1)[0].body.chartText;
    store.setTab('daily');
    rt.flush();
    store.ask('今天怎么样', { scope: true });
    await step();
    const p = last();
    /* 2026-12-14 起问答的命盘文本末尾都有【本轮带上的盘】（spec 2026-12-14_assistant-chart-layer），比较它前面的全文 */
    const natalBase = natalText.slice(0, natalText.indexOf('\n\n【本轮带上的盘】'));
    ok('时间卡提问（流日）：问题前面加了聚焦说明，命盘文字后面拼了定位',
      natalBase.length > 0 && p.body.question !== '今天怎么样' && p.body.question.endsWith('\n今天怎么样') &&
      p.body.chartText.startsWith(natalBase + '\n\n【当前定位 · 流月】') && p.body.chartText.includes('\n\n【当前定位 · 流日】'));
    eq('气泡只显示看得见的那句', meTexts().slice(-1), ['今天怎么样']);
    await finish(p);
    typeDraft('流日怎么看');
    rt.key(ta(), 'Enter');
    await step();
    const p2 = last();
    /* 2026-12-14 起打字提问也带上命盘页这一层（spec 2026-12-14_assistant-chart-layer）；以前是不带 */
    eq('停在流日页签时自己打的问题：自动带上流日（聚焦在前、命盘文字拼了流月和流日、meta 没有大限流年焦点）',
      [p2.body.question.startsWith('【本轮聚焦】') && p2.body.question.endsWith('\n流日怎么看'), p2.body.chartText.includes('\n\n【当前定位 · 流日】'), p2.body.meta.decadalFocus, p2.body.meta.yearlyFocus],
      [true, true, null, null]);
    await finish(p2);
    store.setTab('yearly');
    rt.flush();
    store.ask('今年怎么样', { scope: true });
    await step();
    ok('时间卡提问（流年）：带 meta.yearlyFocus', !!last().body.meta.yearlyFocus);
    eq('气泡只显示看得见的那句（流年）', meTexts().slice(-1), ['今年怎么样']);
    await finish(last());
  });

  await safe('问这一宫', async () => {
    store.setTab('natal');
    store.selectPalace(chart.soulIndex);
    rt.flush();
    eq('选中的宫换了：上下文行跟着换', text(find(one(panel(), 'zp-as-head'), (n) => n.type === 'small')[0]), ZH.context);
    const s = store.getState().session;
    const pal = chart.palaces[s.sel];
    const quoteText = ZW.palaceQuoteText(pal, '空宫');
    eq('黄金用例本命选中命宫：palaceQuoteText', quoteText, '命宫 癸丑 · 太阳、太阴');
    store.ask('讲讲我的命宫', { quote: { label: '这一宫', text: quoteText } });
    await step();
    eq('「问这一宫」：问题按 v5 的格式带上宫位引用', last().body.question, '【引用：这一宫】\n命宫 癸丑 · 太阳、太阴\n\n讲讲我的命宫');
    const me = findByClass(log(), 'zp-me').slice(-1)[0];
    eq('气泡：q 里是引用（标签：内容），正文是问的那句',
      [text(find(me, (n) => n.type === 'q')[0]), meTexts().slice(-1)[0]], ['这一宫：命宫 癸丑 · 太阳、太阴', '讲讲我的命宫']);
    await finish(last());
  });

  /* ---------------------------------------------------------------- */
  /* 2026-12-14（spec 2026-12-14_assistant-chart-layer）：输入区的层标签、气泡下面标出用的层 */
  section('紫微师：层标签和气泡上的层');
  await safe('层标签', async () => {
    const tools = () => one(panel(), 'zp-as-tools');
    const chip = () => one(tools(), 'zp-layer');
    store.setTab('natal');
    rt.flush();
    let c = chip();
    eq('本命页签：工具行里有中性的「本命盘」（不是金色的、没有按钮），排在模型按钮前面',
      [!!c, c && classesOf(c).includes('zp-layer-on'), c && text(c), c && buttons(c).length, findByClass(tools(), 'zp-layer').length,
        (() => { const all = find(tools(), (n) => classesOf(n).includes('zp-layer') || classesOf(n).includes('zp-model')); return all.map((n) => classesOf(n).includes('zp-layer') ? 'layer' : 'model'); })()],
      [true, false, '本命盘', 0, 1, ['layer', 'model']]);
    ok('本命盘的提示说同时带上当前大限和今年流年', /当前大限和今年流年/.test(attr(c, 'title') || ''), attr(c, 'title'));
    store.setTab('monthly');
    rt.flush();
    c = chip();
    eq('流月页签：金色的「流月 · 这个月」，带一个 ✕（不带流月，只用本命盘）',
      [classesOf(c).includes('zp-layer-on'), text(c), buttons(c).map((b) => attr(b, 'aria-label'))], [true, '流月 · 这个月', ['不带流月，只用本命盘']]);
    rt.click(buttons(c)[0]);
    c = chip();
    eq('点 ✕：变成按钮「只用本命 · 带上流月」，store 里是点掉的',
      [c.type, classesOf(c).includes('zp-layer-off'), text(c), attr(c, 'aria-label'), store.composerLayer().muted], ['button', true, '只用本命 · 带上流月', '带上流月', true]);
    rt.click(c);
    eq('再点一下恢复成金色', [classesOf(chip()).includes('zp-layer-on'), store.composerLayer().muted], [true, false]);
    const before = findByClass(log(), 'zp-msg-layer').length;
    typeDraft('事业怎么样');
    rt.key(ta(), 'Enter');
    await step();
    ok('打字发出去的请求带上了流月', /【当前定位 · 流月】/.test(last().body.chartText));
    const tags = findByClass(log(), 'zp-msg-layer');
    eq('气泡下面多了一行，标出这一问用的层（绝对叫法）', [tags.length - before, text(tags[tags.length - 1])], [1, '流月 · 2026年农历十月']);
    eq('标签不进气泡正文', meTexts().slice(-1), ['事业怎么样']);
    await finish(last());
    store.setTab('natal');
    rt.flush();
    typeDraft('讲讲命宫');
    rt.key(ta(), 'Enter');
    await step();
    eq('只用本命的提问不标', findByClass(log(), 'zp-msg-layer').length, tags.length);
    await finish(last());
    /* 换页签会把选中的宫换成那一层的命宫；还原成命宫，后面的检查照旧 */
    store.selectPalace(chart.soulIndex);
    rt.flush();
  });
  /* 2026-12-14 预览壳里看到的两处排版问题，假 DOM 量不出来，按样式规则守住 */
  {
    const css = readFileSync(join(t.root, 'src', 'ui', 'css', '80-assistant.css'), 'utf8');
    const rule = (sel) => { const m = css.match(new RegExp('\\n' + sel.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + ' \\{([^}]*)\\}')); return m ? m[1] : ''; };
    ok('气泡下的层标签 flex: none（对话区滚动时不会被压成 0 高）', /flex: none/.test(rule('.zp-msg-layer')), rule('.zp-msg-layer'));
    ok('输入区层标签不先缩（flex: 0 0 auto，最多占六成），放不下时先截模型名', /flex: 0 0 auto/.test(rule('.zp-layer')) && /max-width: min\(220px, 60%\)/.test(rule('.zp-layer')), rule('.zp-layer'));
  }

  /* ---------------------------------------------------------------- */
  section('紫微师：报告里的引用');
  await safe('引用', async () => {
    const long = '段'.repeat(700);
    store.setQuote({ label: '报告里的一段', text: long });
    rt.flush();
    eq('setQuote 截到 600 字', Array.from(store.getState().session.quote.text).length, 600);
    const chip = one(panel(), 'zp-quote');
    eq('引用条 div.zp-quote > span（标签：内容开头）+ 取消按钮',
      [text(find(chip, (n) => n.type === 'span')[0]).startsWith('报告里的一段：段段段'), buttons(chip).map((b) => attr(b, 'aria-label'))], [true, [ZH.quoteRemove]]);
    ok('有引用时没打字也能发', !attr(sendBtn(), 'disabled'));
    rt.click(byLabel(chip, ZH.quoteRemove));
    eq('点取消：引用清掉，引用条消失', [store.getState().session.quote, one(panel(), 'zp-quote')], [null, null]);
    store.setQuote({ label: '报告里的一段', text: long });
    rt.flush();
    typeDraft('这段什么意思');
    rt.click(sendBtn());
    await step();
    eq('发出：问题带上 600 字的引用和打的那句', last().body.question, '【引用：报告里的一段】\n' + '段'.repeat(600) + '\n\n这段什么意思');
    eq('发出后：引用清掉、引用条消失、草稿清空', [store.getState().session.quote, one(panel(), 'zp-quote'), store.draft(), attr(ta(), 'value')], [null, null, '', '']);
    const q = find(findByClass(log(), 'zp-me').slice(-1)[0], (n) => n.type === 'q')[0];
    eq('气泡里的引用截短显示', text(q), '报告里的一段：' + '段'.repeat(90) + '…');
    await finish(last());
    store.setQuote({ label: '报告里的一段', text: '短的一段' });
    rt.flush();
    rt.click(sendBtn());
    await step();
    eq('没打字直接发：用 v5 的默认问法', last().body.question, '【引用：报告里的一段】\n短的一段\n\n' + ZH.quoteDefault);
    await finish(last());
  });

  /* ---------------------------------------------------------------- */
  section('紫微师：新对话；没有「在新会话里继续」');
  /* 2026-12-08（spec 2026-12-08_novice-feedback §3.1）：真实用户以为那个键是收起面板，点了却新建了一个 DSH 会话。整条链路去掉 */
  await safe('没有交接', async () => {
    const before = pipe.calls.length;
    eq('头部没有叫「在新会话里继续」的按钮', byLabel(panel(), ZH.handoff), null);
    eq('store 没有 handoff 动作，session 里没有 handoff 字段', [typeof store.handoff, 'handoff' in store.getState().session], ['undefined', false]);
    ok('拼出来的 client 里没有 /ziwei/handoff', !/\/ziwei\/handoff/.test(t.client || ''));
    eq('没有多发任何请求', pipe.calls.length, before);
  });

  /* 2026-11-24（spec 2026-11-24_chat-history）：「新对话」不再清空，而是把当前对话存进历史。
     真机反馈：点了新对话，以前的对话直接没了。 */
  await safe('新对话', async () => {
    const before = store.reading().thread.length;
    const actions = () => one(panel(), 'zp-as-actions');
    const btn = byLabel(actions(), ZH.newChat);
    ok('有对话时头部有「新对话」', !!btn && before > 0);
    eq('有对话时头部动作：历史对话、新对话、放大、关闭', buttons(actions()).map(labelOf), [ZH.history, ZH.newChat, ZH.enlarge, ZH.close]);
    rt.doc.activeElement = rt.doc.body;
    rt.click(btn);
    eq('点「新对话」：对话进了历史（没有删）、面板回到空态，提示「已存到历史对话」，不带撤销',
      [store.reading().thread.length, store.reading().chats.length, store.reading().chats[0] && store.reading().chats[0].thread.length, !!one(log(), 'zp-as-empty'),
        store.getState().session.toast && store.getState().session.toast.text, buttons(one(tree(), 'zp-toast')).map(text)],
      [0, 1, before, true, ZH.archived, []]);
    ok('点完焦点在输入框（按钮自己消失了）', rt.doc.activeElement === ta().node);
    eq('开了新对话后头部：没有「新对话」，「历史对话」还在', buttons(actions()).map(labelOf), [ZH.history, ZH.enlarge, ZH.close]);
    store.dismissToast();
    /* 后面的用例接着用原来那条对话：从历史里取回来 */
    ok('从历史里取回来', store.openChat(store.reading().chats[0].id) === true);
    rt.flush();
    eq('取回来：对话和原来一样长，历史空了', [store.reading().thread.length, store.reading().chats.length], [before, 0]);
    store.ask('再问一句');
    await step();
    eq('生成中：「新对话」禁用', !!attr(byLabel(panel(), ZH.newChat), 'disabled'), true);
    await finish(last());
  });

  /* ---------------------------------------------------------------- */
  section('紫微师：历史对话（spec 2026-11-24_chat-history §3.3）');
  await safe('历史对话的标题', async () => {
    ok('ZWUi 暴露 asChatTitle', typeof ZW.asChatTitle === 'function');
    if (typeof ZW.asChatTitle !== 'function') return;
    const A = { role: 'assistant', content: '答' };
    eq('标题：第一句提问；带引用的只取问的那句；以速览开头的是「速览解读」；换行并成空格；超过 40 字截断；空对话是空串',
      [ZW.asChatTitle([{ role: 'user', content: '事业如何' }, A]),
        ZW.asChatTitle([{ role: 'user', content: '【引用：这一宫】\n命宫 癸丑 · 太阳、太阴\n\n怎么看' }, A]),
        ZW.asChatTitle([{ role: 'assistant', content: '速览正文' }, { role: 'user', content: '后来问的' }]),
        ZW.asChatTitle([{ role: 'user', content: '第一行\n第二行' }]),
        ZW.asChatTitle([{ role: 'user', content: '字'.repeat(50) }]),
        ZW.asChatTitle([])],
      ['事业如何', '怎么看', '速览解读', '第一行 第二行', '字'.repeat(40) + '…', '']);
  });

  await safe('历史对话的列表', async () => {
    /* 自己起一个环境：两条对话的内容都由这里定，不依赖前面的用例聊了什么。时间固定在 2026-11-19 10:00 */
    const e2 = bootRuntime(t.client, { now: NOW, storage: memoryStorage() });
    const st2 = e2.store;
    const rt2 = e2.rt;
    const en2 = st2.addChart(GOLDEN, '甲');
    st2.openChart(en2.id);
    rt2.width = 1300;
    rt2.mount(e2.h(e2.Main));
    st2.setPanel(true);
    rt2.flush();
    await settle(6);
    rt2.flush();
    const pn = () => one(rt2.tree(), 'zp-assistant');
    const acts = () => buttons(one(pn(), 'zp-as-actions')).map(labelOf);
    const hv = () => one(pn(), 'zp-as-history');
    const rows = () => findByClass(hv(), 'zp-as-chat');
    const rowText = (r) => [text(one(r, 'zp-as-chat-title')), text(one(r, 'zp-as-chat-meta')), classesOf(r).includes('zp-now')];
    const openBtn = (r) => one(r, 'zp-as-chat-open');
    const delBtn = (r) => buttons(r).find((n) => n !== openBtn(r) && !classesOf(n).includes('zp-as-chat-open'));
    const ta2 = () => find(pn(), (n) => n.type === 'textarea')[0] || null;
    const last2 = () => e2.pipe.calls[e2.pipe.calls.length - 1];
    const step2 = async () => { await settle(6); rt2.flush(); };
    const qa = async (q, ans) => { st2.ask(q); await step2(); last2().send('done', { text: ans }).end(); await step2(); };
    const histBtn = () => byLabel(one(pn(), 'zp-as-actions'), ZH.history);

    eq('没有对话也没有历史：头部没有「历史对话」', acts(), [ZH.enlarge, ZH.close]);
    await qa('事业如何', '事业答');
    eq('有对话：头部多了「历史对话」和「新对话」', acts(), [ZH.history, ZH.newChat, ZH.enlarge, ZH.close]);
    rt2.click(byLabel(one(pn(), 'zp-as-actions'), ZH.newChat));
    st2.dismissToast();
    rt2.flush();
    await qa('感情如何', '感情答');

    eq('「历史对话」是个开关：没点开时 aria-pressed=false', attr(histBtn(), 'aria-pressed'), 'false');
    rt2.doc.activeElement = rt2.doc.body;
    rt2.click(histBtn());
    ok('点开后焦点在「历史对话」按钮上（输入框卸掉了，焦点不能掉到 body）', rt2.doc.activeElement === histBtn().node);
    eq('点开：面板里换成列表 div.zp-as-history[role=region][aria-label=历史对话]；头部和免责声明留着，对话区、引导问题、输入框不在',
      [!!hv(), attr(hv(), 'role'), attr(hv(), 'aria-label'), !!one(pn(), 'zp-as-head'), text(one(pn(), 'zp-as-foot')),
        !!one(pn(), 'zp-chat-thread'), !!one(pn(), 'zp-suggest'), !!ta2(), attr(histBtn(), 'aria-pressed')],
      [true, 'region', ZH.history, true, ZH.disclaimer, false, false, false, 'true']);
    eq('列表是 ul.zp-as-chats > li.zp-as-chat；当前对话排第一并标出，后面是历史；每行有标题、日期和条数',
      [one(hv(), 'zp-as-chats') && one(hv(), 'zp-as-chats').type, rows().map((r) => r.type), rows().map(rowText)],
      ['ul', ['li', 'li'], [['感情如何', '当前 · 2 条', true], ['事业如何', '11月19日 10:00 · 2 条', false]]]);
    eq('每行两个按钮：打开（button.zp-as-chat-open）和删除（名字里带着是哪一条）',
      rows().map((r) => [openBtn(r).type, attr(delBtn(r), 'aria-label')]), [['button', '删除对话：感情如何'], ['button', '删除对话：事业如何']]);
    ok('列表里每个按钮都有文字或 aria-label', buttons(hv()).length > 0 && buttons(hv()).every((n) => text(n).trim() || attr(n, 'aria-label')));

    /* 任务在跑：历史行不能点；流式增量不让列表重画 */
    st2.ask('再问一句');
    await step2();
    eq('紫微师在回答：历史那一行不能点（title 说明原因），当前这一行的条数跟着变', [attr(openBtn(rows()[1]), 'disabled'), attr(openBtn(rows()[1]), 'title'), rowText(rows()[0])[1]],
      [true, ZH.historyBusy, '当前 · 3 条']);
    last2().send('delta', { text: '第一段' });
    await step2();
    const c0 = rt2.count('AssistantHistory');
    last2().send('delta', { text: '第二段' }).send('delta', { text: '第三段' });
    await step2();
    eq('流式增量到来：列表不重画', rt2.count('AssistantHistory') - c0, 0);
    last2().send('done', { text: '第一段第二段第三段' }).end();
    await step2();
    eq('答完：历史那一行又能点了', attr(openBtn(rows()[1]), 'disabled'), undefined);

    /* 切到一条历史 */
    rt2.doc.activeElement = rt2.doc.body;
    rt2.click(openBtn(rows()[1]));
    await step2();
    eq('点一条历史：切到那条对话、回到对话视图，原来的当前对话进了历史',
      [!!hv(), st2.reading().thread.map((m) => m.content), st2.reading().chats.map((c) => c.thread[0].content), attr(histBtn(), 'aria-pressed')],
      [false, ['事业如何', '事业答'], ['感情如何'], 'false']);
    ok('切过去之后焦点在输入框', !!ta2() && rt2.doc.activeElement === ta2().node);
    eq('对话区里是那条对话的气泡', findByClass(one(pn(), 'zp-chat-thread'), 'zp-me').map((n) => text(n)), ['事业如何']);

    /* 删除和撤销 */
    rt2.click(histBtn());
    rt2.doc.activeElement = rt2.doc.body;
    rt2.click(delBtn(rows()[1]));
    const tt = () => st2.getState().session.toast;
    eq('删一条历史：这一行没了，提示可撤销', [rows().map((r) => rowText(r)[0]), tt() && tt().text, buttons(one(rt2.tree(), 'zp-toast')).map(text)],
      [['事业如何'], ZH.chatRemoved, [ZH.undo]]);
    ok('删完焦点不掉到 body 上（那个按钮已经不在了）', rt2.doc.activeElement !== rt2.doc.body);
    rt2.click(byLabel(one(rt2.tree(), 'zp-toast'), ZH.undo));
    eq('撤销：那一行回来', rows().map((r) => rowText(r)[0]), ['事业如何', '感情如何']);
    st2.dismissToast();
    rt2.flush();
    rt2.click(delBtn(rows()[0]));
    eq('删当前对话：清空当前对话（可撤销），列表里只剩历史', [st2.reading().thread.length, rows().map((r) => rowText(r)[0]), tt() && tt().text, buttons(one(rt2.tree(), 'zp-toast')).map(text)],
      [0, ['感情如何'], ZH.cleared, [ZH.undo]]);
    st2.dismissToast();
    rt2.flush();

    /* 返回对话、空列表 */
    rt2.click(byLabel(hv(), ZH.historyBack));
    eq('点「返回对话」：回到对话视图', [!!hv(), !!one(pn(), 'zp-chat-thread'), attr(histBtn(), 'aria-pressed')], [false, true, 'false']);
    rt2.click(histBtn());
    rt2.click(delBtn(rows()[0]));
    st2.dismissToast();
    rt2.flush();
    eq('一条都没有了：列表换成一句说明', [rows().length, text(one(hv(), 'zp-as-history-empty'))], [0, ZH.historyEmpty]);
    rt2.click(byLabel(hv(), ZH.historyBack));
    eq('没有对话也没有历史了：头部的「历史对话」也不在了', acts(), [ZH.enlarge, ZH.close]);

    /* 关面板再开：看到的是对话，不是列表 */
    await qa('财运如何', '财运答');
    rt2.click(histBtn());
    st2.setPanel(false);
    rt2.flush();
    st2.setPanel(true);
    rt2.flush();
    await step2();
    eq('列表开着时关面板，再打开：回到对话', [!!hv(), !!one(pn(), 'zp-chat-thread')], [false, true]);
    rt2.unmount();
  });

  /* ---------------------------------------------------------------- */
  section('紫微师：草稿和按键');
  await safe('草稿', async () => {
    const n0 = pipe.calls.length;
    typeDraft('草稿-甲');
    eq('打字：草稿进 store（按盘），输入框受它控制，发送键可用', [store.draft(), attr(ta(), 'value'), !!attr(sendBtn(), 'disabled')], ['草稿-甲', '草稿-甲', false]);
    rt.key(ta(), 'Enter', { shiftKey: true });
    rt.key(ta(), 'Enter', { isComposing: true });
    rt.key(ta(), 'Enter', { keyCode: 229 });
    eq('Shift+Enter、输入法组字时的 Enter：都不发', pipe.calls.length - n0, 0);
    rt.click(byLabel(panel(), ZH.close));
    await open();
    eq('关面板再开：草稿还在', attr(ta(), 'value'), '草稿-甲');
    rt.unmount();
    mount(1300);
    await step();
    eq('面板卸载再挂载：面板还开着，草稿还在', [!!panel(), attr(ta(), 'value')], [true, '草稿-甲']);
    ok('草稿不写进存储', !J(storage.dump()).includes('草稿-甲'));
    rt.key(ta(), 'Enter');
    await step();
    eq('Enter 发出草稿，草稿清空', [last().body.question, store.draft(), attr(ta(), 'value')], ['草稿-甲', '', '']);
    await finish(last());
  });

  /* ---------------------------------------------------------------- */
  section('紫微师：跟随到底部');
  await safe('跟随', async () => {
    const node = log().node;
    const scroll = (top, height, client = 400) => {
      node.scrollTop = top; node.scrollHeight = height; node.clientHeight = client;
      log().props.onScroll({ currentTarget: node, target: node });
    };
    scroll(600, 1000);
    store.ask('跟随一下');
    await step();
    const p = last();
    node.scrollHeight = 1200;
    p.send('delta', { text: '一' });
    await step();
    eq('在底部时：新内容来了跟到底', node.scrollTop, 1200);
    scroll(700, 1200);
    node.scrollHeight = 1300;
    p.send('delta', { text: '二' });
    await step();
    eq('离底部 100px（> 48）：不跟随', node.scrollTop, 700);
    scroll(860, 1300);
    node.scrollHeight = 1500;
    p.send('delta', { text: '三' });
    await step();
    eq('回到离底部 40px（< 48）：又跟随', node.scrollTop, 1500);
    await finish(p);
  });

  /* ---------------------------------------------------------------- */
  section('紫微师：流式的代价');
  await safe('对话流式', async () => {
    store.ask('看重渲染');
    await step();
    const p = last();
    p.send('delta', { text: '第' });
    await step();
    const htmlOf = () => findByClass(log(), 'zp-md').map((n) => attr(n, 'dangerouslySetInnerHTML'));
    const before = htmlOf();
    const c0 = { head: rt.count('AssistantHead'), ctx: rt.count('AssistantContext'), comp: rt.count('AssistantComposer'), thread: rt.count('AssistantThread') };
    for (let i = 0; i < 100; i++) {
      p.send('delta', { text: '字' });
      await step(1);
    }
    const after = htmlOf();
    ok('100 次增量真的到了（最后一条回答 101 字）', String(after[after.length - 1] && after[after.length - 1].__html).includes('第' + '字'.repeat(100)));
    ok('对话区跟着增量重渲染（≥ 100 次）', rt.count('AssistantThread') - c0.thread >= 100, String(rt.count('AssistantThread') - c0.thread));
    eq('前面每条回答的 __html 对象原样不变（=== ），只有最后一条换了',
      [after.length === before.length, after.slice(0, -1).every((o, i) => o === before[i]), after[after.length - 1] !== before[before.length - 1]], [true, true, true]);
    eq('100 次增量：头部、上下文行、输入框都不重渲染',
      [rt.count('AssistantHead') - c0.head, rt.count('AssistantContext') - c0.ctx, rt.count('AssistantComposer') - c0.comp], [0, 0, 0]);
    await finish(p, '第' + '字'.repeat(100));
  });

  await safe('报告流式时的空态', async () => {
    rt.click(byLabel(one(panel(), 'zp-as-actions'), ZH.newChat));
    store.dismissToast();
    rt.flush();
    ok('清空后是空态（速览在）', !!one(log(), 'zp-quick'));
    store.startReport();
    await step();
    const p = last();
    eq('报告在写：空态还在；「读这张盘」和引导问题禁用，报告按钮可点（去看进度）；提示去报告里看进度；输入框不能发送，也不是停止键（停报告在报告页）',
      [!!one(log(), 'zp-quick'), buttons(one(log(), 'zp-as-starts')).map((b) => [text(b), !!attr(b, 'disabled')]),
        buttons(one(panel(), 'zp-suggest')).every((b) => !!attr(b, 'disabled')), text(typing()),
        classesOf(sendBtn()), attr(sendBtn(), 'aria-label'), !!attr(sendBtn(), 'disabled'), attr(ta(), 'placeholder')],
      [true, [[ZH.starts[0], true], [ZH.openReport, false]], true, ZH.reportRunning, ['zp-send'], '发送', true, '报告写完后再提问']);
    rt.click(sendBtn());
    eq('报告在写时点发送键：报告照常在写', store.job() && store.job().kind, 'report');
    p.send('delta', { text: '## 一、命盘总览\n' });
    await step();
    const c0 = { quick: rt.count('AssistantQuick'), head: rt.count('AssistantHead'), comp: rt.count('AssistantComposer'), ctx: rt.count('AssistantContext') };
    for (let i = 0; i < 100; i++) {
      p.send('delta', { text: '文' });
      await step(1);
    }
    ok('报告的 100 次增量真的到了', String(store.reading().report.text).endsWith('文'.repeat(100)));
    eq('100 次报告增量：速览、头部、输入框、上下文行都不重渲染',
      [rt.count('AssistantQuick') - c0.quick, rt.count('AssistantHead') - c0.head, rt.count('AssistantComposer') - c0.comp, rt.count('AssistantContext') - c0.ctx], [0, 0, 0, 0]);
    await finish(p, '## 一、命盘总览\n' + '文'.repeat(100));
    eq('报告写完：空态里的报告按钮变成「查看完整报告」', buttons(one(log(), 'zp-as-starts')).map(text), [ZH.starts[0], ZH.openReport]);
  });

  /* ---------------------------------------------------------------- */
  section('紫微师：引导问题常驻');
  await safe('引导问题', async () => {
    const bar = () => one(panel(), 'zp-suggest');
    eq('对话是空的：4 条', [findByClass(panel(), 'zp-suggest').length, buttons(bar()).map(text)], [1, ZH.sugEmpty]);
    rt.click(byLabel(bar(), ZH.sugEmpty[2]));
    await step();
    eq('点一条通用问题：直接发出，不带引用', [last().body.question, meTexts()], [ZH.sugEmpty[2], [ZH.sugEmpty[2]]]);
    ok('生成中引导问题还在，只是禁用', buttons(bar()).length >= 3 && buttons(bar()).every((b) => !!attr(b, 'disabled')));
    await finish(last());
    eq('有对话之后引导还在（3 条，在对话区外）；报告写完了，第三条换成「说得再通俗一点」',
      [one(log(), 'zp-suggest'), buttons(bar()).map(text), buttons(bar()).some((b) => !!attr(b, 'disabled'))], [null, ZH.sugReport, false]);
    const pal = chart.palaces[store.getState().session.sel];
    rt.click(byLabel(bar(), ZH.sugReport[0]));
    await step();
    eq('「讲讲命宫」带上选中宫位的星曜作引用', last().body.question, '【引用：这一宫】\n' + ZW.palaceQuoteText(pal, '空宫') + '\n\n讲讲' + pal.name);
    await finish(last());
    /* 引导跟着正在看的东西走：换一宫、换到流年 */
    store.selectPalace((store.getState().session.sel + 3) % 12);
    store.setTab('yearly');
    rt.flush();
    const palNow = chart.palaces[store.getState().session.sel];
    eq('换了宫、切到流年：第一条是新选的宫，第二条问今年', buttons(bar()).map(text).slice(0, 2), ['讲讲' + palNow.name, '今年怎么样']);
    rt.click(byLabel(bar(), '今年怎么样'));
    await step();
    eq('问「今年怎么样」：带上流年的定位（yearlyFocus），气泡里只有那句话', [last().body.meta.yearlyFocus, meTexts().slice(-1)], [2026, ['今年怎么样']]);
    await finish(last());
    store.setTab('natal');
    store.selectPalace(chart.soulIndex);
    rt.flush();
  });

  /* ---------------------------------------------------------------- */
  section('紫微师：面板关着时写完');
  await safe('查看', async () => {
    store.setPanel(false);
    rt.flush();
    store.ask('关着问');
    await step();
    await finish(last());
    const toast = one(tree(), 'zp-toast');
    eq('面板关着时答完：提示「紫微师回答好了」带「查看」', [text(find(toast, (n) => n.type === 'span')[0]), buttons(toast).map(text)], [ZH.answerReady, [ZH.view]]);
    rt.click(byLabel(toast, ZH.view));
    await step();
    eq('点「查看」：面板打开，看到这次的回答', [store.getState().session.panelOpen, !!panel(), meTexts().slice(-1)], [true, true, ['关着问']]);
  });

  /* ---------------------------------------------------------------- */
  section('紫微师：空回答');
  await safe('空回答', async () => {
    const n = botCount();
    store.ask('空的');
    await step();
    const p = last();
    p.send('start', {});
    await step();
    eq('流式还没有字：只有输入指示，没有新气泡', [!!typing(), botCount()], [true, n]);
    p.send('done', { text: '' }).end();
    await step();
    eq('写完了也是空的：没有空气泡', [typing(), botCount()], [null, n]);
  });

  rt.unmount();
}
