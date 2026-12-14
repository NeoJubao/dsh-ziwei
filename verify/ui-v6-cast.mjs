/**
 * verify/ui-v6-cast.mjs — 起课（28-cast.js）：小六壬时课
 *
 * 由 verify/ui-v6.mjs 调用（不单独运行）。被测的是 window.ZWUi.cast 上的纯函数，以及带课提问时发给 Host 的请求体。
 * 期望值取自 docs/specs/2026-12-03_xiaoliuren-cast.md §3.1、§3.2、§3.4 的表和例子，写成字面量，不用被测代码重算。
 * 起课用的是时刻，不是生辰；命盘只用黄金用例（1992-05-03 09:30，男，经度 105.97）。
 */
import { bootRuntime, settle } from './client-harness.mjs';

const J = (v) => JSON.stringify(v);
/* 本地钟表时间 → 毫秒（起课读的也是本地时间，所以和时区无关） */
const at = (y, m, d, hh, mi) => new Date(y, m - 1, d, hh, mi, 0).getTime();
const GOLDEN = {
  name: '', calendar: 'solar', year: 1992, month: 5, day: 3, isLeap: false, hour: 9, minute: 30, gender: 'male',
  longitude: '105.97', city: '', place: '', occupation: '',
  settings: { yearDivide: 'normal', monthDivide: 'exact', dayDivide: 'current', fixLeap: true }
};
const NAMES = ['大安', '留连', '速喜', '赤口', '小吉', '空亡'];
const ZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];

/* spec §3.1 的表：时刻、农历（月、日、是否闰月）、时辰、月上、日上、时上 */
const CASES = [
  [[2024, 4, 13, 8, 0], [3, 5, false], '辰', ['速喜', '大安', '小吉']],
  [[1992, 5, 3, 9, 30], [4, 1, false], '巳', ['赤口', '赤口', '速喜']],
  [[1992, 5, 3, 0, 30], [4, 1, false], '子', ['赤口', '赤口', '赤口']],
  [[1992, 5, 3, 23, 30], [4, 1, false], '子', ['赤口', '赤口', '赤口']],
  [[1992, 5, 4, 0, 30], [4, 2, false], '子', ['赤口', '小吉', '小吉']],
  [[2025, 7, 1, 12, 0], [6, 7, false], '午', ['空亡', '空亡', '空亡']],
  [[2025, 8, 1, 12, 0], [6, 8, true], '午', ['空亡', '大安', '大安']],
  [[2026, 2, 16, 22, 0], [12, 29, false], '亥', ['空亡', '赤口', '速喜']],
  [[2026, 2, 17, 8, 0], [1, 1, false], '辰', ['大安', '大安', '小吉']],
  [[2026, 12, 3, 17, 11], [10, 25, false], '酉', ['赤口', '赤口', '大安']]
];

export default async function castChecks(t) {
  const { ok, section } = t;
  const eq = (name, got, want) => ok(name, J(got) === J(want), `got ${J(got)} want ${J(want)}`);
  if (!t.client) { ok('有 v6 bundle', false); return; }

  section('v6 起课：小六壬时课（纯函数）');
  const env = bootRuntime(t.client, { now: at(2026, 12, 3, 17, 11) });
  if (env.error) throw env.error;
  const C = env.win.ZWUi && env.win.ZWUi.cast;
  ok('ZWUi.cast 上有 castAt', !!C && typeof C.castAt === 'function');
  if (!C || typeof C.castAt !== 'function') return;

  for (const [when, lunar, zhi, steps] of CASES) {
    const c = C.castAt(at(...when));
    const label = `${when[0]}-${when[1]}-${when[2]} ${String(when[3]).padStart(2, '0')}:${String(when[4]).padStart(2, '0')}`;
    eq(`${label} → 农历 ${lunar[2] ? '闰' : ''}${lunar[0]} 月 ${lunar[1]} 日 ${zhi}时：${steps.join(' → ')}`,
      c && [[c.lunar.month, c.lunar.day, c.lunar.isLeap], ZHI[c.branch], c.steps.map((i) => NAMES[i]), NAMES[c.result]],
      [lunar, zhi, steps, steps[2]]);
  }
  eq('起课记下的是那一刻的本地钟表时间', C.castAt(at(1992, 5, 3, 9, 30)).at, { y: 1992, m: 5, d: 3, h: 9, mi: 30 });
  eq('同一个时辰里（09:00、09:30、10:59）结果相同',
    [[9, 0], [9, 30], [10, 59]].map(([hh, mi]) => NAMES[C.castAt(at(1992, 5, 3, hh, mi)).result]), ['速喜', '速喜', '速喜']);
  eq('过了时辰（11:00，午时）就是下一课', NAMES[C.castAt(at(1992, 5, 3, 11, 0)).result], '赤口');
  eq('农历表范围之外（1899 年、2101 年）、不是时间的输入：返回 null',
    [C.castAt(at(1899, 6, 1, 12, 0)), C.castAt(at(2101, 6, 1, 12, 0)), C.castAt(NaN), C.castAt('x')], [null, null, null, null]);

  /* ---------------------------------------------------------------- */
  section('v6 起课：结果的文字（spec §3.2、§3.3）');
  ok('ZWUi.cast 上有 castView', typeof C.castView === 'function');
  if (typeof C.castView !== 'function') return;
  const view = (...when) => C.castView(C.castAt(at(...when)));
  eq('2026-12-03 17:11 的课：标题、三步、课名、等级、诀、释义',
    view(2026, 12, 3, 17, 11),
    {
      title: '酉时之课', steps: ['十月 → 赤口', '廿五 → 赤口', '酉时 → 大安'],
      name: '大安', grade: '上上', tone: 'good', verse: '大安事事昌',
      text: '安稳之象。事情照原来的路子走多半顺当，宜守不宜急。',
      line: '大安事事昌。安稳之象。事情照原来的路子走多半顺当，宜守不宜急。'
    });
  eq('闰月那一步写「闰六月」', view(2025, 8, 1, 12, 0).steps[0], '闰六月 → 空亡');
  /* 六神各取一个时刻：留连是 1992-05-03 辰时（四月初一落赤口，辰是第五个时辰，数到留连） */
  const six = [
    [[2025, 8, 1, 12, 0], '大安', '上上', 'good', '大安事事昌', '安稳之象。事情照原来的路子走多半顺当，宜守不宜急。'],
    [[1992, 5, 3, 7, 30], '留连', '中平', 'flat', '留连事难成', '迟滞之象。一时难有定论，催不动就先放一放，别硬推。'],
    [[1992, 5, 3, 9, 30], '速喜', '上吉', 'good', '速喜喜来临', '喜讯之象。消息来得快，该办的事趁早办。'],
    [[1992, 5, 3, 0, 30], '赤口', '中下', 'bad', '赤口主口舌', '口舌之象。容易起争执，话放慢些说，要紧的事另找时候谈。'],
    [[2024, 4, 13, 8, 0], '小吉', '中吉', 'good', '小吉最吉昌', '和合之象。有人帮衬，小步推进多半能成。'],
    [[2025, 7, 1, 12, 0], '空亡', '下下', 'bad', '空亡事不祥', '落空之象。眼下难落到实处，先别押上太多，过后再看。']
  ];
  for (const [when, name, grade, tone, verse, text] of six) {
    const v = view(...when);
    eq(`${name}：${grade}，${verse}`, [v.name, v.grade, v.tone, v.verse, v.text], [name, grade, tone, verse, text]);
  }
  eq('没有课时 castView 返回 null', [C.castView(null), C.castView(undefined)], [null, null]);
  const banned = ['一定', '必会', '必然', '100%', '寿', '死', '病'];
  const texts = six.map(([when]) => view(...when)).map((v) => v.verse + v.text).join('');
  eq('六段文字守红线：没有断言词，不谈寿命和疾病', banned.filter((w) => texts.includes(w)), []);

  /* ---------------------------------------------------------------- */
  section('v6 起课：带给紫微师的引用（spec §3.4）');
  ok('ZWUi.cast 上有 castQuote', typeof C.castQuote === 'function');
  if (typeof C.castQuote !== 'function') return;
  const quote = C.castQuote(C.castAt(at(2026, 12, 3, 17, 11)));
  eq('引用的标签和三行内容', quote, {
    label: '酉时之课 · 大安',
    text: '时间：2026-12-03 酉时（农历十月廿五）\n' +
      '推演：十月 → 赤口，廿五 → 赤口，酉时 → 大安\n' +
      '课意：大安（上上）。大安事事昌。安稳之象。事情照原来的路子走多半顺当，宜守不宜急。'
  });
  ok('引用内容里没有空行（气泡按最后一个空行把引用和问题切开）', !/\n\s*\n/.test(quote.text) && !/】/.test(quote.label));
  eq('个位数的月、日补零', C.castQuote(C.castAt(at(1992, 5, 3, 9, 30))).text.split('\n')[0], '时间：1992-05-03 巳时（农历四月初一）');
  eq('没有课时 castQuote 返回 null', C.castQuote(null), null);

  /* ---------------------------------------------------------------- */
  section('v6 起课：时钟');
  const { store } = env;
  eq('store.nowMs() 是注入的时钟（起课用它，带钟点）', typeof store.nowMs === 'function' && store.nowMs(), at(2026, 12, 3, 17, 11));

  /* ---------------------------------------------------------------- */
  section('v6 起课：带给紫微师的定位和说明（spec §3.4）');
  ok('ZWUi.cast 上有 castScope', typeof C.castScope === 'function');
  if (typeof C.castScope !== 'function') return;
  const Z = env.win.ZWUi;
  const entry = store.addChart(GOLDEN, '甲');
  const chart = store.chartOf(entry);
  const today = { y: 2026, m: 12, d: 3 };
  const horo = Z.horoscopeAt(chart, today);
  const monthly = Z.scopeRequest(chart, horo, 'monthly', today).contextBlock;
  const daily = Z.scopeRequest(chart, horo, 'daily', today).contextBlock;
  const open = C.castScope(chart, horo, today, false);
  const asked = C.castScope(chart, horo, today, true);
  ok('现成的流月定位一段；流日定位先流月一段、再流日一段（黄金用例，2026-12-03）', /^【当前定位 · 流月】/.test(monthly) && /^【当前定位 · 流月】/.test(daily) && /\n\n【当前定位 · 流日】公历 2026-12-03/.test(daily));
  /* 2026-12-14 起流日的定位自己先带流月一段（spec 2026-12-14_assistant-chart-layer），课的定位就是它 */
  eq('定位：流月一段、流日一段，中间空一行（就是流日定位本身，开头是流月那段）', [open.contextBlock === daily, daily.startsWith(monthly + '\n\n')], [true, true]);
  const rules = ['【本轮聚焦】', '小六壬', '以引用为准', '不要重算', '不要另起一课', '流日', '流月', '大限', '流年', '照实'];
  eq('说明写明：课以引用为准、不重算、怎么和盘对照、不一致时照实写', rules.filter((w) => !open.focusLine.includes(w)), []);
  ok('说明是一行（它后面换行接问题）', !/\n/.test(open.focusLine) && !/\n/.test(asked.focusLine));
  eq('没写事：多一条先简短读课、再问想问哪件事和大概什么时候', [/想问哪件事/.test(open.focusLine), /什么时候/.test(open.focusLine), /想问哪件事/.test(asked.focusLine)], [true, true, false]);
  ok('写了事：时间不清楚时按眼前说，并问一句是什么时候的事', /什么时候的事/.test(asked.focusLine) && asked.contextBlock === open.contextBlock);
  const none = C.castScope(chart, null, today, false);
  ok('今天排不出运限时：定位说明这一点，说明照带（请求体只在有定位时才带说明）', /^【当前定位】/.test(none.contextBlock) && none.focusLine === open.focusLine);

  /* ---------------------------------------------------------------- */
  section('v6 起课：带课提问发给 Host 的请求');
  store.openChart(entry.id, { tab: 'daily', panel: true });
  const sent = store.ask('这个月适合谈合作吗', { scope: asked, quote });
  await settle();
  const call = env.pipe.calls[0];
  const bubble = '【引用：酉时之课 · 大安】\n' + quote.text + '\n\n这个月适合谈合作吗';
  eq('store.ask 收现成的定位（{ contextBlock, focusLine }）和引用：发出一次请求', [sent, env.pipe.calls.length], [true, 1]);
  ok('命盘文本的末尾是流月、流日两段定位', !!call && call.body.chartText.endsWith('\n\n' + asked.contextBlock));
  eq('问题：说明在最前面，后面是引用和命主的问题', call && call.body.question, asked.focusLine + '\n' + bubble);
  eq('对话气泡里只有引用和问题，没有说明', store.reading().thread[0], { role: 'user', content: bubble });
  ok('请求里没有大限、流年的单独聚焦（页签的定位没有被再算一遍）', !!call && !call.body.meta.decadalFocus && !call.body.meta.yearlyFocus);
  if (call) call.send('done', { text: '答' });
  await settle();
}
