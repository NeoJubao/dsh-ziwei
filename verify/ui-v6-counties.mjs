/**
 * verify/ui-v6-counties.mjs — 县级表 COUNTY_TABLE（src/ui/19-counties.js）的完整性
 *
 * 由 verify/ui-v6.mjs 调用（不单独运行）。19-counties.js 是 scripts/build-county-table.mjs 生成的数据文件，
 * 原始数据不在仓库里，这里不重新生成，只核对装进 bundle 之后的表：
 *   - 省、地级单位的键都能在 CITY_TABLE 里找到；各省的县级单位数量
 *   - 经度的范围、精度，和所属地级单位的差
 *   - 源文件里写了多少条，表里就有多少条（同一地级单位里重名会被对象键吃掉）
 *   - 抽查值
 * 期望的数量是从民政部《2023年中华人民共和国县以上行政区划代码》原表数出来的字面量；
 * 抽查的经度是各地政府驻地的经度（东经，0.1°），不用被测代码重算。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadBundle, makeCtx } from './client-harness.mjs';

const J = (v) => JSON.stringify(v);

/* 民政部 2023 年表里各省的县级单位数。括号里是已经在 CITY_TABLE 里、县级表不重复收的省直辖县级单位。 */
const COUNTS = {
  '北京': 16, '天津': 16, '河北': 167, '山西': 117, '内蒙古': 103, '辽宁': 100, '吉林': 60, '黑龙江': 121, '上海': 16,
  '江苏': 95, '浙江': 90, '安徽': 104, '福建': 84, '江西': 100, '山东': 136,
  '河南': 157 - 1 /* 济源 */, '湖北': 103 - 4 /* 仙桃、潜江、天门、神农架 */, '湖南': 122, '广东': 122, '广西': 111,
  '海南': 23 - 5 /* 五指山、琼海、文昌、万宁、东方 */, '重庆': 38, '四川': 183, '贵州': 88, '云南': 129, '西藏': 74, '陕西': 107,
  '甘肃': 86, '青海': 44, '宁夏': 22, '新疆': 108 - 1 /* 石河子 */
};
const TOTAL = 2831;
/* 4 个直辖市 + 328 个有县级单位的地级单位（333 个里，东莞、中山、三沙、儋州、嘉峪关没有） */
const GROUPS = 332;

/* 抽查：[省, 地级, 县级全称, 东经] */
const SPOT = [
  ['湖南', '衡阳', '耒阳市', 112.9], ['重庆', '重庆', '万州区', 108.4], ['甘肃', '酒泉', '敦煌市', 94.7], ['青海', '海西', '格尔木市', 94.9],
  ['广西', '南宁', '宾阳县', 108.8], ['山东', '济宁', '邹城市', 117.0], ['浙江', '金华', '义乌市', 120.1], ['江苏', '苏州', '昆山市', 121.0],
  ['新疆', '喀什', '塔什库尔干塔吉克自治县', 75.2], ['黑龙江', '佳木斯', '抚远市', 134.3], ['内蒙古', '呼伦贝尔', '莫力达瓦达斡尔族自治旗', 124.5],
  ['安徽', '六安', '叶集区', 115.9], ['青海', '海西', '茫崖市', 90.9], ['海南', '', '陵水黎族自治县', 110.0], ['新疆', '', '阿拉尔市', 81.3]
];

export default async function countyChecks(t) {
  const { ok, section } = t;
  section('县级表（COUNTY_TABLE）');
  const loaded = t.client ? loadBundle(t.client) : { error: new Error('没有 v6 bundle') };
  let ui = null;
  if (!loaded.error) {
    try { const plugin = loaded.materialize(); plugin.apply(makeCtx().ctx); ui = loaded.win.ZWUi || null; } catch (e) { loaded.error = e; }
  }
  ok('v6 bundle 装载，ZWUi 可用', !loaded.error && !!ui, loaded.error && loaded.error.message);
  if (!ui) return;
  const CT = ui.COUNTY_TABLE, CITY = ui.CITY_TABLE;
  ok('ZWUi.COUNTY_TABLE、ZWUi.CITY_TABLE 都在', !!CT && typeof CT === 'object' && !!CITY && typeof CITY === 'object');
  if (!CT || !CITY) return;

  const provs = Object.keys(CT);
  ok('省：31 个，都是 CITY_TABLE 里的省，没有港澳台', provs.length === 31 && provs.every((p) => p in CITY) && !provs.some((p) => ['香港', '澳门', '台湾'].includes(p)),
    `${provs.length} 个：${provs.filter((p) => !(p in CITY)).join(',')}`);
  ok('省的顺序和 CITY_TABLE 一致', J(provs) === J(Object.keys(CITY).filter((p) => p in CT)));

  const rows = []; // [省, 地级, 县, 经度]
  const badPref = [];
  for (const p of provs) {
    for (const f of Object.keys(CT[p])) {
      if (f !== '' && !(CITY[p] && f in CITY[p])) badPref.push(p + '/' + f);
      for (const c of Object.keys(CT[p][f])) rows.push([p, f, c, CT[p][f][c]]);
    }
  }
  ok("地级单位的键都是 CITY_TABLE 里同一个省的城市（'' 是省直辖的县级单位）", badPref.length === 0, badPref.slice(0, 8).join(','));
  ok(`一共 ${TOTAL} 个县级单位`, rows.length === TOTAL, `表里 ${rows.length} 个`);
  {
    const got = {};
    for (const r of rows) got[r[0]] = (got[r[0]] || 0) + 1;
    const bad = Object.keys(COUNTS).filter((p) => got[p] !== COUNTS[p]).map((p) => `${p} ${got[p]}（应为 ${COUNTS[p]}）`);
    ok('各省的县级单位数量和民政部 2023 年的表一致', bad.length === 0 && Object.keys(got).length === Object.keys(COUNTS).length, bad.join('，'));
  }
  {
    const groups = new Set(rows.filter((r) => r[1] !== '').map((r) => r[0] + '/' + r[1]));
    ok(`有县级单位的地级单位（含 4 个直辖市）共 ${GROUPS} 个`, groups.size === GROUPS, `表里 ${groups.size} 个`);
    const direct = (p) => Object.keys((CT[p] && CT[p]['']) || {});
    ok("省直辖的县级单位只在海南（10 个县）和新疆（11 个兵团城市）；已经在 CITY_TABLE 里的不重复收",
      J(provs.filter((p) => '' in CT[p])) === J(['海南', '新疆']) && direct('海南').length === 10 && direct('新疆').length === 11 &&
      !direct('新疆').includes('石河子市') && !direct('海南').includes('琼海市'), J([direct('海南'), direct('新疆')]));
  }

  {
    const bad = rows.filter((r) => !(typeof r[3] === 'number' && r[3] >= 73 && r[3] <= 135.1));
    ok('经度都是数字，在 73–135.1 之间（国境的东西两端）', bad.length === 0, bad.slice(0, 6).map((r) => r.join(' ')).join('；'));
    const fine = rows.filter((r) => Math.abs(r[3] * 10 - Math.round(r[3] * 10)) > 1e-6);
    ok('经度精确到 0.1°', fine.length === 0, fine.slice(0, 6).map((r) => r.join(' ')).join('；'));
  }
  {
    /* 和所属地级单位驻地的差：最远的是海西的茫崖市（6.5°）；超过 3° 的只有西部和东北的大州、大盟 */
    const diff = rows.filter((r) => r[1] !== '').map((r) => [r, Math.abs(r[3] - CITY[r[0]][r[1]])]);
    const over7 = diff.filter((d) => !(d[1] <= 7));
    const over3 = diff.filter((d) => d[1] > 3);
    ok('和所属地级单位驻地的经度差都不超过 7°', over7.length === 0, over7.slice(0, 6).map((d) => d[0].join(' ') + ' 差 ' + d[1].toFixed(1)).join('；'));
    const BIG = ['内蒙古', '黑龙江', '四川', '西藏', '甘肃', '青海', '新疆', '重庆'];
    ok('差超过 3° 的不到 40 个，都在内蒙古、黑龙江、四川、西藏、甘肃、青海、新疆（和重庆的渝东北）', over3.length < 40 && over3.every((d) => BIG.includes(d[0][0])),
      `${over3.length} 个：` + over3.filter((d) => !BIG.includes(d[0][0])).slice(0, 6).map((d) => d[0].join(' ')).join('；'));
  }
  {
    /* 同一地级单位里重名：对象字面量里后一个会盖掉前一个，所以数源文件里写了多少条 */
    let src = '';
    try { src = readFileSync(join(t.root, 'src', 'ui', '19-counties.js'), 'utf8'); } catch { src = ''; }
    const written = (src.match(/'[一-鿿]+': \d+\.\d(?=[,\s])/g) || []).length;
    ok('源文件 src/ui/19-counties.js 里写了多少条，表里就有多少条（没有被重名盖掉的）', written === TOTAL, `源文件 ${written} 条 / 表里 ${rows.length} 条`);
    ok('源文件开头写明是生成的、不要手改', /由 scripts\/build-county-table\.mjs 生成，不要手改/.test(src.slice(0, 300)));
  }
  {
    const bad = SPOT.filter(([p, f, c, lon]) => !(CT[p] && CT[p][f] && Math.abs(CT[p][f][c] - lon) <= 0.1 + 1e-9))
      .map(([p, f, c, lon]) => `${p}/${f}/${c} ${CT[p] && CT[p][f] ? CT[p][f][c] : '（没有这个地级）'}（应为 ${lon}）`);
    ok('抽查 15 处（耒阳市 112.9、万州区 108.4、敦煌市 94.7、邹城市 117.0、宾阳县 108.8、叶集区 115.9 …），差不超过 0.1°', bad.length === 0, bad.join('；'));
  }
  {
    const names = [];
    for (const p of Object.keys(CITY)) for (const c of Object.keys(CITY[p])) names.push(c);
    ok('地级的 CITY_TABLE 没有动：34 个省级分组、356 个城市', Object.keys(CITY).length === 34 && names.length === 356, `${Object.keys(CITY).length} 组 ${names.length} 城`);
  }
}
