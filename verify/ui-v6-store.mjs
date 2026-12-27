/**
 * verify/ui-v6-store.mjs — SSE 客户端与 store（T3b）
 *
 * 由 verify/ui-v6.mjs 调用（不单独运行）。被测的是 window.ZWStore：
 *   openInterpretStream  SSE 解析和结束语义（v5 openStream）
 *   createStore          会话态、按命盘 key 的解读数据、后台任务、落盘
 *   buildInterpretBody   /ziwei/interpret 的请求体
 * 全部在 vm 里跑：内存版 storage、假 fetch（fakeFetch 一次给完；streamFetch 一块一块推）、固定时钟、手动定时器。
 * 只用黄金用例（1992-05-03 09:30，男，经度 105.97）；第二张盘是同一生辰的女命（key 不同）。
 * "今天"固定为 2026-11-19。期望值都是字面量，或取自 verify/fixtures/horoscope-reference.json。
 */
import { loadBundle, makeCtx, memoryStorage, fakeFetch, streamFetch, settle } from './client-harness.mjs';

const GOLDEN = {
  name: '', calendar: 'solar', year: 1992, month: 5, day: 3, isLeap: false, hour: 9, minute: 30, gender: 'male',
  longitude: '105.97', city: '', place: '', occupation: '',
  settings: { yearDivide: 'normal', monthDivide: 'exact', dayDivide: 'current', fixLeap: true }
};
const GOLDEN_F = Object.assign({}, GOLDEN, { gender: 'female' });
const KEY_A = 'solar|1992|5|3|0|9|30|male|105.97|normal,exact,current,1';
const KEY_B = 'solar|1992|5|3|0|9|30|female|105.97|normal,exact,current,1';
const KEY_SAMPLE = 'solar|1990|6|15|0|15|30|male||normal,exact,current,1';
const READINGS = 'ziwei-pro.readings.v2';
const TODAY = { y: 2026, m: 11, d: 19 };
/* 本机时区的 2026-11-19 10:00（todayOf 按本地日期取） */
const NOW = new Date(2026, 10, 19, 10, 0, 0).getTime();

const ZH = {
  aiStopped: '已停止，内容可能不完整，可以接着写',
  aiStoppedEmpty: '已停止',
  aiDisconnected: '连接断了，内容可能不完整，可以接着写',
  aiDisconnectedEmpty: '连接断了，没收到内容，可以重试',
  aiContinuePrompt: '请接着上文继续写：从断处接着写，不要重复已写内容，也不要重新开头。',
  reportRestored: '重新生成没有写出内容，已保留原报告',
  libDeleted: '已删除命盘',
  undo: '撤销',
  undoDone: '已撤销',
  aiThreadCleared: '已清空对话',
  sampleChart: '示例盘',
  view: '查看',
  aiAnswerReady: '紫微师回答好了',
  reportReadyToast: '完整报告写好了',
  edgeBack: '再往前就到出生以前了',
  edgeForward: '再往后超出了这张盘能排的范围'
};

const J = (v) => JSON.stringify(v);
const clone = (x) => JSON.parse(JSON.stringify(x));

/** 手动定时器：记下 setTimeout，测试自己决定什么时候跑 */
function manualTimers() {
  let seq = 0;
  const pending = new Map();
  return {
    pending,
    setTimeout: (fn, ms) => { const id = ++seq; pending.set(id, { fn, ms }); return id; },
    clearTimeout: (id) => { pending.delete(id); },
    runAll() { const list = [...pending.values()]; pending.clear(); list.forEach((x) => x.fn()); return list.length; },
    delays() { return [...pending.values()].map((x) => x.ms); }
  };
}

function readMap(storage) {
  try { return JSON.parse(storage.getItem(READINGS) || '{}'); } catch { return {}; }
}

export default async function store(t) {
  const { ok, section } = t;
  const eq = (name, got, want) => ok(name, J(got) === J(want), `got ${J(got)} want ${J(want)}`);

  section('v6 store：装载');
  const loaded = t.client ? loadBundle(t.client, { globals: { AbortController } }) : null;
  if (loaded && loaded.entry) {
    try { const plugin = loaded.materialize(); plugin.apply(makeCtx({}).ctx); } catch { /* 下面的断言会失败 */ }
  }
  const S = loaded && loaded.win.ZWStore;
  const E = loaded && loaded.win.ZWEngine;
  const C = loaded && loaded.win.ZWCore;
  const Z = loaded && loaded.win.ZWUi;
  ok('拿到 window.ZWStore、ZWEngine、ZWCore', !!S && !!E && !!C);
  if (!S || !E || !C) return;
  const API = ['createStore', 'getStore', 'buildInterpretBody', 'openInterpretStream'];
  const missing = API.filter((k) => typeof S[k] !== 'function');
  ok('ZWStore 有 createStore / getStore / buildInterpretBody / openInterpretStream', missing.length === 0, 'missing: ' + missing.join(', '));
  if (missing.length) return;
  ok('定义时没有创建默认 store（getStore 第一次调用才建）', typeof S.hasDefaultStore === 'function' && S.hasDefaultStore() === false);

  const chart = E.computeChart({ calendar: 'solar', year: 1992, month: 5, day: 3, hour: 9, minute: 30, gender: 'male', longitude: 105.97 });
  ok('黄金用例排盘成功（命宫在丑，soulIndex 11）', !chart.error && chart.soulIndex === 11);

  /* ================================================================ */
  section('v6 SSE 客户端：openInterpretStream');
  const record = () => {
    const log = { start: 0, thinking: [], deltas: [], done: [], finish: [] };
    return {
      log,
      cb: {
        onStart: () => { log.start++; },
        onThinking: (n) => { log.thinking.push(n); },
        onDelta: (s) => { log.deltas.push(s); },
        onDone: (s) => { log.done.push(s); },
        onFinish: (err, issue, produced) => { log.finish.push([err, issue, produced]); }
      }
    };
  };

  {
    const f = fakeFetch([{ sse: [['start', {}], ['thinking', { chars: 12 }], ['delta', { text: '甲' }], ['delta', { text: '乙' }], ['done', { text: '甲乙' }]] }]);
    const r = record();
    S.openInterpretStream(Object.assign({ fetch: f, body: { question: 'q', mode: 'brief' } }, r.cb));
    await settle();
    const c = f.calls[0] || {};
    eq('请求：POST /ziwei/interpret，JSON 正文原样', [c.url, c.init && c.init.method, c.init && c.init.headers && c.init.headers['Content-Type'], c.body],
      ['/ziwei/interpret', 'POST', 'application/json', { question: 'q', mode: 'brief' }]);
    eq('delta、delta、done → 依次回调，干净结束（onFinish 一次，无错误）', [r.log.start, r.log.thinking, r.log.deltas, r.log.done, r.log.finish],
      [1, [12], ['甲', '乙'], ['甲乙'], [['', null, '甲乙']]]);
  }
  {
    const f = fakeFetch([{ sse: [['delta', { text: '半句' }]] }]);
    const r = record();
    S.openInterpretStream(Object.assign({ fetch: f, body: {} }, r.cb));
    await settle();
    eq('没有 done 就关闭 → 断连原因 + stream-closed + 可继续', r.log.finish, [[ZH.aiDisconnected, { kind: 'stream-closed', canContinue: true }, '半句']]);
  }
  {
    const f = fakeFetch([{ sse: [['start', {}]] }]);
    const r = record();
    S.openInterpretStream(Object.assign({ fetch: f, body: {} }, r.cb));
    await settle();
    eq('什么都没写就关闭 → 不可继续', r.log.finish, [[ZH.aiDisconnectedEmpty, { kind: 'stream-closed', canContinue: false }, '']]);
  }
  {
    const f = streamFetch();
    const r = record();
    S.openInterpretStream(Object.assign({ fetch: f, body: {} }, r.cb));
    await settle();
    const p = f.calls[0];
    p.raw('event: del');
    await settle();
    p.raw('ta\ndata: {"text":"分');
    await settle();
    const mid = r.log.deltas.length;
    p.raw('块"}\n\nevent: done\ndata: {"text":"分块"}\n\n');
    await settle();
    eq('一个 SSE 块拆在几次读里：拼好后才回调，结果正确', [mid, r.log.deltas, r.log.done, r.log.finish], [0, ['分块'], ['分块'], [['', null, '分块']]]);
  }
  {
    const f = streamFetch();
    const r = record();
    S.openInterpretStream(Object.assign({ fetch: f, body: {} }, r.cb));
    await settle();
    f.calls[0].raw('event: mystery\ndata: {"text":"不该出现"}\n\n').raw('event: delta\ndata: {坏 json\n\n').send('delta', { text: '好' }).send('done', { text: '好' });
    await settle();
    eq('不认识的事件、坏 JSON 跳过，后面照常', [r.log.deltas, r.log.finish], [['好'], [['', null, '好']]]);
  }
  {
    const f = fakeFetch([{ status: 503, json: { reason: '模型暂时不可用' } }, { status: 500, text: 'oops' }]);
    const r1 = record();
    S.openInterpretStream(Object.assign({ fetch: f, body: {} }, r1.cb));
    const r2 = record();
    S.openInterpretStream(Object.assign({ fetch: f, body: {} }, r2.cb));
    await settle();
    eq('HTTP 503 带 { reason } → 原因就是它；不是 JSON → HTTP 500', [r1.log.finish, r2.log.finish],
      [[['模型暂时不可用', null, '']], [['HTTP 500', null, '']]]);
  }
  {
    const f = fakeFetch([{ sse: [['delta', { text: '写了' }], ['error', { reason: '超时了', kind: 'timeout', canContinue: true }]] }]);
    const r = record();
    S.openInterpretStream(Object.assign({ fetch: f, body: {} }, r.cb));
    await settle();
    eq('error 事件 → 原因和 issue 原样交出', r.log.finish, [['超时了', { reason: '超时了', kind: 'timeout', canContinue: true }, '写了']]);
  }
  {
    const f = fakeFetch([{ error: '网络断了' }]);
    const r = record();
    S.openInterpretStream(Object.assign({ fetch: f, body: {} }, r.cb));
    await settle();
    eq('fetch 失败 → 错误信息 + kind error', r.log.finish, [['网络断了', { kind: 'error', canContinue: false }, '']]);
  }
  {
    const f = streamFetch();
    const r = record();
    const handle = S.openInterpretStream(Object.assign({ fetch: f, body: {} }, r.cb));
    await settle();
    const p = f.calls[0];
    p.send('delta', { text: 'abc' });
    await settle();
    handle.abort(true);
    const right = J(r.log.finish);
    p.send('delta', { text: '不该出现' }).send('done', { text: 'abc不该出现' });
    handle.abort(true);
    await settle();
    eq('用户停止 → 马上结束：stopped + 可继续；之后的事件不再回调，onFinish 只调一次',
      [JSON.parse(right), r.log.deltas, r.log.done, r.log.finish.length],
      [[[ZH.aiStopped, { kind: 'stopped', canContinue: true }, 'abc']], ['abc'], [], 1]);
    ok('用户停止时中止了请求（signal.aborted）', !!(p.init.signal && p.init.signal.aborted));
  }
  {
    const f = streamFetch();
    const r = record();
    const handle = S.openInterpretStream(Object.assign({ fetch: f, body: {} }, r.cb));
    await settle();
    handle.abort(true);
    await settle();
    eq('还没写就停止 → 已停止、不可继续', r.log.finish, [[ZH.aiStoppedEmpty, { kind: 'stopped', canContinue: false }, '']]);
  }
  {
    /* 没有 AbortController 的环境（默认沙箱）：停止照样马上结束，读循环自己退出并 cancel 掉 reader */
    const bare = loadBundle(t.client);
    let S2 = null;
    try { bare.materialize().apply(makeCtx({}).ctx); S2 = bare.win.ZWStore; } catch { S2 = null; }
    const f = streamFetch();
    const r = record();
    const handle = S2 ? S2.openInterpretStream(Object.assign({ fetch: f, body: {} }, r.cb)) : null;
    await settle();
    const p = f.calls[0];
    if (p) p.send('delta', { text: '有' });
    await settle();
    if (handle) handle.abort(true);
    if (p) p.send('delta', { text: '不该出现' }).send('done', { text: '有不该出现' });
    await settle();
    eq('没有 AbortController 时停止：照样结束、之后不回调、reader 被 cancel',
      [!!p && p.init.signal === undefined, r.log.deltas, r.log.finish, !!p && p.cancelled],
      [true, ['有'], [[ZH.aiStopped, { kind: 'stopped', canContinue: true }, '有']], true]);
  }

  /* ================================================================ */
  section('v6 store：buildInterpretBody');
  const B = (o) => S.buildInterpretBody(Object.assign({ chart, input: GOLDEN, now: NOW, core: C, tab: 'natal', when: TODAY, mode: 'brief', question: '事业', history: [] }, o));
  /* 面板的定位按农历年算（spec 2026-12-14_assistant-chart-layer），「当前定位」那句写明是农历年 */
  const full = C.fullChartText(chart, { currentAge: 35, currentYear: 2026, yearBasis: 'lunar' });
  /* 2026-12-14（spec 2026-12-14_assistant-chart-layer）：问答的命盘文本末尾多一段【本轮带上的盘】 */
  const INV0 = Z.layerInventory(chart, null, { lunarYear: 2026, age: 35 });
  const fullInv = full + '\n\n' + INV0;
  const b0 = B({});
  eq('请求体字段：chartText, mode, question, history, meta', Object.keys(b0), ['chartText', 'mode', 'question', 'history', 'meta']);
  eq('meta：称呼、出生地、职业、性别、虚岁 35、2026 年、两个聚焦为空', b0.meta,
    { name: '', place: '', occupation: '', gender: 'male', currentAge: 35, currentYear: 2026, decadalFocus: null, yearlyFocus: null });
  ok('chartText = fullChartText(chart, { currentAge: 35, currentYear: 2026 }) + 空行 + 【本轮带上的盘】，以引擎的命盘文字开头',
    b0.chartText === fullInv && b0.chartText.startsWith(E.chartText(chart)), b0.chartText.slice(full.length));
  eq('mode：report 原样，其他一律 brief；question 原样', [B({ mode: 'report' }).mode, B({ mode: 'x' }).mode, b0.question], ['report', 'brief', '事业']);
  const meta2 = B({ input: Object.assign({}, GOLDEN, { name: '测试', place: '某地', occupation: '工程师', gender: 'female' }) }).meta;
  eq('meta 的称呼、出生地、职业、性别取自输入', [meta2.name, meta2.place, meta2.occupation, meta2.gender], ['测试', '某地', '工程师', 'female']);
  const hist = Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: 'm' + i, extra: 1 }));
  const bh = B({ history: hist }).history;
  eq('history 只带最后 20 条，只留 role / content', [bh.length, bh[0], bh[19]], [20, { role: 'user', content: 'm10' }, { role: 'assistant', content: 'm29' }]);
  eq('没有 scope 时各页签都不带聚焦', ['decadal', 'yearly', 'monthly', 'daily'].map((tab) => { const b = B({ tab }); return [b.meta.decadalFocus, b.meta.yearlyFocus, b.chartText === fullInv, b.question]; }),
    [[null, null, true, '事业'], [null, null, true, '事业'], [null, null, true, '事业'], [null, null, true, '事业']]);
  const bd = B({ tab: 'decadal', scope: true });
  const by = B({ tab: 'yearly', scope: true });
  eq('scope + 大限 → meta.decadalFocus [33, 42]；流年 → meta.yearlyFocus 2026；chartText 不变',
    [bd.meta.decadalFocus, bd.meta.yearlyFocus, bd.chartText === fullInv, bd.question, by.meta.decadalFocus, by.meta.yearlyFocus, by.chartText === fullInv, by.question],
    [[33, 42], null, true, '事业', null, 2026, true, '事业']);
  const bm = B({ tab: 'monthly', scope: true });
  ok('scope + 流月 → chartText = 全文 + 空行 + 【当前定位 · 流月】（己亥月）',
    bm.chartText.startsWith(full + '\n\n【当前定位 · 流月】') && bm.chartText.includes('己亥月') && bm.meta.decadalFocus === null && bm.meta.yearlyFocus === null,
    bm.chartText.slice(full.length, full.length + 80));
  ok('scope + 流月 → question 以【本轮聚焦】开头、以用户的话结尾', bm.question.startsWith('【本轮聚焦】') && bm.question.endsWith('\n事业'), bm.question);
  const bdd = B({ tab: 'daily', scope: true });
  ok('scope + 流日 → 定位先流月（己亥月）、再流日 2026-11-19 丁酉日，question 带聚焦', bdd.chartText.startsWith(full + '\n\n【当前定位 · 流月】') && bdd.chartText.includes('\n\n【当前定位 · 流日】公历 2026-11-19') &&
    bdd.chartText.includes('丁酉') && bdd.question.startsWith('【本轮聚焦】'), bdd.chartText.slice(full.length, full.length + 80));
  eq('scope + 本命 → 什么都不加（只有清单）', [B({ scope: true }).chartText === fullInv, B({ scope: true }).question, B({ scope: true }).meta.decadalFocus], [true, '事业', null]);
  eq('空问题 + 流月 scope → question 只有聚焦说明', B({ tab: 'monthly', scope: true, question: '' }).question.startsWith('【本轮聚焦】'), true);

  /* 2026-12-14（spec 2026-12-14_assistant-chart-layer）：定位按这一层那一天的农历年和虚岁算；末尾列出本轮带上的盘 */
  section('v6 store：buildInterpretBody 按这一层的日子定位');
  {
    const LO = (tab, w) => Z.layerOf(chart, tab, w, TODAY);
    const y30 = B({ layer: LO('yearly', { y: 2030, m: 7, d: 1 }), question: '这一年怎么样' });
    eq('流年 2030：meta 写 2030 年、虚岁 39、yearlyFocus 2030', [y30.meta.currentYear, y30.meta.currentAge, y30.meta.yearlyFocus, y30.meta.decadalFocus], [2030, 39, 2030, null]);
    ok('流年 2030：命盘文本的「当前定位」是 2030 年（庚戌），不是今天的 2026 年', /排盘基准年 2030，虚岁 39/.test(y30.chartText) && /流年 2030：庚戌/.test(y30.chartText) && !/流年 2026：/.test(y30.chartText),
      (y30.chartText.match(/【当前定位】[^\n]*/) || [''])[0]);
    const spring = B({ now: new Date(2027, 0, 20, 12, 0, 0).getTime() });
    ok('只用本命、今天在春节前（2027-01-20）：按农历 2026 年（丙午）、虚岁 35，不是公历 2027', spring.meta.currentYear === 2026 && spring.meta.currentAge === 35 &&
      /流年 2026：丙午/.test(spring.chartText) && !/流年 2027/.test(spring.chartText), J([spring.meta.currentYear, spring.meta.currentAge]));
    const m27 = B({ layer: LO('monthly', { y: 2027, m: 2, d: 10 }) });
    ok('流月 2027 年正月：定位是 2027 年（丁未）、虚岁 36，流月段是壬寅月', m27.meta.currentYear === 2027 && m27.meta.currentAge === 36 &&
      /流年 2027：丁未/.test(m27.chartText) && /【当前定位 · 流月】[^\n]*壬寅月/.test(m27.chartText), J([m27.meta.currentYear, m27.meta.currentAge]));
    const mon = B({ layer: LO('monthly', TODAY) });
    ok('带流月：命盘文本 = 全文 + 流月段 + 清单（清单说没带上流日）', mon.chartText.startsWith(full + '\n\n【当前定位 · 流月】') &&
      mon.chartText.endsWith('\n\n' + Z.layerInventory(chart, LO('monthly', TODAY), { lunarYear: 2026, age: 35 })) && /没带上：流日。/.test(mon.chartText));
    const day = B({ layer: LO('daily', TODAY) });
    ok('带流日：先流月段、再流日段，清单把两层都列上', day.chartText.includes('\n\n【当前定位 · 流月】') && day.chartText.includes('\n\n【当前定位 · 流日】') &&
      /流月（农历2026年十月）和流日（公历 2026-11-19）/.test(day.chartText) && !/没带上：/.test(day.chartText));
    eq('带大限：decadalFocus 照旧', B({ layer: LO('decadal', TODAY) }).meta.decadalFocus, [33, 42]);
    eq('超出范围的层当作没有：退回本命', B({ layer: LO('daily', { y: 1990, m: 1, d: 1 }) }).chartText === fullInv, true);
    ok('报告不加清单', !/【本轮带上的盘】/.test(B({ mode: 'report' }).chartText));
    ok('「当前定位」写明按农历年、正月初一换年，不再说按公历年近似（本命、某一层、报告都一样）',
      [B({}), spring, y30, B({ mode: 'report' })].every((b) => /虚岁 \d+（按农历年，正月初一换年）/.test(b.chartText) && !/按公历年近似/.test(b.chartText)));
    const cast = B({ scope: { contextBlock: '【当前定位】起课', focusLine: '【本轮聚焦】课' } });
    ok('现成的定位（起课）不加清单，命盘文本以它结尾', cast.chartText.endsWith('\n\n【当前定位】起课') && !/【本轮带上的盘】/.test(cast.chartText));
  }

  /* ================================================================ */
  const mk = (o = {}) => {
    const storage = o.storage || memoryStorage();
    const fetch = o.fetch || streamFetch();
    const timers = o.timers || manualTimers();
    const st = S.createStore({
      storage, fetch, now: () => NOW, engine: E, core: C,
      setTimeout: timers.setTimeout, clearTimeout: timers.clearTimeout
    });
    /* 默认当作面板挂着（有一个订阅者）；mounted: false 是面板被宿主卸载的时候 */
    if (o.mounted !== false) st.subscribe(() => {});
    return { st, storage, fetch, timers };
  };
  const last = (f) => f.calls[f.calls.length - 1];

  section('v6 store：初始状态与订阅');
  {
    const { st, storage } = mk();
    const s0 = st.getState();
    eq('初始 session', [s0.session.view, s0.session.chartId, s0.session.tab, s0.session.stage, s0.session.when, s0.session.panelOpen, s0.session.quote, s0.session.toast],
      ['home', null, 'natal', 'board', TODAY, false, null, null]);
    eq('初始 library 为空，prefs 是默认值（外观默认深色；紫微师宽度自动、没放大）', [s0.library, s0.prefs],
      [[], { autoOpen: false, showAdj: false, sky: true, theme: 'dark', model: null, asWidth: null, asWide: false }]);
    eq('todayOf() 来自注入的 now()', st.todayOf(), TODAY);
    const log = [];
    let first = true;
    const un1 = st.subscribe(() => {
      log.push('L1:' + st.getState().session.pane);
      if (first) { first = false; st.setPane('pats'); log.push('inner-returned'); }
    });
    const un2 = st.subscribe(() => { log.push('L2:' + st.getState().session.pane); });
    st.setPane('detail');
    eq('订阅者在每次变化后被调用，不同步重入（里面触发的变化排在这一轮之后）', log, ['L1:detail', 'inner-returned', 'L2:pats', 'L1:pats', 'L2:pats']);
    un1(); un2();
    log.length = 0;
    st.setPane('scope');
    eq('退订之后不再调用', log, []);
    const snapA = st.getState();
    st.setPane('scope');
    ok('没有变化时快照不换（setPane 同值）', st.getState() === snapA);
    st.setPref('showAdj', true);
    eq('setPref 写进 prefs 和 storage', [st.getState().prefs.showAdj, storage.getItem('ziwei-pro.showadj')], [true, '1']);
    /* 2026-12-08（spec 2026-12-08_novice-feedback §3.2）：紫微师面板宽度的两个偏好 */
    eq('初始：prefs.asWidth 是 null（自动），prefs.asWide 是 false', [st.getState().prefs.asWidth, st.getState().prefs.asWide], [null, false]);
    eq('setPref(asWidth, 520)：写进 prefs 和 storage', [st.setPref('asWidth', 520), st.getState().prefs.asWidth, storage.getItem('ziwei-pro.aswidth')], [true, 520, '520']);
    const snapW = st.getState();
    st.setPref('asWidth', 520);
    ok('setPref(asWidth) 同值：快照不换', st.getState() === snapW);
    eq('setPref(asWide, true)', [st.setPref('asWide', true), st.getState().prefs.asWide, storage.getItem('ziwei-pro.aswide')], [true, true, '1']);
    eq('setPref(asWidth, null)：回到自动，键删掉；asWide 不受影响', [st.setPref('asWidth', null), st.getState().prefs.asWidth, storage.getItem('ziwei-pro.aswidth'), st.getState().prefs.asWide], [true, null, null, true]);
    eq('setPref(asWidth, 不是正数)：按 null', [st.setPref('asWidth', -4), st.getState().prefs.asWidth], [true, null]);
    {
      const s2 = memoryStorage();
      s2.setItem('ziwei-pro.aswidth', '640'); s2.setItem('ziwei-pro.aswide', '1');
      const st2 = mk({ storage: s2 }).st;
      eq('本机记录里有宽度和放大：启动时读进 prefs', [st2.getState().prefs.asWidth, st2.getState().prefs.asWide], [640, true]);
    }
  }

  section('v6 store：命盘库与导航');
  {
    const { st, storage, timers } = mk();
    const a = st.addChart(GOLDEN, '甲');
    const b = st.addChart(GOLDEN_F, '乙');
    eq('addChart 返回条目并写进 library（新的在前）', [a && a.name, b && b.name, st.getState().library.map((e) => e.name)], ['甲', '乙', ['乙', '甲']]);
    ok('openChart(未知 id) → false，状态不变', st.openChart('lib-nope') === false && st.getState().session.view === 'home');
    ok('openChart(A) → true', st.openChart(a.id) === true);
    const s1 = st.getState().session;
    eq('openChart：命盘页、本命、盘面、今天、选中命宫（11）、pane scope', [s1.view, s1.chartId, s1.tab, s1.stage, s1.when, s1.sel, s1.pat, s1.pane, s1.focusId],
      ['chart', a.id, 'natal', 'board', TODAY, 11, 0, 'scope', a.id]);
    const lastChart = JSON.parse(storage.getItem('ziwei-pro.lastChart.v1') || 'null');
    eq('openChart 写 lastChart、记 openedAt', [lastChart && lastChart.year, lastChart && lastChart.gender, st.getState().library.find((e) => e.id === a.id).openedAt], [1992, 'male', NOW]);
    eq('currentEntry / currentChart / keyOf', [st.currentEntry().id, st.currentChart().soulIndex, st.keyOf(st.currentEntry())], [a.id, 11, KEY_A]);
    ok('currentChart 按命盘 key 记住结果（两次是同一个对象）', st.currentChart() === st.currentChart());
    eq('horoscope() 是 when 那天的运限（流日父母，序号 0）', [st.horoscope().daily.index, st.horoscope().monthly.index], [0, 2]);

    const before = st.getState().session;
    st.selectPalace(3);
    const after = st.getState().session;
    eq('selectPalace(3)：sel 和 pane 变了', [after.sel, after.pane], [3, 'detail']);
    ok('selectPalace：tab / when / pat / stage 严格相等', after.tab === before.tab && after.when === before.when && after.pat === before.pat && after.stage === before.stage);
    st.setTab('monthly');
    eq('setTab(monthly)：选中宫 = 流月命宫（2），pane 回到 scope', [st.getState().session.tab, st.getState().session.sel, st.getState().session.pane], ['monthly', 2, 'scope']);
    const snap = st.getState();
    st.setTab('monthly');
    ok('setTab 同一个页签是空操作（快照不换）', st.getState() === snap);
    st.setTab('natal');
    eq('setTab(natal)：选中宫不动', [st.getState().session.tab, st.getState().session.sel], ['natal', 2]);
    st.setStage('report');
    st.setTab('natal');
    eq('在报告页点当前页签 → 回到盘面', st.getState().session.stage, 'board');
    st.setPat(2);
    eq('setPat', st.getState().session.pat, 2);

    st.openChart(a.id, { tab: 'daily', when: { y: 2026, m: 12, d: 7 } });
    eq('openChart 带 tab / when：流日 2026-12-07，选中宫 6', [st.getState().session.tab, st.getState().session.when, st.getState().session.sel], ['daily', { y: 2026, m: 12, d: 7 }, 6]);
    st.stepScope(1);
    eq('stepScope(+1) 在流日上前进一天，选中宫跟着走（7）', [st.getState().session.when, st.getState().session.sel], [{ y: 2026, m: 12, d: 8 }, 7]);
    st.backToNow();
    eq('backToNow → 今天，选中宫 = 今天的流日命宫（0）', [st.getState().session.when, st.getState().session.sel], [TODAY, 0]);

    st.openChart(a.id, { tab: 'daily', when: { y: 1992, m: 5, d: 3 } });
    const edge0 = clone(st.getState().session);
    st.stepScope(-1);
    const edge1 = clone(st.getState().session);
    const toast = edge1.toast;
    delete edge0.toast; delete edge1.toast;
    eq('出生那天往前翻：状态不变，只多一条提示', [J(edge0) === J(edge1), toast && toast.text], [true, ZH.edgeBack]);
    st.openChart(a.id, { tab: 'daily', when: { y: 2100, m: 12, d: 31 } });
    const edge2 = clone(st.getState().session);
    st.stepScope(1);
    const edge3 = clone(st.getState().session);
    const toast2 = edge3.toast;
    delete edge2.toast; delete edge3.toast;
    eq('2100-12-31 往后翻：状态不变，只多一条提示', [J(edge2) === J(edge3), toast2 && toast2.text], [true, ZH.edgeForward]);

    st.goHome();
    eq('goHome：首页，面板关上，chartId 留着', [st.getState().session.view, st.getState().session.panelOpen, st.getState().session.chartId], ['home', false, a.id]);

    st.openChart(a.id);
    st.setPanel(true);
    eq('setPanel(true) 只开面板', st.getState().session.panelOpen, true);

    st.setDraft('草稿甲');
    const dumpBefore = J(storage.dump());
    st.openChart(b.id);
    eq('换盘后草稿是新盘的（空）', st.draft(), '');
    st.setDraft('草稿乙');
    st.openChart(a.id);
    eq('回到 A，草稿还在；B 的也在', [st.draft(), st.draft(KEY_B)], ['草稿甲', '草稿乙']);
    const dumpNoDraft = Object.values(storage.dump()).some((v) => String(v).includes('草稿'));
    ok('草稿只在内存里，storage 里没有', !dumpNoDraft && dumpBefore.indexOf('草稿') < 0);
    st.setReadPos({ part: 3, offset: 120 });
    st.openChart(b.id);
    st.openChart(a.id);
    eq('阅读位置按命盘留在内存里', st.readPos(), { part: 3, offset: 120 });

    st.patchSession({ onboarding: { step: 2 }, introPlayed: true });
    eq('patchSession 改 UI 字段', [st.getState().session.onboarding, st.getState().session.introPlayed], [{ step: 2 }, true]);

    st.setQuote({ label: '这段', text: '字'.repeat(700) });
    eq('setQuote 截到 600 字', st.getState().session.quote.text.length, 600);
    st.setQuote(null);

    st.showToast('一句话');
    eq('showToast：3.2 秒后自动消失', [st.getState().session.toast && st.getState().session.toast.text, timers.delays().includes(3200)], ['一句话', true]);
    timers.runAll();
    eq('定时器到点 → toast 清掉', st.getState().session.toast, null);

    const libBefore = st.getState().library.map((e) => e.id);
    ok('removeChart → true', st.removeChart(b.id) === true);
    const t1 = st.getState().session.toast;
    eq('removeChart：库里没了，提示带撤销（6 秒）', [st.getState().library.map((e) => e.id).includes(b.id), t1 && t1.text, t1 && t1.action && t1.action.label, timers.delays().includes(6000)],
      [false, ZH.libDeleted, ZH.undo, true]);
    t1.action.run();
    eq('撤销删除：回到原位置，提示已撤销', [st.getState().library.map((e) => e.id), st.getState().session.toast && st.getState().session.toast.text], [libBefore, ZH.undoDone]);
    st.renameChart(a.id, '新名字');
    eq('renameChart', st.getState().library.find((e) => e.id === a.id).name, '新名字');

    st.openSample();
    const sample = st.currentEntry();
    eq('openSample：示例盘不进命盘库', [sample && sample.sample, sample && sample.name, st.getState().session.chartId, st.keyOf(sample), st.getState().library.length], [true, ZH.sampleChart, 'sample', KEY_SAMPLE, 2]);
  }
  {
    const { fetch, st } = mk();
    const a = st.addChart(GOLDEN, '甲');
    st.openChart(a.id);
    st.setPanel(true);
    st.setPanel(false);
    st.setPanel(true);
    st.selectPalace(4);
    st.setTab('yearly');
    eq('开关面板、选宫、切页签都不发请求', fetch.calls.length, 0);
  }
  {
    const storage = memoryStorage();
    const first = mk({ storage });
    const a = first.st.addChart(GOLDEN, '甲');
    first.st.addChart(GOLDEN_F, '乙');
    first.st.openChart(a.id);
    const second = mk({ storage });
    eq('启动时恢复上次命盘：首页聚焦它', [second.st.getState().session.view, second.st.getState().session.focusId], ['home', a.id]);
  }
  {
    /* 2026-12-03：在首页选中一张盘（不进去）= 换默认。记成上次的盘，但不算"打开过"，星球的排列不因此变 */
    const storage = memoryStorage();
    const first = mk({ storage });
    const a = first.st.addChart(GOLDEN, '甲');
    const b = first.st.addChart(GOLDEN_F, '乙');
    const before = first.st.getState().library.map((e) => [e.id, e.openedAt]);
    eq('没选之前会话里没有指定聚焦的盘（首页按最近的一张来，这里是乙）', [first.st.getState().session.focusId, first.st.getState().library[0].id], [null, b.id]);
    eq('focusChart(未知 id) → false，聚焦不变', [typeof first.st.focusChart === 'function' && first.st.focusChart('lib-nope'), first.st.getState().session.focusId], [false, null]);
    const okFocus = typeof first.st.focusChart === 'function' && first.st.focusChart(a.id);
    const s = first.st.getState();
    const last = JSON.parse(storage.getItem('ziwei-pro.lastChart.v1') || 'null');
    eq('focusChart(A)：聚焦换成 A，还在首页，没有打开任何盘', [okFocus, s.session.focusId, s.session.view, s.session.chartId], [true, a.id, 'home', null]);
    eq('focusChart 写 lastChart', [last && last.year, last && last.gender], [1992, 'male']);
    eq('focusChart 不改 openedAt，命盘库的顺序不变', s.library.map((e) => [e.id, e.openedAt]), before);
    const second = mk({ storage });
    eq('再建一个 store（重开面板）：首页聚焦的还是选中的那张', second.st.getState().session.focusId, a.id);
    const snap = first.st.getState();
    first.st.focusChart(a.id);
    ok('同一张再选一次：快照不换', first.st.getState() === snap);
    const sample = first.st.focusChart(S.SAMPLE_ID);
    eq('示例盘不能设为聚焦', [sample, first.st.getState().session.focusId], [false, a.id]);
  }
  {
    /* 2026-11-24：不校正的盘（settings.trueSolar === false）按钟表时间排，经度和出生地照常留着。
       黄金用例的合成变体 1992-02-03 06:00 男 经度 105.97：校正是寅时、命宫亥；不校正是卯时、命宫戌（spec §3.1 的表）。 */
    const DAWN = Object.assign({}, GOLDEN, { month: 2, day: 3, hour: 6, minute: 0, place: '甲地' });
    const DAWN_OFF = Object.assign({}, DAWN, { settings: Object.assign({}, DAWN.settings, { trueSolar: false }) });
    const { st } = mk({ storage: memoryStorage() });
    const on = st.addChart(DAWN, '校正');
    const off = st.addChart(DAWN_OFF, '不校正');
    const view = (e) => { const c = st.chartOf(e); return c ? [c.timeName, c.soulBranch, c.meta && c.meta.solarCorrection ? c.meta.solarCorrection.solarTime : null] : null; };
    eq('校正的盘：按经度校正到 04:50，寅时，命宫亥', view(on), ['寅时', '亥', '04:50']);
    eq('不校正的盘：按钟表时间，卯时，命宫戌，没有校正记录', view(off), ['卯时', '戌', null]);
    eq('不校正的盘：经度、出生地和口径都留在条目里', [off.input.longitude, off.input.place, off.input.settings.trueSolar], ['105.97', '甲地', false]);
    eq('不校正的盘和没填经度的同生辰是同一个命盘 key', st.keyOf(off), 'solar|1992|2|3|0|6|0|male||normal,exact,current,1');
    ok('校正和不校正是两张盘（key 不同）', st.keyOf(on) !== st.keyOf(off));
  }
  {
    /* 2026-12-08：按夏令时校正的盘（settings.dst === true）。黄金用例的合成变体 1988-07-10 10:30 男 经度 105.97：
       校正是辰时、命宫寅、水二局（真太阳时 08:29）；不校正是巳时、命宫丑、金四局（09:29）。spec 2026-12-08_novice-feedback §3.7 的表。 */
    const SUMMER = Object.assign({}, GOLDEN, { year: 1988, month: 7, day: 10, hour: 10, minute: 30, place: '甲地' });
    const dstOf = (v) => Object.assign({}, SUMMER, { settings: Object.assign({}, SUMMER.settings, { dst: v }) });
    const { st } = mk({ storage: memoryStorage() });
    const on = st.addChart(dstOf(true), '校正');
    const off = st.addChart(dstOf(false), '关掉');
    const old = st.addChart(Object.assign({}, SUMMER, { name: '老条目' }), '老条目');
    const view = (e) => { const c = st.chartOf(e); return c ? [c.timeName, c.soulBranch, c.fiveElementsClass, c.meta.solarCorrection ? c.meta.solarCorrection.solarTime : null, c.meta.dst ? c.meta.dst.standard : null] : null; };
    eq('按夏令时校正的盘：辰时，命宫寅，水二局，标准时间 09:30', view(on), ['辰时', '寅', '水二局', '08:29', '09:30']);
    eq('关掉夏令时的盘：巳时，命宫丑，金四局，没有夏令时记录', view(off), ['巳时', '丑', '金四局', '09:29', null]);
    eq('条目里的口径原样留着', [on.input.settings.dst, off.input.settings.dst], [true, false]);
    eq('命盘 key：校正的多一段 |dst，关掉的和老条目是同一个 key',
      [st.keyOf(on), st.keyOf(off)],
      ['solar|1988|7|10|0|10|30|male|105.97|normal,exact,current,1|dst', 'solar|1988|7|10|0|10|30|male|105.97|normal,exact,current,1']);
    eq('同生辰的老条目（没有 dst 字段）：不校正，和关掉的那张是同一个 key', [view(old), st.keyOf(old) === st.keyOf(off), 'dst' in old.input.settings],
      [['巳时', '丑', '金四局', '09:29', null], true, false]);
  }
  {
    /* 1.6.0（上一个公开版本）写下的命盘库：input 没有 city 字段，经度和籍贯是两个字段（v1.6.0 的 src/ui-pro.js saveChart）。
       从 npm 升级上来的人带着的是这种记录；fixtures/storage-v5.json 是 v5 的形状，没有这一种。期望值是黄金用例的既有口径。 */
    const V160 = { name: '', calendar: 'solar', year: 1992, month: 5, day: 3, isLeap: false, hour: 9, minute: 30, gender: 'male',
      longitude: '105.97', place: '', occupation: '', settings: { yearDivide: 'normal', monthDivide: 'exact', dayDivide: 'current', fixLeap: true } };
    const V160_NOLON = Object.assign({}, V160, { name: '乙', gender: 'female', longitude: '', place: '成都', occupation: '设计' });
    const seed = [{ id: 'lib-1762600000002', name: '甲', input: V160 }, { id: 'lib-1762600000001', name: '乙', input: V160_NOLON }];
    const storage = memoryStorage({ 'ziwei-pro.library': J(seed), 'ziwei-pro.form': J(V160), 'ziwei-pro.formV133': '1', 'ziwei-pro.focus': '1', 'ziwei-pro.rail': '0' });
    const { st } = mk({ storage });
    eq('1.6.0 的命盘库：两张盘都在，次序和名字不变', st.getState().library.map((e) => [e.id, e.name]), [['lib-1762600000002', '甲'], ['lib-1762600000001', '乙']]);
    ok('1.6.0 的记录能打开', st.openChart('lib-1762600000002') === true);
    const c = st.currentChart();
    const soul = c && c.palaces ? c.palaces[c.soulIndex] : null;
    const fix = c && c.meta ? c.meta.solarCorrection : null;
    eq('1.6.0 的黄金用例：按记录里的经度校正到 08:37 辰时，命宫癸丑、太阳太阴，木三局',
      soul && [fix ? fix.solarTime : null, c.timeName, soul.stem + soul.branch, soul.major.map((x) => x.name), c.fiveElementsClass],
      ['08:37', '辰时', '癸丑', ['太阳', '太阴'], '木三局']);
    eq('1.6.0 的记录和 v6 里新录的同一生辰是同一个命盘 key（解读记录对得上）', st.keyOf(st.currentEntry()), KEY_A);
    ok('没填经度的 1.6.0 记录也能打开、排出十二宫', st.openChart('lib-1762600000001') === true && !!st.currentChart() && st.currentChart().palaces.length === 12);
    const kept = JSON.parse(storage.getItem('ziwei-pro.library') || '[]');
    eq('打开之后原记录的字段一个不少（退回 1.6.0 还能读）',
      seed.map((e) => { const k = kept.find((x) => x && x.id === e.id); return !!k && Object.keys(e.input).every((f) => J(k.input[f]) === J(e.input[f])); }), [true, true]);
  }

  section('v6 store：对话');
  {
    const { st, fetch, storage } = mk();
    const a = st.addChart(GOLDEN, '甲');
    st.openChart(a.id);
    st.setPanel(true);
    ok('速览：ask("") → true', st.ask('') === true);
    await settle();
    eq('速览发出 question 为空的 brief 请求，没有用户气泡', [fetch.calls.length, last(fetch).body.question, last(fetch).body.mode, st.reading().thread], [1, '', 'brief', []]);
    eq('进行中：job 是 chat', st.job(), { kind: 'chat', thinkChars: 0, retried: false });
    last(fetch).send('thinking', { chars: 40 });
    await settle();
    eq('thinking → job.thinkChars', st.job().thinkChars, 40);
    ok('忙的时候再问 → false，不发请求', st.ask('第二个问题') === false && fetch.calls.length === 1);
    last(fetch).send('delta', { text: '速览一' }).send('delta', { text: '二' });
    await settle();
    eq('增量写进这张盘的 thread', st.reading().thread, [{ role: 'assistant', content: '速览一二' }]);
    ok('流式过程中不写 storage', !readMap(storage)[KEY_A]);
    last(fetch).send('done', { text: '速览一二' });
    await settle();
    eq('done → job 结束，thread 一条回答', [st.job(), st.reading().thread], [null, [{ role: 'assistant', content: '速览一二' }]]);
    eq('结束时落盘一次', readMap(storage)[KEY_A] && readMap(storage)[KEY_A].thread, [{ role: 'assistant', content: '速览一二' }]);
    eq('面板开着时结束不弹"查看"提示', st.getState().session.toast, null);

    st.ask('空的吗');
    await settle();
    last(fetch).send('done', { text: '' });
    await settle();
    eq('流式空回答：只有用户气泡，没有空的回答气泡', st.reading().thread.slice(1), [{ role: 'user', content: '空的吗' }]);

    st.ask('前半问');
    await settle();
    last(fetch).send('delta', { text: '前半' }).end();
    await settle();
    eq('断连：保留已写的部分，可继续', [st.reading().chatError, st.reading().chatIssue], [ZH.aiDisconnected, { kind: 'stream-closed', canContinue: true }]);
    const lenBefore = st.reading().thread.length;
    ok('continueChat → true', st.continueChat() === true);
    await settle();
    const cb = last(fetch).body;
    eq('续写：question 是续写提示，history 以半截回答结尾，不加用户气泡', [cb.question, cb.history[cb.history.length - 1], st.reading().thread.length, st.reading().chatError],
      [ZH.aiContinuePrompt, { role: 'assistant', content: '前半' }, lenBefore, '']);
    last(fetch).send('delta', { text: '后' }).send('delta', { text: '半' });
    await settle();
    eq('续写的增量接在同一条回答后面', st.reading().thread[st.reading().thread.length - 1], { role: 'assistant', content: '前半后半' });
    last(fetch).send('done', { text: '后半' });
    await settle();
    eq('续写 done：同一条回答 = 原文 + 新文', [st.reading().thread.length, st.reading().thread[lenBefore - 1]], [lenBefore, { role: 'assistant', content: '前半后半' }]);

    st.ask('重试问');
    await settle();
    last(fetch).send('delta', { text: '坏' }).send('error', { reason: '超时了', kind: 'timeout', canContinue: true });
    await settle();
    const base = st.reading().thread.slice(0, -2);
    ok('retryChat → true', st.retryChat() === true);
    await settle();
    eq('重试：去掉失败的那一轮，同一个问题再问一次，不重复出现', [st.reading().thread, last(fetch).body.question, last(fetch).body.history.length],
      [base.concat([{ role: 'user', content: '重试问' }]), '重试问', base.length]);
    last(fetch).send('done', { text: '好了' });
    await settle();
    eq('重试成功', st.reading().thread.slice(-2), [{ role: 'user', content: '重试问' }, { role: 'assistant', content: '好了' }]);

    st.setQuote({ label: '这一宫', text: '命宫 丁丑 · 太阳、太阴' });
    st.ask('怎么看');
    await settle();
    eq('引用：按 v5 的格式拼进问题，发出后清掉', [last(fetch).body.question, st.getState().session.quote, st.reading().thread[st.reading().thread.length - 1].role],
      ['【引用：这一宫】\n命宫 丁丑 · 太阳、太阴\n\n怎么看', null, 'user']);
    last(fetch).send('done', { text: '答' });
    await settle();

    st.setTab('monthly');
    st.ask('这个月如何', { scope: true });
    await settle();
    const sb = last(fetch).body;
    ok('从时间卡提问（流月）：chartText 末尾是定位，question 带聚焦，气泡只有用户的话',
      sb.chartText.includes('\n\n【当前定位 · 流月】') && sb.question.startsWith('【本轮聚焦】') && sb.question.endsWith('这个月如何') &&
      st.reading().thread[st.reading().thread.length - 1].content === '这个月如何', sb.question);
    last(fetch).send('done', { text: '答' });
    await settle();
    st.setTab('decadal');
    st.ask('这十年', { scope: true });
    await settle();
    eq('从时间卡提问（大限）→ meta.decadalFocus [33, 42]', [last(fetch).body.meta.decadalFocus, last(fetch).body.meta.yearlyFocus], [[33, 42], null]);
    last(fetch).send('done', { text: '答' });
    await settle();
    st.setTab('yearly');
    st.ask('今年', { scope: true });
    await settle();
    eq('从时间卡提问（流年）→ meta.yearlyFocus 2026', [last(fetch).body.meta.decadalFocus, last(fetch).body.meta.yearlyFocus], [null, 2026]);
    last(fetch).send('error', { reason: '失败', kind: 'error' });
    await settle();
    st.retryChat();
    await settle();
    eq('重试保留时间卡的聚焦', last(fetch).body.meta.yearlyFocus, 2026);
    last(fetch).send('done', { text: '答' });
    await settle();

    const kept = clone(st.reading().thread);
    ok('clearThread → true', st.clearThread() === true);
    const ct = st.getState().session.toast;
    eq('clearThread：清空，提示可撤销，记录删掉（没有报告）', [st.reading().thread, ct && ct.text, ct && ct.action && ct.action.label, !!readMap(storage)[KEY_A]],
      [[], ZH.aiThreadCleared, ZH.undo, false]);
    ct.action.run();
    eq('撤销清空：对话回来，记录写回', [st.reading().thread, readMap(storage)[KEY_A] && readMap(storage)[KEY_A].thread.length], [kept, kept.length]);
    st.clearThread();
    const ct2 = st.getState().session.toast;
    const b = st.addChart(GOLDEN_F, '乙');
    st.openChart(b.id);
    ct2.action.run();
    eq('换了盘再撤销 → 不动（A 仍是空的，B 也是空的）', [st.reading(KEY_A).thread, st.reading(KEY_B).thread], [[], []]);
  }

  /* 2026-12-14（spec 2026-12-14_assistant-chart-layer）：打字提问带哪一层、气泡记下用的层、点掉和自动恢复 */
  section('v6 store：提问带上正在看的那一层');
  {
    const { st, fetch, storage } = mk();
    const a = st.addChart(GOLDEN, '甲');
    st.openChart(a.id);
    st.setPanel(true);
    const lastUser = () => { const th = st.reading().thread; for (let i = th.length - 1; i >= 0; i--) if (th[i].role === 'user') return th[i]; return null; };
    const done = async () => { last(fetch).send('done', { text: '答' }); await settle(); };
    eq('本命页签：没有层、没有点掉', st.composerLayer(), { layer: null, muted: false, outOfRange: false });
    st.ask('你拿下流月的盘再看看啊');
    await settle();
    let body = last(fetch).body;
    ok('本命页签打「你拿下流月的盘再看看啊」：带上当月流月（己亥月），聚焦说明在问题前面',
      /\n\n【当前定位 · 流月】[^\n]*己亥月/.test(body.chartText) && body.question.startsWith('【本轮聚焦】') && body.question.endsWith('你拿下流月的盘再看看啊'), body.question);
    eq('这一问的气泡记下用的层（绝对叫法和日期）', lastUser(),
      { role: 'user', content: '你拿下流月的盘再看看啊', layer: { tab: 'monthly', label: '流月 · 2026年农历十月', when: TODAY } });
    await done();
    st.ask('事业怎么样');
    await settle();
    body = last(fetch).body;
    ok('本命页签、没有时间词：只用本命，清单说没带上流月、流日', !/【当前定位 · 流月】/.test(body.chartText) && /没带上：流月、流日。/.test(body.chartText));
    eq('只用本命的提问不记层', lastUser(), { role: 'user', content: '事业怎么样' });
    await done();

    st.setTab('monthly');
    const cl = st.composerLayer();
    eq('流月页签：层是「流月 · 这个月」，没点掉', [cl.layer && cl.layer.label, cl.muted, cl.outOfRange], ['流月 · 这个月', false, false]);
    st.ask('事业怎么样');
    await settle();
    ok('流月页签打字提问：自动带上流月', /【当前定位 · 流月】/.test(last(fetch).body.chartText));
    eq('气泡记下流月', lastUser().layer, { tab: 'monthly', label: '流月 · 2026年农历十月', when: TODAY });
    await done();
    ok('setLayerMute(true) → true', st.setLayerMute(true) === true);
    eq('点掉之后：muted', st.composerLayer().muted, true);
    st.ask('事业怎么样');
    await settle();
    ok('点掉之后提问：不带流月，气泡不记层', !/【当前定位 · 流月】/.test(last(fetch).body.chartText) && !lastUser().layer);
    await done();
    st.ask('今天呢');
    await settle();
    ok('点掉了也照问题里的时间词来：「今天呢」带上流日（含流月）', /【当前定位 · 流日】/.test(last(fetch).body.chartText) && lastUser().layer.tab === 'daily');
    await done();
    st.setLayerMute(false);
    eq('setLayerMute(false) 恢复', st.composerLayer().muted, false);
    st.setLayerMute(true);
    st.setTab('yearly');
    eq('换页签后自动恢复，标签是「流年 · 今年」', [st.composerLayer().muted, st.composerLayer().layer.label], [false, '流年 · 今年']);
    st.setLayerMute(true);
    st.stepScope(1);
    eq('换日期后也自动恢复，标签是「流年 · 明年」', [st.composerLayer().muted, st.composerLayer().layer.label], [false, '流年 · 明年']);
    st.ask('这个月呢');
    await settle();
    eq('流年页签打「这个月呢」：问题里的时间词优先，带当月流月', [/【当前定位 · 流月】/.test(last(fetch).body.chartText), lastUser().layer.tab], [true, 'monthly']);
    await done();
    st.ask('');
    await settle();
    ok('速览（空问题）只用本命：没有流年聚焦、没有流月段', last(fetch).body.meta.yearlyFocus === null && !/【当前定位 · 流月】/.test(last(fetch).body.chartText));
    await done();
    st.ask('事业', { scope: false });
    await settle();
    ok('scope: false 只用本命', last(fetch).body.meta.yearlyFocus === null && !lastUser().layer);
    await done();
    st.ask('事业');
    await settle();
    eq('流年页签（明年）打字提问：带明年流年，定位也是 2027 年', [last(fetch).body.meta.yearlyFocus, last(fetch).body.meta.currentYear, lastUser().layer.label], [2027, 2027, '流年 · 2027年']);
    last(fetch).send('error', { reason: '失败', kind: 'error' });
    await settle();
    st.retryChat();
    await settle();
    eq('重试用原来那一问的层，气泡的层不变', [last(fetch).body.meta.yearlyFocus, lastUser().layer.label], [2027, '流年 · 2027年']);
    await done();
    const savedUser = (readMap(storage)[KEY_A] || { thread: [] }).thread.filter((m) => m.role === 'user').pop();
    eq('落盘的记录里也有这一问的层', savedUser && savedUser.layer, { tab: 'yearly', label: '流年 · 2027年', when: { y: 2027, m: 11, d: 8 } });
    st.setTab('natal');
    eq('回到本命页签：没有层', st.composerLayer().layer, null);
  }
  {
    const { st, fetch } = mk();
    const a = st.addChart(GOLDEN, '甲');
    st.openChart(a.id);
    st.ask('后台问');
    await settle();
    last(fetch).send('done', { text: '答好了' });
    await settle();
    const tt = st.getState().session.toast;
    eq('面板关着时回答写完 → 一条带"查看"的提示', [tt && tt.text, tt && tt.action && tt.action.label], [ZH.aiAnswerReady, ZH.view]);
    tt.action.run();
    eq('点"查看"打开面板', st.getState().session.panelOpen, true);
  }

  section('v6 store：历史对话（spec 2026-11-24_chat-history §3.2）');
  {
    const CHATS = 'ziwei-pro.chats.v1';
    const { st, fetch, storage } = mk();
    const chatsIn = (k) => (JSON.parse(storage.getItem(CHATS) || '{}')[k] || []);
    const firstAsks = (list) => list.map((c) => c.thread[0].content);
    const qa = async (q, ans) => { st.ask(q); await settle(); last(fetch).send('done', { text: ans }); await settle(); };
    const a = st.addChart(GOLDEN, '甲');
    st.openChart(a.id);
    st.setPanel(true);
    const fns = ['newChat', 'openChat', 'removeChat'].filter((k) => typeof st[k] === 'function');
    eq('store 有 newChat / openChat / removeChat', fns, ['newChat', 'openChat', 'removeChat']);
    if (fns.length === 3) {
      eq('一张新盘：reading 带着 chats，是空的', st.reading().chats, []);
      ok('newChat：当前对话为空 → false，什么都不变', st.newChat() === false && st.getState().session.toast === null && storage.getItem(CHATS) === null);
      await qa('事业如何', '事业答');
      const first = clone(st.reading().thread);
      st.setQuote({ label: '这一宫', text: '命宫' });
      ok('newChat → true', st.newChat() === true);
      const r1 = st.reading();
      eq('newChat：当前对话清空、引用清掉，原来那条在历史最前面', [r1.thread, st.getState().session.quote, r1.chats.length, r1.chats[0] && r1.chats[0].thread], [[], null, 1, first]);
      eq('历史条目恰好是 id, thread, updatedAt；id 形如 c-<毫秒>，updatedAt 是现在',
        r1.chats[0] && [Object.keys(r1.chats[0]).join(','), /^c-\d+$/.test(r1.chats[0].id), r1.chats[0].updatedAt], ['id,thread,updatedAt', true, NOW]);
      const t1 = st.getState().session.toast;
      eq('提示「已存到历史对话」，不带撤销（没有删东西）', [t1 && t1.text, t1 && t1.action, t1 && !!t1.error], ['已存到历史对话', null, false]);
      eq('落盘：历史写进 ziwei-pro.chats.v1；当前对话空了、又没有报告，readings.v2 里这张盘的记录删掉',
        [chatsIn(KEY_A).map((c) => c.thread), !!readMap(storage)[KEY_A]], [[first], false]);
      st.dismissToast();

      await qa('感情如何', '感情答');
      st.newChat();
      eq('再开一条：两条历史，新的在前，id 不重复（同一毫秒也不重复）',
        [firstAsks(st.reading().chats), new Set(st.reading().chats.map((c) => c.id)).size], [['感情如何', '事业如何'], 2]);
      const idCareer = st.reading().chats[1].id;
      await qa('财运如何', '财运答');
      ok('openChat(不存在的 id) → false，什么都不变', st.openChat('c-nope') === false && st.reading().thread[0].content === '财运如何');
      ok('openChat → true', st.openChat(idCareer) === true);
      const r2 = st.reading();
      eq('openChat：那条历史成了当前对话；原来的当前对话进了历史最前面；取出来的那条不在历史里了', [r2.thread, firstAsks(r2.chats)], [first, ['财运如何', '感情如何']]);
      eq('落盘：当前对话写回 readings.v2，历史也跟着改', [readMap(storage)[KEY_A].thread, firstAsks(chatsIn(KEY_A))], [first, ['财运如何', '感情如何']]);
      st.ask('接着问');
      await settle();
      eq('切回来接着聊：发给模型的上文是这条对话的', last(fetch).body.history, first);
      ok('任务在跑：newChat / openChat 都返回 false', st.newChat() === false && st.openChat(st.reading().chats[0].id) === false);
      last(fetch).send('done', { text: '接着答' });
      await settle();

      const idLove = st.reading().chats[1].id;
      ok('removeChat(不存在的 id) → false', st.removeChat('c-nope') === false);
      ok('removeChat → true', st.removeChat(idLove) === true);
      const t2 = st.getState().session.toast;
      eq('removeChat：这条没了，落盘，提示可撤销', [firstAsks(st.reading().chats), firstAsks(chatsIn(KEY_A)), t2 && t2.text, t2 && t2.action && t2.action.label],
        [['财运如何'], ['财运如何'], '已删除这条对话', ZH.undo]);
      t2.action.run();
      eq('撤销：回到原来的位置，落盘', [firstAsks(st.reading().chats), firstAsks(chatsIn(KEY_A))], [['财运如何', '感情如何'], ['财运如何', '感情如何']]);
      t2.action.run();
      eq('同一条再撤销一次：不会出现两份', firstAsks(st.reading().chats), ['财运如何', '感情如何']);
      st.removeChat(idLove);
      const t3 = st.getState().session.toast;
      const b = st.addChart(GOLDEN_F, '乙');
      st.openChart(b.id);
      t3.action.run();
      eq('换了盘再撤销 → 不动；另一张盘的历史是空的（各管各的）', [firstAsks(st.reading(KEY_A).chats), st.reading(KEY_B).chats], [['财运如何'], []]);

      st.patchSession({ asHistory: true });
      st.openChart(a.id);
      const afterOpen = st.getState().session.asHistory;
      st.setPanel(true);
      st.patchSession({ asHistory: true });
      st.setPanel(false);
      const afterClose = st.getState().session.asHistory;
      st.patchSession({ asHistory: true });
      st.goHome();
      eq('历史列表在换盘、关面板、回首页时收起', [afterOpen, afterClose, st.getState().session.asHistory], [false, false, false]);

      st.openChart(a.id);
      ok('clearLocalRecords → true', st.clearLocalRecords() === true);
      eq('清除本机记录之后：当前对话和历史都空了，键也没了', [st.reading().thread, st.reading().chats, storage.getItem(CHATS)], [[], [], null]);
    }
  }
  {
    /* 只有历史、没有当前对话和报告的盘：readings.v2 里没有它的记录，重开之后历史照样读得回来 */
    const storage = memoryStorage();
    const one = mk({ storage });
    if (typeof one.st.newChat === 'function') {
      const a = one.st.addChart(GOLDEN, '甲');
      one.st.openChart(a.id);
      one.st.ask('事业如何');
      await settle();
      last(one.fetch).send('done', { text: '事业答' });
      await settle();
      one.st.newChat();
      const two = mk({ storage });
      two.st.openChart(a.id);
      eq('重开之后：没有当前对话、只有历史的盘，历史读得回来', [two.st.reading().thread, two.st.reading().chats.map((c) => c.thread.map((m) => m.content))], [[], [['事业如何', '事业答']]]);
      ok('读回来的历史能切回去接着聊', two.st.openChat(two.st.reading().chats[0].id) === true && two.st.reading().thread.length === 2 && two.st.reading().chats.length === 0);
    }
  }
  {
    /* 每张盘最多 20 条：已经有 20 条时再开新对话，最旧的那条去掉 */
    const seed = Array.from({ length: 20 }, (_, i) => ({ id: 'c-' + (1000 - i), thread: [{ role: 'user', content: '旧' + i }, { role: 'assistant', content: '答' }], updatedAt: 1000 - i }));
    const storage = memoryStorage({ 'ziwei-pro.chats.v1': J({ [KEY_A]: seed }) });
    const { st, fetch } = mk({ storage });
    if (typeof st.newChat === 'function') {
      const a = st.addChart(GOLDEN, '甲');
      st.openChart(a.id);
      eq('已有的 20 条历史读进来', st.reading().chats.length, 20);
      st.ask('第二十一条');
      await settle();
      last(fetch).send('done', { text: '答' });
      await settle();
      st.newChat();
      const list = st.reading().chats;
      eq('再开新对话：还是 20 条，新的在最前，最旧的（旧19）去掉了', [list.length, list[0].thread[0].content, list[19].thread[0].content], [20, '第二十一条', '旧18']);
    }
  }
  {
    /* 历史写不进去（配额满、隐私模式）：新对话照样能开，那条留在本次会话里，并明说没存下来 */
    const inner = memoryStorage();
    const storage = Object.assign(Object.create(null), {
      getItem: inner.getItem, removeItem: inner.removeItem, dump: inner.dump,
      setItem: (k, v) => { if (k === 'ziwei-pro.chats.v1') throw new Error('QuotaExceededError'); inner.setItem(k, v); }
    });
    const { st, fetch } = mk({ storage });
    if (typeof st.newChat === 'function') {
      const a = st.addChart(GOLDEN, '甲');
      st.openChart(a.id);
      st.setPanel(true);
      st.ask('事业如何');
      await settle();
      last(fetch).send('done', { text: '事业答' });
      await settle();
      const r = st.newChat();
      const tt = st.getState().session.toast;
      eq('写不进去：newChat 仍然 true，对话清空，那条在本次会话的历史里，提示说明没存下来（错误样式）',
        [r, st.reading().thread, st.reading().chats.length, tt && tt.text, tt && !!tt.error],
        [true, [], 1, '已开新对话。本机存不下了，刚才那条只留到关掉 DSH 为止；先删几条历史对话就能存', true]);
      ok('留在本次会话里的那条照样能切回去', st.openChat(st.reading().chats[0].id) === true && st.reading().thread.length === 2);
    }
  }

  section('v6 store：报告');
  {
    const { st, fetch, storage, timers } = mk();
    const a = st.addChart(GOLDEN, '甲');
    st.openChart(a.id);
    st.setStage('report');
    ok('startReport → true', st.startReport() === true);
    await settle();
    eq('报告请求：mode report、question 空、history = 当前对话', [last(fetch).body.mode, last(fetch).body.question, last(fetch).body.history], ['report', '', []]);
    eq('job 是 report，报告 running', [st.job() && st.job().kind, st.reading().report.status], ['report', 'running']);
    ok('报告进行中再开对话 → false', st.ask('插一句') === false && fetch.calls.length === 1);
    last(fetch).send('delta', { text: '## 一、' }).send('delta', { text: '命宫' });
    await settle();
    eq('增量累积进报告', st.reading().report.text, '## 一、命宫');
    last(fetch).send('delta', { text: '…' }).end();
    await settle();
    eq('断连：error + stream-closed + 可继续，正文保留', [st.reading().report.status, st.reading().report.issue, st.reading().report.text],
      ['error', { kind: 'stream-closed', canContinue: true }, '## 一、命宫…']);
    ok('continueReport → true', st.continueReport() === true);
    await settle();
    eq('续写：question 是续写提示，history 只有已写的正文', [last(fetch).body.question, last(fetch).body.history], [ZH.aiContinuePrompt, [{ role: 'assistant', content: '## 一、命宫…' }]]);
    last(fetch).send('delta', { text: '续' }).send('done', { text: '续写' });
    await settle();
    eq('续写的结果 = 原文 + 新文，done', [st.reading().report.status, st.reading().report.text], ['done', '## 一、命宫…续写']);
    eq('报告页开着时写完不弹提示', st.getState().session.toast, null);
    eq('落盘：report done', readMap(storage)[KEY_A] && [readMap(storage)[KEY_A].report.status, readMap(storage)[KEY_A].report.text], ['done', '## 一、命宫…续写']);

    ok('regenerateReport → true', st.regenerateReport() === true);
    await settle();
    eq('重新写：question 空，正文先清空', [last(fetch).body.question, st.reading().report.text, st.reading().report.status], ['', '', 'running']);
    last(fetch).send('error', { reason: '模型出错', kind: 'error' });
    await settle();
    const rt = st.getState().session.toast;
    eq('重新写一个字没写出来 → 恢复原报告并提示', [st.reading().report.status, st.reading().report.text, rt && rt.text, rt && rt.error],
      ['done', '## 一、命宫…续写', ZH.reportRestored, true]);
    eq('恢复后的记录还在 storage 里', readMap(storage)[KEY_A] && readMap(storage)[KEY_A].report.text, '## 一、命宫…续写');
    timers.runAll();

    st.regenerateReport();
    await settle();
    last(fetch).send('delta', { text: 'XY' });
    await settle();
    st.stop();
    await settle();
    const rp = st.reading().report;
    eq('stop() 写到一半：error + stopped + 可继续，正文是新写的', [rp.status, rp.issue, rp.error, rp.text, st.job()],
      ['error', { kind: 'stopped', canContinue: true }, ZH.aiStopped, 'XY', null]);
    eq('停止后落盘', readMap(storage)[KEY_A] && [readMap(storage)[KEY_A].report.status, readMap(storage)[KEY_A].report.text, readMap(storage)[KEY_A].report.issue],
      ['error', 'XY', { kind: 'stopped', canContinue: true }]);
  }

  /* 侧栏行尾用的标记（spec 2026-12-27_dsh-04-compat §3.3）：写完 / 中断后留着，由面板清掉 */
  section('v6 store：报告写完的标记（reportMark）');
  {
    const { st, fetch, storage } = mk();
    const mark = () => st.getState().session.reportMark;
    const a = st.addChart(GOLDEN, '甲');
    const b = st.addChart(GOLDEN_F, '乙');
    st.openChart(a.id);
    eq('初始没有标记', mark(), null);
    st.ask('你好');
    await settle();
    last(fetch).send('done', { text: '好' });
    await settle();
    eq('普通提问答完：不留标记', mark(), null);
    st.startReport();
    await settle();
    last(fetch).send('delta', { text: '## 一' }).send('done', { text: '## 一' });
    await settle();
    eq('报告写完：done', mark(), 'done');
    eq('标记只在内存里，不进本机记录', JSON.stringify([...Object.values(readMap(storage))]).includes('reportMark'), false);
    st.patchSession({ reportMark: null });
    eq('面板清掉之后是 null', mark(), null);

    st.startReport();
    await settle();
    last(fetch).send('error', { reason: '模型出错', kind: 'error' });
    await settle();
    eq('重写失败、恢复了旧报告：仍然是 error', [mark(), st.reading().report.status], ['error', 'done']);
    st.startReport();
    await settle();
    eq('再开始写：上一次的标记清掉', mark(), null);
    last(fetch).send('delta', { text: '半篇' }).end();
    await settle();
    eq('写到一半断了：error', [mark(), st.reading().report.status], ['error', 'error']);
    st.continueReport();
    await settle();
    eq('接着写：标记清掉', mark(), null);
    last(fetch).send('delta', { text: '再来' });
    await settle();
    st.stop();
    await settle();
    eq('用户自己停的：不留标记', [mark(), st.job()], [null, null]);

    /* 停在一个字都没写出来的重写上：恢复旧报告，也不算中断 */
    st.startReport();
    await settle();
    st.stop();
    await settle();
    eq('重写还没出字就自己停了：不留标记', [mark(), st.job()], [null, null]);

    /* 两张盘先后写：先写完的留下 done，后一份开始不影响"还有一份在写"的判断（看 jobs） */
    st.startReport();
    await settle();
    const first = last(fetch);
    st.openChart(b.id);
    st.startReport();
    await settle();
    first.send('delta', { text: '甲报告' }).send('done', { text: '甲报告' });
    await settle();
    eq('甲写完、乙还在写：标记是 done，jobs 里还有一份报告', [mark(), Object.values(st.getState().jobs).map((j) => j.kind)], ['done', ['report']]);
    st.abortAll();
    await settle();
    eq('插件被卸载而中断：不改标记', mark(), 'done');
  }

  /* 侧栏标记在面板之外一直挂着：它的订阅不能算"面板在前台"，否则提示会在没人看见时就消失 */
  {
    const { st, fetch, timers } = mk({ mounted: false });
    let seen = 0;
    const off = st.watch(() => { seen++; });
    const a = st.addChart(GOLDEN, '甲');
    st.openChart(a.id);
    st.startReport();
    await settle();
    last(fetch).send('done', { text: '写完了' });
    await settle();
    ok('watch：变化时会被调用', seen > 0);
    eq('只有 watch、面板不在：提示留着，不开始计时', [st.getState().session.toast && st.getState().session.toast.text, timers.pending.size], [ZH.reportReadyToast, 0]);
    st.subscribe(() => {});
    eq('面板回来才开始计时', timers.delays(), [8000]);
    off();
    const n = seen;
    st.setPane('detail');
    eq('退订之后不再调用', seen, n);
  }

  section('v6 store：默认 store 建好时的通知（onDefaultStore）');
  {
    const own = loadBundle(t.client, { globals: { AbortController } });
    const plugin = own.materialize();
    plugin.apply(makeCtx({}).ctx);
    const Z2 = own.win.ZWStore;
    const got = [];
    const off = Z2.onDefaultStore(() => { got.push('退订的'); });
    Z2.onDefaultStore((x) => { got.push(x === Z2.getStore() ? '同一个' : '不是'); });
    off();
    eq('登记不会创建 store', [Z2.hasDefaultStore(), got], [false, []]);
    Z2.getStore({ storage: memoryStorage(), now: () => NOW });
    eq('第一次创建时通知一次，退订的不通知', got, ['同一个']);
    Z2.getStore();
    eq('之后再取不重复通知', got, ['同一个']);
    Z2.onDefaultStore(() => { got.push('晚到'); });
    eq('已经有 store 时登记：立刻通知', got, ['同一个', '晚到']);
  }

  section('v6 store：卸载安全（没有订阅者）');
  {
    const storage = memoryStorage();
    const { st, fetch } = mk({ storage, mounted: false });
    const a = st.addChart(GOLDEN, '甲');
    st.openChart(a.id);
    st.startReport();
    await settle();
    last(fetch).send('delta', { text: '第一段' });
    await settle();
    last(fetch).send('delta', { text: '第二段' });
    await settle();
    eq('没有任何订阅者，报告照样累积', st.getState().readings[KEY_A].report.text, '第一段第二段');
    ok('写的过程中 storage 里没有这张盘的记录', !readMap(storage)[KEY_A]);
    st.flush();
    const fl = readMap(storage)[KEY_A];
    eq('flush()：写了一半的报告存成中断、可接着写的记录', fl && [fl.report.status, fl.report.text, fl.report.issue && fl.report.issue.canContinue, fl.report.issue && fl.report.issue.kind],
      ['error', '第一段第二段', true, 'interrupted']);
    eq('flush() 不中止任务', st.job(KEY_A) && st.job(KEY_A).kind, 'report');
    const mid = mk({ storage }).st;
    mid.openChart(a.id);
    eq('另一个 store 读到中断的记录：error、可继续', [mid.reading().report.status, mid.reading().report.text, mid.reading().report.issue && mid.reading().report.issue.canContinue], ['error', '第一段第二段', true]);
    last(fetch).send('done', { text: '第一段第二段第三段' });
    await settle();
    const rec = readMap(storage)[KEY_A];
    eq('结束时落盘（没有订阅者）', rec && [rec.report.status, rec.report.text], ['done', '第一段第二段第三段']);
    const again = mk({ storage }).st;
    again.openChart(a.id);
    eq('同一份 storage 上新建的 store 读回完整报告', [again.reading().report.status, again.reading().report.text], ['done', '第一段第二段第三段']);
  }
  {
    const storage = memoryStorage();
    const { st, fetch, timers: timers2 } = mk({ storage, mounted: false });
    const a = st.addChart(GOLDEN, '甲');
    st.openChart(a.id);
    st.startReport();
    await settle();
    last(fetch).send('delta', { text: '半篇' });
    await settle();
    st.abortAll();
    await settle();
    const rec = readMap(storage)[KEY_A];
    eq('abortAll()：任务全停，半篇报告存成可接着写', [st.job(KEY_A), rec && rec.report.status, rec && rec.report.text, rec && rec.report.issue && rec.report.issue.canContinue, !!last(fetch).init.signal.aborted],
      [null, 'error', '半篇', true, true]);
    st.subscribe(() => {});
    st.showToast('还挂着的一句');
    st.abortAll();
    eq('abortAll() 连提示和它的定时器一起清掉', [st.getState().session.toast, timers2.pending.size], [null, 0]);
  }

  {
    const { st, fetch, timers } = mk({ mounted: false });
    const a = st.addChart(GOLDEN, '甲');
    st.openChart(a.id);
    st.startReport();
    await settle();
    last(fetch).send('done', { text: '写完了' });
    await settle();
    const tt = st.getState().session.toast;
    eq('没人订阅时报告写完：提示留着，不开始计时', [tt && tt.text, tt && tt.action && tt.action.label, timers.pending.size], [ZH.reportReadyToast, ZH.view, 0]);
    const un = st.subscribe(() => {});
    eq('回到面板（有人订阅）才开始计时：8 秒', timers.delays(), [8000]);
    timers.runAll();
    eq('到点消失', st.getState().session.toast, null);
    un();
    st.showToast('没人看的一句');
    st.showToast('后来的一句');
    eq('没人订阅：两句都不计时', timers.pending.size, 0);
    st.subscribe(() => {});
    eq('等着的提示被新的顶掉：只给新的计时', [st.getState().session.toast.text, timers.delays()], ['后来的一句', [3200]]);
    st.showToast('第三句');
    st.dismissToast();
    eq('dismissToast 之后没有定时器', [st.getState().session.toast, timers.pending.size], [null, 0]);
  }
  {
    const { st, timers } = mk({ mounted: false });
    st.showToast('等着的一句');
    st.dismissToast();
    st.subscribe(() => {});
    eq('等着的提示被关掉之后，再订阅也不计时', [st.getState().session.toast, timers.pending.size], [null, 0]);
  }

  section('v6 store：不该变的不变（少惊动订阅者）');
  {
    const { st, fetch } = mk();
    const a = st.addChart(GOLDEN, '甲');
    st.openChart(a.id);
    st.startReport();
    await settle();
    last(fetch).send('start', {});
    await settle();
    const jobs0 = st.getState().jobs;
    const readings0 = st.getState().readings;
    let calls = 0;
    const un = st.subscribe(() => { calls++; });
    last(fetch).send('delta', { text: '一' }).send('delta', { text: '二' });
    await settle();
    eq('报告的 delta：readings 换了，jobs 还是原来那个对象', [st.getState().readings !== readings0, st.getState().jobs === jobs0, st.reading().report.text, calls], [true, true, '一二', 2]);
    last(fetch).send('thinking', { chars: 12 });
    await settle();
    eq('thinking 变了：jobs 才换', [st.getState().jobs !== jobs0, st.job().thinkChars], [true, 12]);
    last(fetch).send('done', { text: '一二' });
    await settle();
    un();

    st.ask('问');
    await settle();
    last(fetch).send('start', {});
    await settle();
    const jobs1 = st.getState().jobs;
    last(fetch).send('delta', { text: '答' }).send('delta', { text: '案' });
    await settle();
    eq('对话的 delta：jobs 也不换', [st.getState().jobs === jobs1, st.reading().thread[st.reading().thread.length - 1].content], [true, '答案']);
    last(fetch).send('done', { text: '答案' });
    await settle();

    let n = 0;
    const un2 = st.subscribe(() => { n++; });
    ok('setReadPos 第一次 → true', st.setReadPos({ part: 2, offset: 40 }) === true);
    ok('同一个位置再设一次 → false', st.setReadPos({ part: 2, offset: 40 }) === false);
    eq('位置没变不通知', n, 1);
    ok('位置变了 → true', st.setReadPos({ part: 2, offset: 41 }) === true);
    ok('数字位置也可以，没变 → false', st.setReadPos(300) === true && st.setReadPos(300) === false);
    ok('清掉 → true，再清 → false', st.setReadPos(null) === true && st.setReadPos(null) === false);
    un2();
  }

  section('v6 store：换盘不串');
  {
    const storage = memoryStorage();
    const { st, fetch } = mk({ storage });
    const a = st.addChart(GOLDEN, '甲');
    const b = st.addChart(GOLDEN_F, '乙');
    st.openChart(a.id);
    st.startReport();
    await settle();
    const pa = last(fetch);
    pa.send('delta', { text: 'A1' });
    await settle();
    st.openChart(b.id);
    eq('换到 B：A 的任务还在跑，B 没有任务', [st.job(KEY_A) && st.job(KEY_A).kind, st.job(KEY_B), st.job()], ['report', null, null]);
    ok('B 可以同时开自己的任务', st.ask('B 的问题') === true && fetch.calls.length === 2);
    await settle();
    pa.send('delta', { text: 'A2' }).send('done', { text: 'A1A2' });
    await settle();
    const recA = readMap(storage)[KEY_A];
    eq('A 的流写完：记录在 A 的 key 下，正文完整', recA && [recA.report.status, recA.report.text], ['done', 'A1A2']);
    eq('B 的报告是空的，B 的对话只有自己的提问', [st.reading(KEY_B).report.status, st.reading(KEY_B).report.text, st.reading(KEY_B).thread], ['idle', '', [{ role: 'user', content: 'B 的问题' }]]);
    eq('当前屏幕还是 B', [st.getState().session.chartId, st.currentEntry().id, st.reading() === st.reading(KEY_B)], [b.id, b.id, true]);
    const tt = st.getState().session.toast;
    eq('A 的报告在后台写完 → 提示带"查看"', [tt && tt.text, tt && tt.action && tt.action.label], [ZH.reportReadyToast, ZH.view]);
    tt.action.run();
    eq('点"查看"打开 A 的报告页', [st.getState().session.chartId, st.getState().session.stage], [a.id, 'report']);
    last(fetch).send('done', { text: 'B 的答' });
    await settle();
    eq('B 的回答写在 B 名下', readMap(storage)[KEY_B] && readMap(storage)[KEY_B].thread, [{ role: 'user', content: 'B 的问题' }, { role: 'assistant', content: 'B 的答' }]);
    eq('A 的记录没有混进 B 的对话', readMap(storage)[KEY_A].thread, []);
  }

  /* 2026-12-08（spec 2026-12-08_novice-feedback §3.1）：「在新会话里继续」整条链路去掉 */
  section('v6 store：没有「在新会话里继续」');
  {
    const f = streamFetch();
    const { st } = mk({ fetch: f });
    const a = st.addChart(GOLDEN, '甲');
    st.openChart(a.id);
    eq('store 没有 handoff，也没有只为它存在的 configure', [typeof st.handoff, typeof st.configure], ['undefined', 'undefined']);
    eq('session 里没有 handoff 字段', 'handoff' in st.getState().session, false);
    eq('开盘、读记录都不发请求', f.calls.length, 0);
  }

  section('v6 store：时间条的跳转（setWhen）');
  {
    const { st } = mk();
    const a = st.addChart(GOLDEN, '甲');
    st.openChart(a.id, { tab: 'yearly' });
    const s0 = st.getState().session;
    eq('setWhen：跳到 2030 年的同一天，选中宫跟到那一年的流年命宫（2030 庚戌 → 戌宫）',
      [st.setWhen({ y: 2030, m: 11, d: 19 }), st.getState().session.when, st.getState().session.tab, chart.palaces[st.getState().session.sel].branch], [true, { y: 2030, m: 11, d: 19 }, 'yearly', '戌']);
    let ticks = 0;
    st.subscribe(() => { ticks++; });
    const w1 = st.getState().session.when;
    eq('同一天再设一次：不变、不通知，when 还是原来那个对象', [st.setWhen({ y: 2030, m: 11, d: 19 }), ticks, st.getState().session.when === w1], [false, 0, true]);
    eq('出生以前、不是日期的：不动', [st.setWhen({ y: 1990, m: 1, d: 1 }), st.setWhen({ y: 2030, m: 13, d: 1 }), st.setWhen(null), st.getState().session.when], [false, false, false, { y: 2030, m: 11, d: 19 }]);
    st.setTab('natal');
    eq('本命下不带页签调：不动（本命不看日期）', [st.setWhen({ y: 2026, m: 11, d: 19 }), st.getState().session.tab], [false, 'natal']);
    st.setStage('report');
    eq('带上页签：切到流日、回到盘面、日期是今天、左栏回到时间卡',
      [st.setWhen({ y: 2026, m: 11, d: 19 }, 'daily'), st.getState().session.tab, st.getState().session.stage, st.getState().session.when, st.getState().session.pane, chart.palaces[st.getState().session.sel].name],
      [true, 'daily', 'board', { y: 2026, m: 11, d: 19 }, 'scope', '父母']);
    eq('页签不认识：不动', st.setWhen({ y: 2026, m: 11, d: 19 }, 'hourly'), false);
    void s0;
  }

  section('v6 store：引导问答不赖在首页');
  {
    const { st } = mk();
    const a = st.addChart(GOLDEN, '甲');
    const ob = { step: 2, data: {}, calMode: 'solar', error: '' };
    st.patchSession({ onboarding: ob });
    st.openSample();
    eq('引导做到一半去看示例盘：引导的进度留着', st.getState().session.onboarding, ob);
    st.goHome();
    st.openChart(a.id);
    eq('引导做到一半打开了命盘库里的盘：引导到此为止', st.getState().session.onboarding, null);
    st.goHome();
    eq('回到首页不再停在引导问答里', [st.getState().session.view, st.getState().session.onboarding], ['home', null]);
  }

  section('v6 store：模型选择');
  {
    eq('请求体：没选模型时不带 model 字段（旧 Host 和默认模型都不受影响）', 'model' in B({}), false);
    eq('请求体：选了模型就带上 { provider, model }', B({ model: { provider: 'px', model: 'mx' } }).model, { provider: 'px', model: 'mx' });
    eq('请求体：只给一半、不是字符串的选择不带', ['model' in B({ model: { provider: 'px' } }), 'model' in B({ model: { provider: 1, model: 2 } }), 'model' in B({ model: 'px/mx' })], [false, false, false]);

    const replies = [];
    const f = streamFetch({ reply: (url) => (url === '/ziwei/models' ? replies.shift() : null) });
    const { st, storage } = mk({ fetch: f });
    const s0 = st.getState();
    eq('初始：跟随 DSH 默认（prefs.model 是 null），列表还没读，也没有发请求', [s0.prefs.model, s0.models.status, s0.models.providers, f.calls.length], [null, 'idle', [], 0]);
    replies.push({ json: { ok: true, providers: [{ id: 'ds', name: 'DeepSeek', models: [{ id: 'flash', name: 'Flash' }, { id: 'pro' }] }, { id: 'none', name: 'None', models: [] }], default: { provider: 'ds', model: 'flash' } } });
    const p1 = st.loadModels();
    const p1b = st.loadModels();
    eq('loadModels()：读的时候 status 是 loading；还没回来时再调一次不会多发请求', [st.getState().models.status, f.calls.length, last(f).url, last(f).init.method, p1 === p1b], ['loading', 1, '/ziwei/models', 'GET', true]);
    await p1;
    eq('读到了：有模型的提供方才留下，模型没有名字时用 id，default 是 DSH 的默认模型',
      st.getState().models, { status: 'ready', providers: [{ id: 'ds', name: 'DeepSeek', models: [{ id: 'flash', name: 'Flash' }, { id: 'pro', name: 'pro' }] }], def: { provider: 'ds', model: 'flash' }, error: '' });
    replies.push({ status: 404, text: '<!DOCTYPE html><title>Not found</title>' });
    await st.loadModels();
    eq('loadModels() 每次都重读；旧 Host 没有这条路由（回的不是 JSON）→ status error，原因是 HTTP 状态', [f.calls.length, st.getState().models.status, st.getState().models.error, st.getState().models.providers], [2, 'error', 'HTTP 404', []]);
    replies.push({ json: { ok: false, reason: 'llm 服务不可用' } });
    await st.loadModels();
    eq('Host 说不行 → 用它给的原因', [st.getState().models.status, st.getState().models.error], ['error', 'llm 服务不可用']);

    let ticks = 0;
    st.subscribe(() => { ticks++; });
    eq('setModel：变了才是 true，写进 prefs 和本机记录', [st.setModel({ provider: 'ds', model: 'pro' }), st.getState().prefs.model, storage.getItem('ziwei-pro.model')], [true, { provider: 'ds', model: 'pro' }, '{"provider":"ds","model":"pro"}']);
    const t1 = ticks;
    eq('setModel 同一个值：false，不通知', [st.setModel({ provider: 'ds', model: 'pro' }), ticks - t1], [false, 0]);
    const a = st.addChart(GOLDEN, '甲');
    st.openChart(a.id);
    st.ask('问');
    await settle();
    eq('提问的请求体带上选的模型', last(f).body.model, { provider: 'ds', model: 'pro' });
    last(f).send('start', { provider: 'ds', model: 'pro', mode: 'brief' });
    await settle();
    eq('start 帧里是这次实际用的模型：记在 session.lastModel', st.getState().session.lastModel, { provider: 'ds', model: 'pro' });
    last(f).send('thinking', { chars: 12 });
    await settle();
    last(f).send('retry', { reason: 'empty', attempt: 2 });
    await settle();
    eq('retry 帧（Host 正在同一个请求里再问一次）：job.retried 变真，任务还在跑', st.job(), { kind: 'chat', thinkChars: 12, retried: true });
    last(f).send('delta', { text: '你好' });
    await settle();
    eq('第二次的正文来了：retried 变回假', st.job(), { kind: 'chat', thinkChars: 0, retried: false });
    last(f).send('done', { text: '你好' });
    await settle();
    eq('照常写完', [st.job(), st.reading().thread.map((m) => m.content)], [null, ['问', '你好']]);
    st.ask('再问');
    await settle();
    last(f).send('error', { reason: '模型只做了思考，没有给出回答', kind: 'empty', attempts: 2 });
    await settle();
    eq('两次都空：错误条的文字和 kind 来自 Host', [st.reading().chatError, st.reading().chatIssue && st.reading().chatIssue.kind], ['模型只做了思考，没有给出回答', 'empty']);
    eq('setModel(null)：回到跟随默认，本机记录里不留这个键', [st.setModel(null), st.getState().prefs.model, storage.getItem('ziwei-pro.model')], [true, null, null]);
    st.retryChat();
    await settle();
    eq('回到默认之后的请求体不带 model', 'model' in last(f).body, false);
    last(f).send('done', { text: '好' });
    await settle();
    eq('patchSession 改不了 lastModel（只由 start 帧写）', [st.patchSession({ lastModel: null }), st.getState().session.lastModel], [false, { provider: 'ds', model: 'pro' }]);
  }
  {
    const { st } = mk({ storage: memoryStorage({ 'ziwei-pro.model': '{"provider":"ds","model":"pro"}' }) });
    eq('本机记录里有选择：启动时读进 prefs.model', st.getState().prefs.model, { provider: 'ds', model: 'pro' });
    const bad = mk({ storage: memoryStorage({ 'ziwei-pro.model': '{bad json' }) }).st;
    eq('本机记录坏了：按跟随默认', bad.getState().prefs.model, null);
  }
}
