/**
 * verify/engine-dst.mjs — 引擎的夏令时（1986–1991）自检
 *
 * 约定见 docs/specs/2026-12-08_novice-feedback.md §3.7。由 verify/verify.mjs 带着已构建的引擎调用：
 *   export default function (engine, ok, section)
 *
 * 期望值的来源：
 *   - 区间表：spec 里的字面量，再和 Node 自带的 Asia/Shanghai 时区数据逐小时对账；
 *   - 对照用例：spec §3.7 表里的值（改动前的引擎对「减 1 小时的生辰」排出来的）；
 *   - 「不开夏令时就逐字节不变」：改动前的引擎对 26 个用例的整盘 JSON + 命盘文本的 sha256。
 */
import { createHash } from 'node:crypto';
import { CASES } from './cases.mjs';

/* 改动前（提交 137a2fd）的引擎对下面 baselineInputs() 的输出指纹 */
const BASELINE_SHA256 = '053f29bed6f31c39313574c73f918cb24de61625a6710cc40e975fc4e412e39e';

/* spec §3.7 的区间：[年, 开始月, 开始日, 结束月, 结束日]，都是钟表 02:00 */
const WINDOWS = [
  [1986, 5, 4, 9, 14], [1987, 4, 12, 9, 13], [1988, 4, 17, 9, 11],
  [1989, 4, 16, 9, 17], [1990, 4, 15, 9, 16], [1991, 4, 14, 9, 15]
];

const solar = (y, m, d, h, mi, extra) => Object.assign({ calendar: 'solar', year: y, month: m, day: d, hour: h, minute: mi, gender: 'male' }, extra || {});
const withDst = (input, v) => Object.assign({}, input, { settings: Object.assign({}, input.settings || {}, { dst: v }) });

/* 26 个不带 dst 的输入：20 个差分用例 + spec 表里的 5 个 + 1 个农历、换日派口径的 */
function baselineInputs() {
  const list = CASES.map(([date, time, g, lon]) => {
    const [y, m, d] = date.split('-').map(Number);
    const [h, mi] = time.split(':').map(Number);
    return { calendar: 'solar', year: y, month: m, day: d, hour: h, minute: mi, gender: g === '女' ? 'female' : 'male', longitude: lon };
  });
  for (const [h, mi, lon] of [[10, 30, 105.97], [9, 30, null], [9, 30, 105.97], [0, 30, null], [0, 30, 105.97]]) {
    list.push(solar(1988, 7, 10, h, mi, lon == null ? null : { longitude: lon }));
  }
  list.push({ calendar: 'lunar', year: 1988, month: 5, day: 27, hour: 10, minute: 30, gender: 'female', longitude: 105.97, settings: { dayDivide: 'forward', monthDivide: 'normal' } });
  return list;
}

function fingerprint(engine, inputs) {
  const hash = createHash('sha256');
  for (const i of inputs) {
    const c = engine.computeChart(i);
    hash.update(JSON.stringify(c) + '\n' + engine.chartText(c) + '\n');
  }
  return hash.digest('hex');
}

/* Node 的时区数据：1985–1992 逐小时走一遍，记下每个钟表小时出现过的偏移（8 = 标准时间，9 = 夏令时） */
function shanghaiWallHours() {
  const fmt = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Asia/Shanghai', hourCycle: 'h23', year: 'numeric', month: 'numeric', day: 'numeric', hour: 'numeric'
  });
  const seen = new Map();
  const end = Date.UTC(1993, 0, 1);
  for (let ts = Date.UTC(1985, 0, 1); ts < end; ts += 3600000) {
    const p = {};
    for (const part of fmt.formatToParts(new Date(ts))) p[part.type] = Number(part.value);
    const offset = Math.round((Date.UTC(p.year, p.month - 1, p.day, p.hour) - ts) / 3600000);
    const key = [p.year, p.month, p.day, p.hour].join('-');
    if (!seen.has(key)) seen.set(key, new Set());
    seen.get(key).add(offset);
  }
  return seen;
}

const sameJson = (a, b) => JSON.stringify(a) === JSON.stringify(b);
const brief = (c) => c && !c.error
  ? [c.timeName, c.lunarText, '命宫' + c.soulBranch, c.fiveElementsClass, c.meta.solarCorrection ? c.meta.solarCorrection.solarTime : '-'].join(' ')
  : JSON.stringify(c);

export default function (engine, ok, section) {
  section('1b. 夏令时（1986–1991，spec 2026-12-08 §3.7）');
  const check = typeof engine.dstCheck === 'function' ? engine.dstCheck : () => undefined;

  /* ---------- 区间 ---------- */
  ok('引擎导出 dstCheck', typeof engine.dstCheck === 'function');
  {
    const bad = [];
    for (const [y, sm, sd, em, ed] of WINDOWS) {
      if (check(solar(y, sm, sd, 1, 59)) !== null) bad.push(`${y}-${sm}-${sd} 01:59 应在区间外`);
      if (!check(solar(y, sm, sd, 2, 0))) bad.push(`${y}-${sm}-${sd} 02:00 应在区间内`);
      if (!check(solar(y, em, ed, 1, 59))) bad.push(`${y}-${em}-${ed} 01:59 应在区间内`);
      if (check(solar(y, em, ed, 2, 0)) !== null) bad.push(`${y}-${em}-${ed} 02:00 应在区间外`);
    }
    ok('六年的区间：开始日 02:00 起、结束日 02:00 止（左闭右开）', bad.length === 0, bad.slice(0, 4).join('；'));
    ok('区间以外的年份都不算：1985、1992 的夏天，1949 年以前', [
      solar(1985, 7, 10, 10, 30), solar(1992, 7, 10, 10, 30), solar(1945, 7, 10, 10, 30), solar(2024, 7, 10, 10, 30)
    ].every((i) => check(i) === null));
  }
  {
    const seen = shanghaiWallHours();
    const diff = [];
    let dstHours = 0, twice = 0;
    for (const [key, offsets] of seen) {
      const [y, m, d, h] = key.split('-').map(Number);
      const want = offsets.has(9);
      if (want) dstHours++;
      if (offsets.size > 1) twice++;
      if ((check(solar(y, m, d, h, 30)) != null) !== want) diff.push(key + (want ? ' 应是夏令时' : ' 不应是夏令时'));
    }
    ok('和 Node 的 Asia/Shanghai 时区数据逐小时一致（1985–1992，出现两次的那一小时按夏令时算）',
      diff.length === 0 && dstHours > 19000, `不一致 ${diff.length} 个：${diff.slice(0, 4).join('；')}；夏令时小时数 ${dstHours}`);
    ok('钟表上出现两次的小时正好 6 个（每年结束日的 01 点）', twice === 6, String(twice));
  }

  /* ---------- dstCheck 的返回值 ---------- */
  ok('dstCheck：区间内 → 钟表时间、标准时间、是否退一天',
    sameJson(check(solar(1988, 7, 10, 10, 30)), { clock: '10:30', standard: '09:30', dayShift: 0 }), JSON.stringify(check(solar(1988, 7, 10, 10, 30))));
  ok('dstCheck：零点段 → 标准时间是前一天 23 点多', sameJson(check(solar(1988, 7, 10, 0, 5)), { clock: '00:05', standard: '23:05', dayShift: -1 }),
    JSON.stringify(check(solar(1988, 7, 10, 0, 5))));
  ok('dstCheck：农历输入先换成公历再判断（1988 年五月廿七 = 7 月 10 日）',
    sameJson(check({ calendar: 'lunar', year: 1988, month: 5, day: 27, hour: 10, minute: 30, gender: 'male' }), { clock: '10:30', standard: '09:30', dayShift: 0 }));
  ok('dstCheck：冬天、排不出来的日期、空输入 → null', check(solar(1988, 1, 10, 10, 30)) === null && check(solar(1988, 2, 31, 10, 30)) === null &&
    check({ calendar: 'lunar', year: 1988, month: 5, day: 31, hour: 10, minute: 30 }) === null && check(null) === null && check(undefined) === null);
  ok('dstCheck 不看 settings.dst（界面用它判断「在不在区间里」）', !!check(withDst(solar(1988, 7, 10, 10, 30), false)) && !!check(solar(1988, 7, 10, 10, 30)));

  /* ---------- 对照用例（spec §3.7 的表） ---------- */
  const table = [
    [10, 30, 105.97, '巳时 5月廿七 命宫丑 金四局 09:29', '辰时 5月廿七 命宫寅 水二局 08:29'],
    [9, 30, null, '巳时 5月廿七 命宫丑 金四局 -', '辰时 5月廿七 命宫寅 水二局 -'],
    [9, 30, 105.97, '辰时 5月廿七 命宫寅 水二局 08:29', '辰时 5月廿七 命宫寅 水二局 07:29'],
    [0, 30, null, '早子时 5月廿七 命宫午 火六局 -', '晚子时 5月廿六 命宫午 火六局 -'],
    [0, 30, 105.97, '晚子时 5月廿七 命宫午 火六局 23:29', '亥时 5月廿六 命宫未 火六局 22:29']
  ];
  for (const [h, mi, lon, before, after] of table) {
    const input = solar(1988, 7, 10, h, mi, lon == null ? null : { longitude: lon });
    const label = `1988-07-10 ${String(h).padStart(2, '0')}:${mi} 男${lon == null ? '，不填经度' : '，经度 ' + lon}`;
    const off = engine.computeChart(input);
    const on = engine.computeChart(withDst(input, true));
    ok(`${label}：不校正 → ${before}`, brief(off) === before && !off.meta.dst, brief(off));
    ok(`${label}：按夏令时 → ${after}`, brief(on) === after && !!on.meta && !!on.meta.dst, brief(on));
  }
  {
    const golden = solar(1992, 5, 3, 9, 30, { longitude: 105.97 });
    const off = engine.computeChart(golden);
    const on = engine.computeChart(withDst(golden, true));
    ok('黄金用例 1992-05-03 09:30 不在区间内：开了也不变，没有 meta.dst',
      brief(on) === '辰时 4月初一 命宫丑 木三局 08:37' && sameJson(on, off) && !('dst' in on.meta) && !('dst' in on.meta.settings), brief(on));
  }

  /* ---------- 等价于「减 1 小时、不带 dst」的盘，只多 meta.dst ---------- */
  {
    const pairs = [
      ['公历、有经度', solar(1988, 7, 10, 10, 30, { longitude: 105.97 }), solar(1988, 7, 10, 9, 30, { longitude: 105.97 }), { clock: '10:30', standard: '09:30', dayShift: 0 }],
      ['公历、零点段退一天', solar(1988, 7, 10, 0, 30, { longitude: 105.97 }), solar(1988, 7, 9, 23, 30, { longitude: 105.97 }), { clock: '00:30', standard: '23:30', dayShift: -1 }],
      ['退一天跨月：8 月 1 日 00:10 → 7 月 31 日 23:10', solar(1990, 8, 1, 0, 10), solar(1990, 7, 31, 23, 10), { clock: '00:10', standard: '23:10', dayShift: -1 }],
      ['农历输入', { calendar: 'lunar', year: 1988, month: 5, day: 27, hour: 10, minute: 30, gender: 'female', longitude: 105.97 },
        { calendar: 'lunar', year: 1988, month: 5, day: 27, hour: 9, minute: 30, gender: 'female', longitude: 105.97 }, { clock: '10:30', standard: '09:30', dayShift: 0 }],
      ['农历输入、零点段退到上个月的最后一天（1988 年六月初一 = 7 月 14 日 → 五月三十）',
        { calendar: 'lunar', year: 1988, month: 6, day: 1, hour: 0, minute: 20, gender: 'male' },
        { calendar: 'lunar', year: 1988, month: 5, day: 30, hour: 23, minute: 20, gender: 'male' }, { clock: '00:20', standard: '23:20', dayShift: -1 }],
      ['带别的口径设置（换日派、农历月柱）', solar(1989, 6, 1, 23, 40, { longitude: 87.6, settings: { dayDivide: 'forward', monthDivide: 'normal', yearDivide: 'exact', fixLeap: false } }),
        solar(1989, 6, 1, 22, 40, { longitude: 87.6, settings: { dayDivide: 'forward', monthDivide: 'normal', yearDivide: 'exact', fixLeap: false } }), { clock: '23:40', standard: '22:40', dayShift: 0 }]
    ];
    for (const [name, clockInput, standardInput, want] of pairs) {
      const on = engine.computeChart(withDst(clockInput, true));
      const ref = engine.computeChart(standardInput);
      const meta = on && on.meta ? on.meta.dst : undefined;
      let rest = null;
      if (on && on.meta) { rest = JSON.parse(JSON.stringify(on)); delete rest.meta.dst; }
      ok(`${name}：和减 1 小时、不带 dst 的盘逐字段相同，只多 meta.dst`,
        !ref.error && sameJson(meta, want) && sameJson(rest, JSON.parse(JSON.stringify(ref))), `meta.dst ${JSON.stringify(meta)}；${brief(on)} / ${brief(ref)}`);
    }
    const on = engine.computeChart(withDst(solar(1988, 7, 10, 10, 30, { longitude: 105.97 }), true));
    ok('meta.settings 里不出现 dst（口径设置照旧四项）', !!on.meta && sameJson(Object.keys(on.meta.settings).sort(), ['dayDivide', 'fixLeap', 'monthDivide', 'yearDivide']),
      on.meta ? Object.keys(on.meta.settings).join(',') : '');
  }

  /* ---------- 不开就逐字节不变 ---------- */
  {
    const inputs = baselineInputs();
    ok('不传 dst：26 个用例的整盘 JSON + 命盘文本和改动前逐字节相同（sha256）', fingerprint(engine, inputs) === BASELINE_SHA256, fingerprint(engine, inputs));
    ok('dst 是 false、字符串、数字都不算开：同一份指纹',
      [false, 'true', 1, null].every((v) => fingerprint(engine, inputs.map((i) => withDst(i, v))) === BASELINE_SHA256));
    const errorCase = engine.computeChart(withDst(solar(1988, 2, 31, 10, 30), true));
    ok('开了夏令时、日期本身无效：还是原来的报错', !!errorCase.error && sameJson(errorCase, engine.computeChart(solar(1988, 2, 31, 10, 30))), JSON.stringify(errorCase));
  }

  /* ---------- 命盘文本 ---------- */
  {
    const on = engine.computeChart(withDst(solar(1988, 7, 10, 10, 30, { longitude: 105.97 }), true));
    const lines = on.error ? [] : engine.chartText(on).split('\n');
    const at = lines.findIndex((l) => l.indexOf('夏令时') === 0);
    ok('命盘文本多一行，紧跟在「真太阳时」那一行前面',
      at > 0 && lines[at] === '夏令时: 钟表 10:30 → 标准时间 09:30 (1986–1991 年夏令时, 已减 1 小时)' && /^真太阳时: 08:29 /.test(lines[at + 1] || ''),
      lines.slice(Math.max(0, at), at + 2).join(' / '));
    const shifted = engine.computeChart(withDst(solar(1988, 7, 10, 0, 30), true));
    const sl = shifted.error ? [] : engine.chartText(shifted).split('\n');
    ok('零点段：这一行写明标准时间是前一天',
      sl.indexOf('夏令时: 钟表 00:30 → 标准时间 前一天 23:30 (1986–1991 年夏令时, 已减 1 小时)') > 0 && /^真太阳时: 未校正/.test(sl[sl.findIndex((l) => l.indexOf('夏令时') === 0) + 1] || ''),
      sl.filter((l) => /夏令时/.test(l)).join(' / '));
    const off = engine.computeChart(solar(1988, 7, 10, 10, 30, { longitude: 105.97 }));
    ok('没校正的盘：文本里没有「夏令时」', engine.chartText(off).indexOf('夏令时') < 0);
    const without = lines.filter((_, i) => i !== at).join('\n');
    ok('除了这一行，文本和「减 1 小时」的盘相同', without === engine.chartText(engine.computeChart(solar(1988, 7, 10, 9, 30, { longitude: 105.97 }))));
  }
}
