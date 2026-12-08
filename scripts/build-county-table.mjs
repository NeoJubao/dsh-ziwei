#!/usr/bin/env node
/**
 * scripts/build-county-table.mjs — 生成 src/ui/19-counties.js（县级单位 → 东经，0.1°）
 *
 * 不随包分发，构建和自检也不运行它：它要读三份不进仓库的原始文件。
 * 数据来源和许可见 THIRD_PARTY_NOTICES.md 第 6、7 节。
 *
 *   node scripts/build-county-table.mjs --mca <html> --wikidata <csv> --geonames <CN.txt>
 *       只比对，打印统计；有没人看过的大分歧时退出码 1
 *   ... --report <文件>   另外把逐条比对结果写到这个文件（放在仓库外面）
 *   ... --write           写 src/ui/19-counties.js（有没人看过的大分歧时不写）
 *
 * 三份原始文件：
 *   --mca       民政部《2023年中华人民共和国县以上行政区划代码》网页另存的 HTML：名单、隶属关系、代码
 *               https://www.mca.gov.cn/mzsj/xzqh/2023/202301xzqh.html
 *   --wikidata  Wikidata 查询服务（https://query.wikidata.org/sparql）导出的 CSV，四列 item,code,coord,zh：
 *               SELECT ?item ?code ?coord ?zh WHERE { ?item wdt:P442 ?code ; wdt:P625 ?coord .
 *                 OPTIONAL { ?item rdfs:label ?zh FILTER(LANG(?zh) = "zh") } }
 *               P442 是行政区划代码（写成 "43 04 81"），P625 是坐标（"Point(经度 纬度)"）
 *   --geonames  GeoNames 国家导出 CN.zip 解出的 CN.txt（https://download.geonames.org/export/dump/）
 *
 * 取值规则：
 *   1. 名单和隶属关系以民政部的表为准；经度取 Wikidata 里同一个区划代码的那一条。
 *   2. 用 GeoNames 核对两次：同一地级单位里中文名对得上的驻地（居民点），和同名的县级区划中心点（ADM3）。
 *      Wikidata 和其中任何一个相差不超过 NEAR 就算核对通过。
 *   3. 下面几种情况算「要人看」：Wikidata 和 GeoNames 找到的每一个值都差 GROSS 以上；
 *      GeoNames 的驻地和中心点互相一致、却都和 Wikidata 差 NEAR 以上；GeoNames 里按名字一个都对不上
 *      （没有第二个来源）；Wikidata 里同一个代码有几条而且互相差 NEAR 以上。
 *      要人看的每一条必须出现在 FIX（改用别的值）或 REVIEWED（看过，保留 Wikidata）里，否则脚本失败。
 *   4. 还有一道不看名字的检查：经度和所属地级单位（src/ui/20-util.js 的 CITY_TABLE）相差超过 FAR 的，
 *      同样要出现在 FIX 或 REVIEWED 里。
 *   其余和 GeoNames 差在 NEAR 到 GROSS 之间的，按 Wikidata（0.25° 约合真太阳时 1 分钟）。
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
const OUT = join(ROOT, 'src', 'ui', '19-counties.js');

const NEAR = 0.15;   // 两个来源算「一致」的差（度）
const GROSS = 0.25;  // 超过这个差就要人看（0.25° ≈ 真太阳时 1 分钟）
const FAR = 3;       // 和所属地级单位驻地的差超过这个值也要人看

/* 改用别的值的条目：区划代码 → [东经, 依据]。2026-12-08 逐条看过。 */
const FIX = {
  '341504': [115.9, '叶集区：Wikidata 的 116.17 落在霍邱县境内；区政府所在的史河街道在 Wikidata 是 115.90，GeoNames 里属于该区的平岗村、孙岗在 115.95–115.99'],
  '360725': [114.3, '崇义县：Wikidata 是 114.09；GeoNames 驻地横水 114.32、中心点 114.24'],
  '360730': [116.0, '宁都县：Wikidata 的 115.82 落在赖村镇；GeoNames 驻地梅江 116.02、中心点 116.02'],
  '370681': [120.5, '龙口市：Wikidata 的 120.33 落在龙港街道（老龙口港）；GeoNames 同名居民点 120.48、中心点 120.51'],
  '370883': [117.0, '邹城市：Wikidata 的 116.45 落在嘉祥县一带；GeoNames 居民点邹城 116.97（人口 111 万）、中心点 117.08'],
  '450126': [108.8, '宾阳县：Wikidata 的 108.32 落在南宁市区一带；GeoNames 驻地宾阳（芦圩）108.80、中心点 108.93'],
  '450703': [108.6, '钦北区：Wikidata 是 108.45；GeoNames 驻地钦北区 108.63、中心点 108.66'],
  '620923': [94.9, '肃北蒙古族自治县：Wikidata 的 97.57 落在玉门一带；驻地党城湾镇在 Wikidata 是 94.87，GeoNames 是 95.04，取前者'],
  '632803': [90.9, '茫崖市：Wikidata 是 91.60；驻地花土沟镇在 Wikidata 是 90.86，GeoNames 是 90.87']
};

/* 看过、保留 Wikidata 值的条目：区划代码 → 看到了什么。2026-12-08 逐条看过。
 * 多数是 GeoNames 的同名中心点落在辖区中部或对错了地方，而 Wikidata 的点位就在县城：括号里是 GeoNames 里离它最近的县城记录。 */
const R_FAR = '辖区大，或在地级单位的一端；Wikidata 和 GeoNames 的驻地或中心点一致';
const R_ALONE = '没有第二个来源可比（多是近年设立或改名的区、兵团城市）；对照过所属城市的位置';
const REVIEWED = {
  '140930': '河曲县：Wikidata 111.14 在驻地文笔镇（GeoNames 111.19）旁；中心点 111.41 偏东',
  '150721': '阿荣旗：GeoNames 的同名中心点 120.87 对的不是这个旗；Wikidata 123.46 在旗内（最近的 GeoNames 驻地记录是三道沟乡 123.39）',
  '150722': '莫力达瓦达斡尔族自治旗：GeoNames 的同名中心点 121.80 对的不是这个旗；Wikidata 124.50，最近的 GeoNames 驻地记录是博荣乡 124.49',
  '150723': R_FAR,
  '150822': '磴口县：中心点 106.74 在辖区中部，县城巴彦高勒镇在东端的黄河边；GeoNames 里没有县城的记录，按 Wikidata 107.00',
  '150825': '乌拉特后旗：中心点 106.53 在辖区中部，旗政府所在的巴音宝力格镇在东端；GeoNames 里没有它的记录，按 Wikidata 107.07',
  '152501': R_FAR,
  '152524': R_FAR,
  '152922': R_FAR,
  '152923': R_FAR,
  '211481': '兴城市：GeoNames 居民点 Xingcheng 120.72（人口 9.9 万）；中心点 120.43 偏西',
  '220221': '永吉县：GeoNames 驻地口前 126.50',
  '220523': '辉南县：GeoNames 驻地朝阳镇 126.03',
  '220623': '长白朝鲜族自治县：GeoNames 驻地长白 128.20',
  '220721': '前郭尔罗斯蒙古族自治县：县城和松原市区相连（GeoNames 松原 124.83）',
  '220822': '通榆县：GeoNames 驻地开通 123.08',
  '220882': '大安市：GeoNames 居民点 Dalai（大赉，人口 9.3 万）124.30',
  '230123': R_FAR,
  '230524': '饶河县：GeoNames 驻地饶河 134.01',
  '230722': '嘉荫县：GeoNames 驻地朝阳 130.39',
  '230881': '同江市：GeoNames 居民点 Tongjiang 132.50',
  '230883': R_FAR,
  '231102': '爱辉区：黑河市区（GeoNames 127.49）',
  '231181': '北安市：GeoNames 驻地 Bei’an 126.48',
  '232721': '呼玛县：GeoNames 驻地呼玛镇 126.65',
  '330211': '镇海区：GeoNames 驻地招宝山街道 121.69；按名字对上的 121.05 是别处的镇海',
  '420381': '丹江口市：GeoNames 丹赵路街道 111.53',
  '420527': '秭归县：GeoNames 驻地茅坪 110.98',
  '420528': '长阳土家族自治县：GeoNames 龙舟坪镇 111.16',
  '440823': '遂溪县：GeoNames 驻地遂城 110.25',
  '450603': '防城区：防城港市区（GeoNames 108.36）',
  '510421': '米易县：GeoNames 驻地攀连 102.11',
  '510422': '盐边县：GeoNames 驻地桐子林 101.85',
  '513330': R_FAR,
  '513331': R_FAR,
  '513332': R_FAR,
  '513422': '木里藏族自治县：GeoNames 驻地乔瓦 101.28',
  '520402': '西秀区：安顺市区（GeoNames 105.93）；同名中心点 106.92 对的不是它',
  '520502': '七星关区：毕节市区（GeoNames 105.29）；同名中心点 107.88 对的不是它',
  '532624': '麻栗坡县：GeoNames 驻地麻栗镇 104.74；按名字对上的 104.91 是一个叫麻栗坡的村子',
  '540103': '堆龙德庆区：GeoNames 居民点东嘎 90.99（人口 13.7 万）',
  '540122': '当雄县：GeoNames 居民点当曲卡 91.11',
  '540127': '墨竹工卡县：GeoNames 居民点工卡 91.73',
  '540232': R_FAR,
  '540234': R_FAR,
  '540236': R_FAR,
  '540425': R_FAR,
  '540625': R_FAR,
  '540629': R_FAR,
  '540630': '双湖县：GeoNames 里没有同名记录，Wikidata 的点位旁有居民点 Qainaqangma 88.83；在那曲最西北',
  '542526': R_FAR,
  '542527': R_FAR,
  '610632': '黄陵县：GeoNames 居民点 Qiaoshan（桥山）109.26',
  '610822': '府谷县：GeoNames 居民点 Fugu 111.06',
  '620111': '红古区：GeoNames 驻地海石湾镇 102.86',
  '620924': '阿克塞哈萨克族自治县：GeoNames 驻地红柳湾镇 94.34',
  '620982': R_FAR,
  '632722': '杂多县：GeoNames 居民点萨呼腾 95.30；中心点 94.08 在辖区西部',
  '632724': '治多县：GeoNames 居民点 Gyaijêpozhanggê（加吉博洛）95.61',
  '632726': '曲麻莱县：GeoNames 居民点约改 95.80',
  '652325': '奇台县：GeoNames 居民点 Qitai 89.59',
  '653022': '阿克陶县：GeoNames 驻地阿克陶 75.93',
  '653125': '莎车县：GeoNames 驻地叶尔羌 77.23',
  '654003': R_FAR,
  '654321': '布尔津县：GeoNames 驻地 Burqin 86.86',
  '654326': '吉木乃县：GeoNames 驻地托普铁热克 85.87',
  /* GeoNames 里没有能按名字对上的记录 */
  '140213': R_ALONE /* 平城区 */, '140214': R_ALONE /* 云冈区 */, '140215': R_ALONE /* 云州区 */, '140403': R_ALONE /* 潞州区 */,
  '140404': R_ALONE /* 上党区 */, '150603': R_ALONE /* 康巴什区 */, '210112': R_ALONE /* 浑南区 */, '230717': R_ALONE /* 伊美区 */,
  '230718': R_ALONE /* 乌翠区 */, '230723': R_ALONE /* 汤旺县 */, '230724': R_ALONE /* 丰林县 */, '230725': R_ALONE /* 大箐山县 */,
  '230751': R_ALONE /* 金林区 */, '320213': R_ALONE /* 梁溪区 */, '320214': R_ALONE /* 新吴区 */, '320508': R_ALONE /* 姑苏区 */,
  '320826': R_ALONE /* 涟水县 */, '330114': R_ALONE /* 钱塘区 */, '340321': R_ALONE /* 怀远县 */, '340604': R_ALONE /* 烈山区 */,
  '340705': R_ALONE /* 铜官区 */, '340706': R_ALONE /* 义安区 */, '350527': R_ALONE /* 金门县 */, '360113': R_ALONE /* 红谷滩区 */,
  '360402': R_ALONE /* 濂溪区 */, '360404': R_ALONE /* 柴桑区 */, '360482': R_ALONE /* 共青城市 */, '361104': R_ALONE /* 广信区 */,
  '370103': R_ALONE /* 市中区 */, '370117': R_ALONE /* 钢城区 */, '370402': R_ALONE /* 市中区 */, '420304': R_ALONE /* 郧阳区 */,
  '420506': R_ALONE /* 夷陵区 */, '421102': R_ALONE /* 黄州区 */, '421321': R_ALONE /* 随县 */, '469025': R_ALONE /* 白沙黎族自治县 */,
  '500106': R_ALONE /* 沙坪坝区 */, '500154': R_ALONE /* 开州区 */, '510117': R_ALONE /* 郫都区 */, '510705': R_ALONE /* 安州区 */,
  '511504': R_ALONE /* 叙州区 */, '520115': R_ALONE /* 观山湖区 */, '520281': R_ALONE /* 盘州市 */, '520304': R_ALONE /* 播州区 */,
  '520602': R_ALONE /* 碧江区 */, '540202': R_ALONE /* 桑珠孜区 */, '540402': R_ALONE /* 巴宜区 */, '610118': R_ALONE /* 鄠邑区 */,
  '610482': R_ALONE /* 彬州市 */, '659003': R_ALONE /* 图木舒克市 */, '659004': R_ALONE /* 五家渠市 */, '659005': R_ALONE /* 北屯市 */,
  '659006': R_ALONE /* 铁门关市 */, '659007': R_ALONE /* 双河市 */, '659008': R_ALONE /* 可克达拉市 */, '659010': R_ALONE /* 胡杨河市 */,
  '659011': R_ALONE /* 新星市 */, '659012': R_ALONE /* 白杨市 */
};

/* ---------------- 参数 ---------------- */
const args = process.argv.slice(2);
const opt = { write: false };
for (let i = 0; i < args.length; i++) {
  const a = args[i];
  if (a === '--write') opt.write = true;
  else if (['--mca', '--wikidata', '--geonames', '--report'].includes(a) && args[i + 1]) opt[a.slice(2)] = args[++i];
  else { console.error(`未知参数：${a}`); process.exit(2); }
}
if (!opt.mca || !opt.wikidata || !opt.geonames) {
  console.error('用法：node scripts/build-county-table.mjs --mca <html> --wikidata <csv> --geonames <CN.txt> [--report <文件>] [--write]');
  process.exit(2);
}

/* ---------------- 地级表（CITY_TABLE） ---------------- */
function readCityTable() {
  const src = readFileSync(join(ROOT, 'src', 'ui', '20-util.js'), 'utf8');
  const m = /^const CITY_TABLE = (\{[\s\S]*?^\});$/m.exec(src);
  if (!m) throw new Error('src/ui/20-util.js 里找不到 CITY_TABLE');
  return vm.runInNewContext('(' + m[1] + ')');
}
const CITY_TABLE = readCityTable();
const PROVINCES = Object.keys(CITY_TABLE);

/* ---------------- 民政部的表 ---------------- */
const cjk = (s) => /^[一-鿿]+$/.test(s);
function readMca(file) {
  const html = readFileSync(file, 'utf8');
  const cells = [...html.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/g)]
    .map((m) => m[1].replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/\s+/g, '').trim());
  const rows = [];
  for (let i = 0; i < cells.length - 1; i++) {
    /* 省直辖的县级单位在表里名字后面带一个 *（济源市*） */
    const name = cells[i + 1].replace(/\*$/, '');
    if (/^\d{6}$/.test(cells[i]) && cjk(name)) rows.push({ code: cells[i], name });
  }
  return rows;
}
const mca = readMca(opt.mca);
const counties = mca.filter((r) => !r.code.endsWith('00'));

const ETHS = '蒙古|回|藏|维吾尔|苗|彝|壮|布依|朝鲜|满|侗|瑶|白|土家|哈尼|哈萨克|傣|黎|傈僳|佤|畲|拉祜|水|东乡|纳西|景颇|柯尔克孜|土|达斡尔|仫佬|羌|布朗|撒拉|毛南|仡佬|锡伯|阿昌|普米|塔吉克|怒|鄂温克|德昂|保安|裕固|独龙|鄂伦春|门巴|珞巴|各';
/* 县级名字的简称：去掉「XX族自治县 / 自治旗」或结尾的 林区 / 特区 / 市 / 县 / 区 / 旗；剩不到两个字就不简 */
const stemOf = (n) => {
  let s = n.replace(new RegExp('((' + ETHS + ')族?)+自治(县|旗)$'), '');
  if (s !== n && s.length >= 2) return s;
  s = n.replace(/(林区|特区|市|县|区|旗)$/, '');
  return s.length >= 2 ? s : n;
};
/* 地级名字 → CITY_TABLE 里的简称 */
const prefShort = (n) => {
  const s = n.replace(new RegExp('((' + ETHS + ')族?)+自治州$'), '');
  return s !== n ? s : n.replace(/(市|地区|盟)$/, '');
};

/* 省代码（两位）→ CITY_TABLE 的省名；地级代码（四位）→ 地级简称。省直辖的县级单位（代码第 3、4 位是 90）地级为 ''。 */
const provOf = new Map();
for (const r of mca.filter((x) => x.code.endsWith('0000'))) {
  const key = PROVINCES.find((p) => r.name.startsWith(p));
  if (!key) throw new Error(`民政部的省「${r.name}」在 CITY_TABLE 里没有对应的省`);
  provOf.set(r.code.slice(0, 2), key);
}
const MUNICIPAL = new Set(['11', '12', '31', '50']);
const prefOf = new Map();
for (const r of mca.filter((x) => x.code.endsWith('00') && !x.code.endsWith('0000'))) {
  const prov = provOf.get(r.code.slice(0, 2));
  const short = prefShort(r.name);
  if (!(short in CITY_TABLE[prov])) throw new Error(`地级单位「${r.name}」（${r.code}）在 CITY_TABLE 的「${prov}」里找不到「${short}」`);
  prefOf.set(r.code.slice(0, 4), short);
}
const placeOf = (code) => {
  const p2 = code.slice(0, 2);
  const prov = provOf.get(p2);
  if (!prov) throw new Error(`区划代码 ${code} 的省不认识`);
  if (MUNICIPAL.has(p2)) return { prov, pref: prov };
  if (code.slice(2, 4) === '90') return { prov, pref: '' };
  const pref = prefOf.get(code.slice(0, 4));
  if (!pref) throw new Error(`区划代码 ${code} 的地级单位不在民政部的表里`);
  return { prov, pref };
};

/* ---------------- Wikidata ---------------- */
const wd = new Map(); // 代码 → [{ lon, lat, zh }]
for (const line of readFileSync(opt.wikidata, 'utf8').split('\n').slice(1)) {
  const m = /^([^,]*),(\d\d \d\d \d\d),Point\(([-\d.]+) ([-\d.]+)\),(.*)$/.exec(line.trim());
  if (!m) continue;
  const code = m[2].replace(/ /g, '');
  if (!wd.has(code)) wd.set(code, []);
  wd.get(code).push({ lon: +m[3], lat: +m[4], zh: m[5] });
}
/* 同一个代码有几条时：先取中文名和民政部一致的，再取第一条；几条的经度差超过 NEAR 就记下来 */
const wdOf = (c) => {
  const list = wd.get(c.code) || [];
  if (!list.length) return null;
  const named = list.filter((x) => x.zh === c.name);
  const pick = named[0] || list[0];
  const spread = Math.max(...list.map((x) => x.lon)) - Math.min(...list.map((x) => x.lon));
  return { lon: pick.lon, lat: pick.lat, n: list.length, spread };
};

/* ---------------- GeoNames ---------------- */
const gn = readFileSync(opt.geonames, 'utf8').split('\n').filter(Boolean).map((l) => l.split('\t'));
const a1OfProv = new Map(); // 省代码 → GeoNames 的 admin1
for (const r of gn.filter((x) => x[6] === 'A' && x[7] === 'ADM1')) {
  const zh = r[3].split(',').filter(cjk);
  for (const p of mca.filter((m) => m.code.endsWith('0000'))) if (zh.includes(p.name)) a1OfProv.set(p.code.slice(0, 2), r[10]);
}
const adm3Idx = new Map(); // admin1|中文名 → ADM3 记录
for (const r of gn.filter((x) => x[6] === 'A' && x[7] === 'ADM3')) {
  for (const n of new Set(r[3].split(',').filter(cjk))) {
    const k = r[10] + '|' + n;
    if (!adm3Idx.has(k)) adm3Idx.set(k, []);
    adm3Idx.get(k).push(r);
  }
}
const pplIdx = new Map(); // 中文名 → 居民点记录
const seats = [];         // 驻地类居民点（PPLC / PPLA*），核对时按距离找最近的
for (const r of gn) {
  if (r[6] !== 'P') continue;
  const names = r[3].split(',').filter(cjk);
  if (/^PPLA|^PPLC/.test(r[7])) seats.push({ lon: +r[5], lat: +r[4], a1: r[10], name: r[1], zh: names.slice(0, 3).join('/'), code: r[7] });
  for (const n of new Set(names)) {
    if (!pplIdx.has(n)) pplIdx.set(n, []);
    pplIdx.get(n).push(r);
  }
}
const rank = (r) => (/^PPLA|^PPLC/.test(r[7]) ? 1e9 : 0) + (+r[14] || 0);
/* 驻地：同一地级代码（直辖市按省）里，中文名是县名 / 简称 / 简称 + 镇市县 的居民点；先看驻地类，再看人口 */
const seatOf = (c) => {
  const a1 = a1OfProv.get(c.code.slice(0, 2));
  const p4 = c.code.slice(0, 4);
  const stem = stemOf(c.name);
  const cands = [];
  for (const n of new Set([c.name, stem, stem + '镇', stem + '市', stem + '县'])) {
    for (const r of (pplIdx.get(n) || [])) {
      if (r[10] !== a1) continue;
      if (!MUNICIPAL.has(c.code.slice(0, 2)) && r[11] !== p4) continue;
      cands.push(r);
    }
  }
  if (!cands.length) return null;
  cands.sort((x, y) => rank(y) - rank(x));
  return +cands[0][5];
};
/* 区划中心点：同省同名的 ADM3，同一地级代码的优先；有重名分不清就不用 */
const centOf = (c) => {
  const a1 = a1OfProv.get(c.code.slice(0, 2));
  const stem = stemOf(c.name);
  for (const n of [c.name, stem, stem + '县', stem + '市', stem + '区']) {
    let cands = adm3Idx.get(a1 + '|' + n) || [];
    const same = cands.filter((r) => r[11] === c.code.slice(0, 4));
    if (same.length) cands = same;
    if (cands.length === 1) return +cands[0][5];
    if (cands.length > 1) return null;
  }
  return null;
};
const nearestSeat = (a1, lon, lat) => {
  let best = null, bestD = Infinity;
  for (const s of seats) {
    if (s.a1 !== a1) continue;
    const d = Math.hypot(s.lon - lon, s.lat - lat);
    if (d < bestD) { bestD = d; best = s; }
  }
  return best ? `${best.zh || best.name}(${best.code} ${best.lon.toFixed(2)}, 距 ${bestD.toFixed(2)}°)` : '—';
};

/* ---------------- 逐条比对 ---------------- */
const near = (a, b) => a != null && b != null && Math.abs(a - b) <= NEAR;
const f2 = (v) => (v == null ? '—' : v.toFixed(2));
const round1 = (v) => Math.round(v * 10) / 10;
const stat = { total: 0, agree: 0, minor: 0, alone: 0, fixed: 0, reviewed: 0, skipped: 0 };
const problems = [];
const report = [];
const out = []; // { code, name, prov, pref, lon }
const usedFix = new Set(), usedReviewed = new Set();

for (const c of counties) {
  stat.total++;
  const { prov, pref } = placeOf(c.code);
  /* 省直辖的县级单位，CITY_TABLE 里已经有的（仙桃、石河子…）不重复收 */
  if (pref === '' && stemOf(c.name) in CITY_TABLE[prov]) { stat.skipped++; report.push(`${c.code} ${c.name} 已在 CITY_TABLE（${prov}），不收`); continue; }
  const w = wdOf(c);
  if (!w) { problems.push(`${c.code} ${c.name}：Wikidata 里没有这个代码的坐标`); continue; }
  const seat = seatOf(c), cent = centOf(c);
  const others = [seat, cent].filter((v) => v != null);
  const minDiff = others.length ? Math.min(...others.map((v) => Math.abs(v - w.lon))) : null;
  const base = prov === pref || pref === '' ? null : CITY_TABLE[prov][pref];
  const flags = [];
  if (minDiff != null && minDiff > GROSS) flags.push(`和 GeoNames 差 ${minDiff.toFixed(2)}°`);
  if (near(seat, cent) && !near(w.lon, seat) && !near(w.lon, cent)) flags.push('GeoNames 的驻地和中心点一致，都和 Wikidata 不同');
  if (w.n > 1 && w.spread > NEAR) flags.push(`Wikidata 同一代码有 ${w.n} 条，经度相差 ${w.spread.toFixed(2)}°`);
  if (!others.length) flags.push('GeoNames 里没有能按名字对上的记录');
  let lon = w.lon;
  let how = '';
  if (FIX[c.code]) { lon = FIX[c.code][0]; how = 'fix'; usedFix.add(c.code); stat.fixed++; }
  if (base != null && Math.abs(lon - base) > FAR) flags.push(`离所属的${pref}（${base}）${Math.abs(lon - base).toFixed(1)}°`);
  if (!how) {
    if (flags.length) {
      if (REVIEWED[c.code]) { how = 'reviewed'; usedReviewed.add(c.code); stat.reviewed++; if (!others.length) stat.alone++; }
      else problems.push(`${c.code} ${c.name}（${prov}${pref}）：${flags.join('；')}。wd=${f2(w.lon)},${f2(w.lat)} 驻地=${f2(seat)} 中心点=${f2(cent)} 最近的驻地=${nearestSeat(a1OfProv.get(c.code.slice(0, 2)), w.lon, w.lat)}`);
    } else if (near(w.lon, seat) || near(w.lon, cent)) { how = 'agree'; stat.agree++; }
    else { how = 'minor'; stat.minor++; }
  }
  if (!(lon >= 60 && lon <= 140)) problems.push(`${c.code} ${c.name}：经度 ${lon} 不在 60–140`);
  report.push(`${c.code} ${c.name} ${prov}/${pref || '(省直辖)'} → ${round1(lon).toFixed(1)} [${how || '待看'}] wd=${f2(w.lon)} 驻地=${f2(seat)} 中心点=${f2(cent)}${flags.length ? ' ⚑ ' + flags.join('；') : ''}`);
  out.push({ code: c.code, name: c.name, prov, pref, lon: round1(lon) });
}
for (const code of Object.keys(FIX)) if (!usedFix.has(code)) problems.push(`FIX 里的 ${code} 不在民政部的表里（或已被跳过）`);
for (const code of Object.keys(REVIEWED)) if (!usedReviewed.has(code)) problems.push(`REVIEWED 里的 ${code} 已经不需要看了（或同时在 FIX 里），删掉它`);

/* 同一地级单位里不能重名（对象键会互相覆盖） */
const seen = new Set();
for (const r of out) {
  const k = `${r.prov}/${r.pref}/${r.name}`;
  if (seen.has(k)) problems.push(`${k} 重名`);
  seen.add(k);
}

console.log(`民政部县级单位 ${stat.total} 个；收 ${out.length} 个，${stat.skipped} 个已在 CITY_TABLE`);
console.log(`核对通过 ${stat.agree}；小分歧（≤ ${GROSS}°，按 Wikidata）${stat.minor}；看过保留 ${stat.reviewed}（其中 ${stat.alone} 个没有第二个来源）；改用别的值 ${stat.fixed}`);
if (opt.report) writeFileSync(opt.report, report.join('\n') + '\n');
if (problems.length) {
  console.error(`\n有 ${problems.length} 条要处理：`);
  for (const p of problems) console.error('  ' + p);
  process.exit(1);
}

/* ---------------- 写文件 ---------------- */
const q = (s) => `'${s}'`;
const lines = [];
lines.push('/* 19-counties：县级单位（县、县级市、市辖区、旗、自治县、林区、特区）→ 东经，0.1°。');
lines.push(' * 由 scripts/build-county-table.mjs 生成，不要手改；要改值，改脚本里的 FIX 再重新生成。');
lines.push(` * 名单和隶属关系：民政部《2023年中华人民共和国县以上行政区划代码》，${stat.total} 个县级单位；`);
lines.push(` *   其中 ${stat.skipped} 个省直辖的县级单位已经在 20-util 的 CITY_TABLE 里，这里不重复，实收 ${out.length} 个。`);
lines.push(' * 经度：Wikidata（CC0）里同一个区划代码的坐标，用 GeoNames（CC BY 4.0）的驻地和区划中心点核对；');
lines.push(` *   核对通过 ${stat.agree}，小分歧（不超过 ${GROSS}°，按 Wikidata）${stat.minor}，逐条看过后保留 ${stat.reviewed}`);
lines.push(` *   （其中 ${stat.alone} 个在 GeoNames 里对不上名字，没有第二个来源），改用驻地的值 ${stat.fixed}。见 THIRD_PARTY_NOTICES.md 第 6、7 节。`);
lines.push(" * 结构：省 → 地级单位（CITY_TABLE 里的名字；直辖市是它自己；'' 是省直辖的县级单位）→ 县级全称 → 东经。");
lines.push(' * 港澳台没有收县级。 */');
lines.push('const COUNTY_TABLE = {');
/* 省、地级单位按 CITY_TABLE 里的顺序（省直辖的 '' 放最后），县级按区划代码 */
const provs = PROVINCES.filter((p) => out.some((r) => r.prov === p));
provs.forEach((prov, pi) => {
  lines.push(`  ${q(prov)}: {`);
  const prefs = Object.keys(CITY_TABLE[prov]).concat('').filter((f) => out.some((r) => r.prov === prov && r.pref === f));
  prefs.forEach((pref, fi) => {
    const items = out.filter((r) => r.prov === prov && r.pref === pref).map((r) => `${q(r.name)}: ${r.lon.toFixed(1)}`);
    lines.push(`    ${q(pref)}: { ${items.join(', ')} }${fi < prefs.length - 1 ? ',' : ''}`);
  });
  lines.push(`  }${pi < provs.length - 1 ? ',' : ''}`);
});
lines.push('};');
const text = lines.join('\n') + '\n';
if (opt.write) {
  writeFileSync(OUT, text);
  console.log(`写出 src/ui/19-counties.js（${(Buffer.byteLength(text) / 1024).toFixed(1)} KB，${out.length} 个县级单位）`);
} else {
  console.log(`没有写文件（加 --write 才写）；会写 ${(Buffer.byteLength(text) / 1024).toFixed(1)} KB`);
}
