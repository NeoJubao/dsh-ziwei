/**
 * verify/ui-v6-storage.mjs — v6 小工具与本机存储（T3a）
 *
 * 由 verify/ui-v6.mjs 调用（不单独运行）。覆盖：
 *   - v5 的 ZWUi 断言表（verify/verify.mjs 第 626–756 行，去掉 revealDelta）在 v6 的 window.ZWUi 上通过；v5 城市表逐城一致
 *   - readingKeyOf / readingInput、DEFAULT_FORM
 *   - 存储层 ZWUi.createStorageApi(storage)：v5 形状的记录原样可读、v1 迁移只做一次、上限、running → 可继续的 error、
 *     setItem / getItem 抛错不外抛、写出去的记录结构、表单 formV133 迁移、偏好、旧 API Key 清理、清除本机记录
 *   - 命盘库：增 / 改名 / 改生辰 / 删 / 撤销 / openedAt / 最近 N 张
 *   - 一次性导入（spec §3.7）：只增不改、只做一次、记录仍能按 key 读到
 *   - 默认实例 ZWUi.localStore 懒绑定 window.localStorage，拿不到时不抛错
 * 期望值都是字面量或来自 verify/fixtures/storage-v5.json，不用被测代码重算。
 */
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { loadBundle, makeCtx, memoryStorage } from './client-harness.mjs';

const GOLDEN = {
  name: '', calendar: 'solar', year: 1992, month: 5, day: 3, isLeap: false, hour: 9, minute: 30, gender: 'male',
  longitude: '105.97', city: '', place: '', occupation: '',
  settings: { yearDivide: 'normal', monthDivide: 'exact', dayDivide: 'current', fixLeap: true }
};
const GOLDEN_KEY = 'solar|1992|5|3|0|9|30|male|105.97|normal,exact,current,1';
const DEFAULT_KEY = 'solar|1990|6|15|0|15|30|male||normal,exact,current,1';
/* 旧版 9 段 key 的那条记录，在 v2 里对应的 key（默认口径） */
const V1_AS_V2_KEY = 'solar|1992|5|3|0|9|30|male||normal,exact,current,1';
const V5_INPUT_FIELDS = 'name,calendar,year,month,day,isLeap,hour,minute,gender,longitude,city,place,occupation,settings';
const RECORD_FIELDS = 'thread,report,studioTab,name,updatedAt';

const json = (x) => JSON.stringify(x);
const clone = (x) => JSON.parse(JSON.stringify(x));

/** fixture 的 storage 段 → 内存版 localStorage（对象值 JSON.stringify，字符串原样） */
function fixtureStorage(fx) {
  const init = {};
  for (const [k, v] of Object.entries(fx.storage)) init[k] = typeof v === 'string' ? v : JSON.stringify(v);
  return memoryStorage(init);
}

/** setItem 一律抛错（隐私模式 / 配额满）的 storage */
function throwingSetStorage(initial) {
  const m = memoryStorage(initial);
  return Object.assign(Object.create(null), {
    getItem: m.getItem, removeItem: m.removeItem, dump: m.dump,
    setItem: () => { throw new Error('QuotaExceededError'); }
  });
}

/** 值超过 limit 个字符就抛错的 storage（模拟配额） */
function quotaStorage(limit, initial) {
  const m = memoryStorage(initial);
  return Object.assign(Object.create(null), {
    getItem: m.getItem, removeItem: m.removeItem, dump: m.dump,
    setItem: (k, v) => { if (String(v).length > limit) throw new Error('QuotaExceededError'); m.setItem(k, v); }
  });
}

/** 一个可控的时钟 */
function clock(start) {
  let t = start;
  const now = () => t;
  now.set = (v) => { t = v; };
  now.tick = (d = 1) => { t += d; return t; };
  return now;
}

/** 装载 v6 bundle、factory()、apply()，返回 { loaded, ui, err } */
function boot(client, beforeApply) {
  const loaded = loadBundle(client);
  if (loaded.error) return { loaded, ui: null, err: loaded.error };
  try {
    const plugin = loaded.materialize();
    if (beforeApply) beforeApply(loaded);
    plugin.apply(makeCtx().ctx);
  } catch (e) {
    return { loaded, ui: loaded.win.ZWUi || null, err: e };
  }
  return { loaded, ui: loaded.win.ZWUi || null, err: null };
}

export default async function storageChecks(t) {
  const { ok, section } = t;
  /** 断言：fn 返回 true，或 [条件, 详情]；抛错算失败 */
  const check = (name, fn) => {
    let r;
    try { r = fn(); } catch (e) { ok(name, false, 'threw: ' + String((e && e.message) || e)); return; }
    if (Array.isArray(r)) ok(name, r[0] === true, r[1] === undefined ? '' : String(r[1]));
    else ok(name, r === true, r === false ? '' : String(r));
  };

  const fx = JSON.parse(readFileSync(join(t.root, 'verify', 'fixtures', 'storage-v5.json'), 'utf8'));
  const client = t.client || '';
  const { loaded, ui: maybeUi, err: bootErr } = t.client ? boot(client) : { loaded: null, ui: null, err: new Error('没有 v6 bundle') };
  const ui = maybeUi || {};

  /* ---------------------------------------------------------------- */
  section('v6 小工具：v5 的 ZWUi 断言表');
  check('v6 bundle 装载、apply() 后有 window.ZWUi', () => [!bootErr && !!maybeUi, bootErr && bootErr.message]);

  check('报告续写收尾：续写前正文 + 本轮正文，不重复拼接',
    () => ui.mergeReportText({ cont: true, base: '第一部分。', accumulated: '第一部分。第二部分。', done: '第二部分。' }) === '第一部分。第二部分。');
  check('报告首次生成收尾：以 done 全文为准',
    () => ui.mergeReportText({ cont: false, base: '', accumulated: '半截', done: '完整全文' }) === '完整全文');
  check('报告首次生成收尾：done 为空时保留已累计正文',
    () => ui.mergeReportText({ cont: false, base: '', accumulated: '已写部分', done: '' }) === '已写部分');

  check('对话流式中气泡累加增量（不是只显示最后一段）', () => {
    let th = [{ role: 'user', content: '问' }];
    th = ui.applyAssistantText(th, '第一句。', 'new');
    th = ui.applyAssistantText(th, '第二句。', 'append');
    return [th.length === 2 && th[1].role === 'assistant' && th[1].content === '第一句。第二句。', json(th)];
  });
  check('对话收到 done 时用本轮全文替换本轮气泡', () => {
    let th = [{ role: 'user', content: '问' }, { role: 'assistant', content: '第一句。第二句。' }];
    th = ui.applyAssistantText(th, '第一句。第二句。第三句。', 'replace');
    return [th.length === 2 && th[1].content === '第一句。第二句。第三句。', json(th)];
  });
  check('新一轮回答另起气泡，不接在上一轮回答后面', () => {
    const fresh = ui.applyAssistantText([{ role: 'assistant', content: '上一轮回答' }], '新回答', 'new');
    return [fresh.length === 2 && fresh[0].content === '上一轮回答' && fresh[1].content === '新回答', json(fresh)];
  });

  check('三方四正索引：0 → 对宫 6、三合 4/8；10 → 对宫 4、三合 2/6', () => {
    const r0 = ui.relatedPalaces(0), r10 = ui.relatedPalaces(10);
    return [r0.opp === 6 && r0.tri[0] === 4 && r0.tri[1] === 8 && r10.opp === 4 && r10.tri[0] === 2 && r10.tri[1] === 6, json([r0, r10])];
  });
  check('revealDelta 是 v5 旧布局专属，v6 不再提供', () => ui.revealDelta === undefined);

  {
    const snap = { name: '甲', calendar: 'solar', year: 1992, month: 5, day: 3, isLeap: false, hour: 9, minute: 30, gender: 'male', longitude: '105.97', place: '', occupation: '',
      settings: { yearDivide: 'normal', monthDivide: 'exact', dayDivide: 'current', fixLeap: true } };
    const formSame = Object.assign({}, snap, { year: '1992', month: '5', day: '3', hour: '9', minute: '30', name: '乙', place: '成都', occupation: '设计' });
    check('生辰一致判断：只改称呼/籍贯/职业、数字以字符串出现，仍算同一张盘', () => ui.sameBirthInput(formSame, snap) === true);
    check('生辰一致判断：改了出生时辰就不是同一张盘', () => ui.sameBirthInput(Object.assign({}, formSame, { hour: '10' }), snap) === false);
    check('生辰一致判断：改了晚子时口径就不是同一张盘',
      () => ui.sameBirthInput(Object.assign({}, formSame, { settings: Object.assign({}, snap.settings, { dayDivide: 'forward' }) }), snap) === false);
    check('生辰一致判断：缺一边就不是同一张盘', () => ui.sameBirthInput(null, snap) === false);
  }

  {
    const P = (x) => ui.parseBirthplace(x);
    check('出生城市：北京 → 东经 116.4', () => [P('北京').kind === 'city' && P('北京').city === '北京' && P('北京').lon === 116.4, json(P('北京'))]);
    check('出生城市：「北京市」去掉市字也能认', () => P('北京市').city === '北京');
    check('出生城市：「四川成都」取包含的城市 → 成都 104.1', () => [P('四川成都').city === '成都' && P('四川成都').lon === 104.1, json(P('四川成都'))]);
    check('出生城市：「吉林长春」省名与城市同名时取后面的城市 → 长春', () => [P('吉林长春').city === '长春', json(P('吉林长春'))]);
    check('出生城市：直接填经度 116.4 / 东经105.97°',
      () => [P('116.4').kind === 'number' && P('116.4').lon === 116.4 && P('东经105.97°').lon === 105.97, json(P('东经105.97°'))]);
    check('出生城市：查不到 → unknown 且不给经度', () => P('火星基地').kind === 'unknown' && P('火星基地').lon === null);
    check('出生城市：空 → empty（按钟表时间排盘）', () => P('  ').kind === 'empty' && P('  ').lon === null);
    check('出生城市：越界数字不当经度', () => P('400').kind === 'unknown');
    check('出生城市：表的两端（喀什 76.0、台北 121.6、拉萨 91.1）',
      () => [P('喀什').lon === 76 && P('台北').lon === 121.6 && P('拉萨').lon === 91.1, json([P('喀什'), P('台北'), P('拉萨')])]);
    /* 和 v5 的城市表逐城对照：94 个城市一个不少、经度一致（v5 的表在删掉 src/ui-pro.js 之前导出成了 fixture） */
    {
      const cities = JSON.parse(readFileSync(join(t.root, 'verify', 'fixtures', 'cities-v5.json'), 'utf8')).cities;
      check('出生城市：v5 城市表 94 城逐城一致（城市名 → 同一经度）', () => {
        const bad = cities.filter(([name, lon]) => { const r = P(name); return r.kind !== 'city' || r.city !== name || r.lon !== lon; });
        return [cities.length === 94 && bad.length === 0, `v5 表 ${cities.length} 城；不一致：${bad.map((c) => c[0]).join(',')}`];
      });
    }

    /* 2026-11-24：表扩到全部地级单位，按省分组（spec 2026-11-24_solar-time-option §3.4）。
       经度的期望值是 GeoNames 驻地记录四舍五入到 0.1° 的字面量，不用被测代码重算。 */
    const got = (x) => { const r = P(x) || {}; return [r.kind, r.city, r.province, r.lon]; };
    const same = (a, b) => [json(a) === json(b), `got ${json(a)} want ${json(b)}`];
    check('出生城市：新增的地级市能认（泸州 105.4、自贡 104.8、内江 105.1）',
      () => same([got('泸州'), got('自贡'), got('内江')],
        [['city', '泸州', '四川', 105.4], ['city', '自贡', '四川', 104.8], ['city', '内江', '四川', 105.1]]));
    check('出生城市：自治州、盟、地区用简称（凉山 102.3、延边 129.5、锡林郭勒 116.1、阿里 80.1）',
      () => same([got('凉山'), got('延边'), got('锡林郭勒'), got('阿里')],
        [['city', '凉山', '四川', 102.3], ['city', '延边', '吉林', 129.5], ['city', '锡林郭勒', '内蒙古', 116.1], ['city', '阿里', '西藏', 80.1]]));
    check('出生城市：带着省写 → 省里的那个城市（四川泸州、四川省内江市、新疆维吾尔自治区伊犁）',
      () => same([got('四川泸州'), got('四川省内江市'), got('新疆维吾尔自治区伊犁')],
        [['city', '泸州', '四川', 105.4], ['city', '内江', '四川', 105.1], ['city', '伊犁', '新疆', 81.3]]));
    check('出生城市：只写省名 → province，带这个省的城市，不给经度', () => {
      const r = P('四川') || {};
      return [r.kind === 'province' && r.province === '四川' && r.lon === null && r.city === null &&
        Array.isArray(r.cities) && r.cities.length === 21 && r.cities[0] === '成都' && r.cities.includes('内江'), json(r)];
    });
    check('出生城市：「海南」是省，不是青海的海南州；「青海海南」才是海南州 100.6',
      () => same([got('海南'), got('青海海南')], [['province', null, '海南', null], ['city', '海南', '青海', 100.6]]));
    check('出生城市：「吉林省」是省；「吉林」「吉林市」「吉林省吉林市」是吉林市 126.6',
      () => same([got('吉林省'), got('吉林'), got('吉林市'), got('吉林省吉林市')],
        [['province', null, '吉林', null], ['city', '吉林', '吉林', 126.6], ['city', '吉林', '吉林', 126.6], ['city', '吉林', '吉林', 126.6]]));
    /* 2026-12-08 起「北京朝阳」是北京朝阳区（spec 2026-12-08_novice-feedback §4.1）；本意没变：不认成辽宁的朝阳市 */
    check('出生城市：「北京朝阳」是北京的朝阳区，不是辽宁的朝阳；「辽宁朝阳」是朝阳 120.5',
      () => same([got('北京朝阳'), got('辽宁朝阳')], [['city', '北京朝阳区', '北京', 116.4], ['city', '朝阳', '辽宁', 120.5]]));
    check('出生城市：直辖市、港澳只写名字就是它（重庆 106.5、香港 114.2）',
      () => same([got('重庆'), got('重庆市'), got('香港')], [['city', '重庆', '重庆', 106.5], ['city', '重庆', '重庆', 106.5], ['city', '香港', '香港', 114.2]]));
    check('出生城市：省写错了不借用别省的城市（「四川长春」→ 省）', () => same(got('四川长春'), ['province', null, '四川', null]));
    check('出生城市：句子里只提到省 → 省（「老家在云南」）', () => same(got('老家在云南'), ['province', null, '云南', null]));
    check('出生城市：按名字匹配错过的三处用的是市区的值（本溪 123.8、潜江 112.9、天门 113.2）',
      () => same([P('本溪').lon, P('潜江').lon, P('天门').lon], [123.8, 112.9, 113.2]));
    check('出生城市：各地抽查（鄂尔多斯 109.8、齐齐哈尔 124.0、湘西 109.7、黔东南 108.0、日喀则 88.9、三沙 112.3、石河子 86.0、高雄 120.3）',
      () => same(['鄂尔多斯', '齐齐哈尔', '湘西', '黔东南', '日喀则', '三沙', '石河子', '高雄'].map((n) => P(n).lon),
        [109.8, 124, 109.7, 108, 88.9, 112.3, 86, 120.3]));
    check('出生城市：34 个省级分组共 356 城，名字不重复，带着省都能认回自己', () => {
      const PROVS = ['北京', '天津', '上海', '重庆', '河北', '山西', '内蒙古', '辽宁', '吉林', '黑龙江', '江苏', '浙江', '安徽', '福建', '江西',
        '山东', '河南', '湖北', '湖南', '广东', '广西', '海南', '四川', '贵州', '云南', '西藏', '陕西', '甘肃', '青海', '宁夏', '新疆', '香港', '澳门', '台湾'];
      const all = [];
      const bad = [];
      for (const p of PROVS) {
        /* 「X省」一定落到省（直辖市、港澳只有一个城市，直接是它） */
        const r = P(p + '省') || {};
        const names = r.kind === 'province' ? r.cities : (r.kind === 'city' ? [r.city] : []);
        if (!names.length) bad.push(p);
        for (const c of names) {
          all.push(c);
          const back = P(p + c) || {};
          if (back.kind !== 'city' || back.city !== c || back.province !== p || !(back.lon >= 60 && back.lon <= 140)) bad.push(p + c);
        }
      }
      return [PROVS.length === 34 && all.length === 356 && new Set(all).size === 356 && bad.length === 0,
        `共 ${all.length} 城，去重后 ${new Set(all).size}；有问题：${bad.slice(0, 12).join(',')}`];
    });

    /* 2026-12-08：县级（spec 2026-12-08_novice-feedback §3.4）。经度是 19-counties 表里的字面量，名字是 spec 里定的显示名。 */
    const gotC = (x) => { const r = P(x) || {}; return [r.kind, r.city, r.province, r.prefecture, r.level, r.lon]; };
    const LEIYANG = ['city', '耒阳', '湖南', '衡阳', 'county', 112.8];
    check('县级：全称和简称都认（耒阳市、耒阳 → 耒阳 112.8，湖南衡阳）', () => same([gotC('耒阳市'), gotC('耒阳')], [LEIYANG, LEIYANG]));
    check('县级：带省、带市的写法都认（湖南耒阳、衡阳耒阳、湖南省衡阳市耒阳市、衡阳市耒阳市）',
      () => same([gotC('湖南耒阳'), gotC('衡阳耒阳'), gotC('湖南省衡阳市耒阳市'), gotC('衡阳市耒阳市')], [LEIYANG, LEIYANG, LEIYANG, LEIYANG]));
    check('县级：义乌 120.1（浙江金华）、昆山市 121.0（江苏苏州）',
      () => same([gotC('义乌'), gotC('昆山市')], [['city', '义乌', '浙江', '金华', 'county', 120.1], ['city', '昆山', '江苏', '苏州', 'county', 121]]));
    check('县级：简称和地级单位同名时按地级（衡阳 112.6，不带 level）；「衡阳县」才是县 112.4',
      () => same([gotC('衡阳'), gotC('衡阳市'), gotC('衡阳县')],
        [['city', '衡阳', '湖南', undefined, undefined, 112.6], ['city', '衡阳', '湖南', undefined, undefined, 112.6], ['city', '衡阳县', '湖南', '衡阳', 'county', 112.4]]));
    check('县级：剩一个字的简称不认（沛 → 查不到；沛县 116.9）',
      () => same([P('沛').kind, gotC('沛县')], ['unknown', ['city', '沛县', '江苏', '徐州', 'county', 116.9]]));
    check('县级：重名 → ambiguous，不给经度，候选是南京、徐州、福州、开封的鼓楼区', () => {
      const r = P('鼓楼区') || {};
      return same([r.kind, r.lon, r.city, (r.options || []).map((o) => [o.label, o.value, o.lon])],
        ['ambiguous', null, null, [['南京鼓楼区', '南京鼓楼区', 118.8], ['徐州鼓楼区', '徐州鼓楼区', 117.2], ['福州鼓楼区', '福州鼓楼区', 119.3], ['开封鼓楼区', '开封鼓楼区', 114.3]]]);
    });
    check('县级：重名的候选交回去就是那一个（南京鼓楼区 118.8，江苏南京）',
      () => same(gotC('南京鼓楼区'), ['city', '南京鼓楼区', '江苏', '南京', 'county', 118.8]));
    check('县级：只带省、省里还有两个同名的 → 仍然 ambiguous（江苏鼓楼区 → 南京、徐州）；省里只有一个就确定（福建鼓楼区）', () => {
      const r = P('江苏鼓楼区') || {};
      return same([r.kind, (r.options || []).map((o) => o.label), gotC('福建鼓楼区')],
        ['ambiguous', ['南京鼓楼区', '徐州鼓楼区'], ['city', '福州鼓楼区', '福建', '福州', 'county', 119.3]]);
    });
    check('县级：朝阳 —— 只写「朝阳」是辽宁朝阳市；长春朝阳、吉林朝阳是长春朝阳区 125.3；「朝阳区」重名；「朝阳县」是辽宁朝阳的县 120.4', () => {
      const cc = ['city', '长春朝阳区', '吉林', '长春', 'county', 125.3];
      const r = P('朝阳区') || {};
      return same([gotC('朝阳'), gotC('长春朝阳'), gotC('吉林朝阳'), r.kind, (r.options || []).map((o) => o.label), gotC('朝阳县'), gotC('北京朝阳区')],
        [['city', '朝阳', '辽宁', undefined, undefined, 120.5], cc, cc, 'ambiguous', ['北京朝阳区', '长春朝阳区'],
          ['city', '朝阳县', '辽宁', '朝阳', 'county', 120.4], ['city', '北京朝阳区', '北京', '北京', 'county', 116.4]]);
    });
    check('县级：显示名 —— 县级市去掉「市」，县用全称，区带上地级单位（衡阳珠晖区、成都武侯区）',
      () => same([P('耒阳市').city, P('衡阳县').city, P('珠晖区').city, P('成都市武侯区').city], ['耒阳', '衡阳县', '衡阳珠晖区', '成都武侯区']));
    check('县级：直辖市的区县（重庆万州 108.5、上海浦东 / 浦东新区 121.5）', () => {
      const pd = ['city', '上海浦东新区', '上海', '上海', 'county', 121.5];
      return same([gotC('重庆万州'), gotC('万州区'), gotC('上海浦东'), gotC('浦东新区')],
        [['city', '重庆万州区', '重庆', '重庆', 'county', 108.5], ['city', '重庆万州区', '重庆', '重庆', 'county', 108.5], pd, pd]);
    });
    check('县级：省直辖的县级单位没有地级（陵水 110.0、海南陵水、阿拉尔 81.3）', () => {
      const ls = ['city', '陵水黎族自治县', '海南', null, 'county', 110];
      return same([gotC('陵水'), gotC('海南陵水'), gotC('阿拉尔')], [ls, ls, ['city', '阿拉尔', '新疆', null, 'county', 81.3]]);
    });
    check('县级：自治县、自治旗的简称（长阳 111.2、莫力达瓦 124.5、鄂伦春 123.7、塔什库尔干 75.2）',
      () => same([P('长阳').lon, P('莫力达瓦').lon, P('鄂伦春').lon, P('塔什库尔干').lon, P('长阳').city, P('鄂伦春').city],
        [111.2, 124.5, 123.7, 75.2, '长阳土家族自治县', '鄂伦春自治旗']));
    check('县级：和省重名的简称不抢省（河南、海南、河北仍是省）；写全称才是县（河北区 → 天津河北区 117.2，河南蒙古族自治县 101.6，海南区 → 乌海海南区 106.9）',
      () => same([got('河南'), got('海南'), got('河北'), gotC('河北区'), gotC('河南蒙古族自治县'), gotC('海南区')],
        [['province', null, '河南', null], ['province', null, '海南', null], ['province', null, '河北', null],
          ['city', '天津河北区', '天津', '天津', 'county', 117.2], ['city', '河南蒙古族自治县', '青海', '黄南', 'county', 101.6],
          ['city', '乌海海南区', '内蒙古', '乌海', 'county', 106.9]]));
    check('县级：地级名字里的一截不算县（连云港 119.2 不是连云区，防城港、乌鲁木齐、喀什照旧）',
      () => same([got('连云港'), P('防城港').city, P('乌鲁木齐').city, got('喀什')], [['city', '连云港', '江苏', 119.2], '防城港', '乌鲁木齐', ['city', '喀什', '新疆', 76]]));
    check('县级：「X市」正好是州、地区下面的县级市时按县级市（大理市 100.3、喀什市 76.0），显示名带「市」以免和州重名',
      () => same([gotC('大理市'), gotC('喀什市'), got('大理')],
        [['city', '大理市', '云南', '大理', 'county', 100.3], ['city', '喀什市', '新疆', '喀什', 'county', 76], ['city', '大理', '云南', 100.2]]));
    check('县级：市和后面的县对得上 → 县（西安长安 108.9、成都市武侯区 104.0）；对不上 → 按市（东莞长安 → 东莞）；只写「长安」→ 重名', () => {
      const r = P('长安') || {};
      return same([gotC('西安长安'), gotC('成都市武侯区'), got('东莞长安'), r.kind, (r.options || []).map((o) => o.label)],
        [['city', '西安长安区', '陕西', '西安', 'county', 108.9], ['city', '成都武侯区', '四川', '成都', 'county', 104], ['city', '东莞', '广东', 113.8],
          'ambiguous', ['石家庄长安区', '西安长安区']]);
    });
    check('县级：简称重名时显示名退回全称（东兴市 108.1；「东兴」是 ambiguous：东兴市、内江东兴区）', () => {
      const r = P('东兴') || {};
      return same([gotC('东兴市'), r.kind, (r.options || []).map((o) => o.label)],
        [['city', '东兴市', '广西', '防城港', 'county', 108.1], 'ambiguous', ['东兴市', '内江东兴区']]);
    });
    check('县级：省写错了不借用别省的县（湖南昆山 → 省）；句子里的县也认（老家在耒阳）',
      () => same([got('湖南昆山'), gotC('老家在耒阳')], [['province', null, '湖南', null], LEIYANG]));
    check('县级：2831 个县级单位，带着省和市写、只写显示名，都得到它自己', () => {
      const CT = ui.COUNTY_TABLE || {};
      let n = 0;
      const bad = [];
      for (const p of Object.keys(CT)) for (const f of Object.keys(CT[p])) for (const c of Object.keys(CT[p][f])) {
        n++;
        const want = json(['city', p, f || null, 'county', CT[p][f][c]]);
        const a = P(p + (f && f !== p ? f : '') + c) || {};
        const b = a.kind === 'city' ? (P(a.city) || {}) : {};
        const key = (r) => json([r.kind, r.province, r.prefecture, r.level, r.lon]);
        if (key(a) !== want) bad.push(p + f + c + ' → ' + key(a));
        else if (key(b) !== want || b.city !== a.city) bad.push(p + f + c + ' 的显示名「' + a.city + '」→ ' + key(b));
      }
      return [n === 2831 && bad.length === 0, `${n} 个；${bad.length} 个不对：${bad.slice(0, 8).join('；')}`];
    });

    /* 候选（citySuggest）：边打边给 */
    const S = (x, n) => (ui.citySuggest(x, n) || []).map((o) => o.label);
    check('候选：空输入、纯数字不给候选', () => same([ui.citySuggest('', 8), ui.citySuggest('  ', 8), ui.citySuggest('105.97', 8)], [[], [], []]));
    check('候选：完全相同的在前（地级先于县级），再是这个市下面的县、县级市，然后才是区',
      () => same(S('衡阳', 8), ['衡阳', '衡阳县', '衡南县', '衡山县', '衡东县', '祁东县', '耒阳', '常宁']));
    check('候选：以它开头的（耒 → 耒阳），带着说明（湖南衡阳）', () => {
      const r = ui.citySuggest('耒', 8) || [];
      return same(r.map((o) => [o.label, o.value, o.note]), [['耒阳', '耒阳', '湖南衡阳']]);
    });
    check('候选：重名的都列出来，名字带地级（鼓楼 → 四个鼓楼区）',
      () => same(S('鼓楼', 8), ['南京鼓楼区', '徐州鼓楼区', '福州鼓楼区', '开封鼓楼区']));
    check('候选：带省、带市缩小范围（湖南耒 → 耒阳；衡阳耒 → 耒阳；北京朝 → 北京朝阳区）',
      () => same([S('湖南耒', 8), S('衡阳耒', 8), S('北京朝', 8)], [['耒阳'], ['耒阳'], ['北京朝阳区']]));
    check('候选：只写省名 → 这个省的城市（湖南 → 长沙、株洲、湘潭、衡阳 …）；只有「市 / 县 / 区」这样的字不给',
      () => same([S('湖南', 4), S('湖南省', 4), S('新疆', 2), S('市', 8), S('县', 8), S('区', 8)],
        [['长沙', '株洲', '湘潭', '衡阳'], ['长沙', '株洲', '湘潭', '衡阳'], ['乌鲁木齐', '克拉玛依'], [], [], []]));
    check('候选：整段正好是一个县级全称时它排最前（河北区 → 天津河北区，不是河北省的区）',
      () => same([S('河北区', 8), S('海南区', 8), S('衡阳县', 3)[0]], [['天津河北区'], ['乌海海南区'], '衡阳县']));
    check('县级：区和所在的市同名时显示名不重复写（克拉玛依区）',
      () => same(gotC('克拉玛依区'), ['city', '克拉玛依区', '新疆', '克拉玛依', 'county', 84.9]));
    check('候选：最多给 limit 个；包含的排在开头的后面（阳 → 先是以「阳」开头的）', () => {
      const r = S('阳', 5);
      return [r.length === 5 && r[0] === '阳泉' && r[1] === '阳江', json(r)];
    });
    check('候选：每个候选的 value 交回 parseBirthplace 都是一个确定的地方，名字就是 label', () => {
      const bad = [];
      for (const q of ['衡阳', '耒', '鼓楼', '朝阳', '海南', '大理', '东兴', '城区', '吉林', '河', '长安', '市中', '阿拉', '陵水']) {
        for (const o of (ui.citySuggest(q, 12) || [])) {
          const r = P(o.value) || {};
          if (r.kind !== 'city' || r.city !== o.label || r.lon !== o.lon) bad.push(q + ' → ' + json(o) + ' 得到 ' + json([r.kind, r.city, r.lon]));
        }
      }
      return [bad.length === 0, bad.slice(0, 6).join('；')];
    });
  }

  check('不再有「专注看盘」（并入左栏开关）', () => !/toggleFocus/.test(client) && !/data-focus/.test(client) && !/focusOn/.test(client));
  check('设置里不再重复「显示杂曜」（时间栏开关是唯一入口）', () => !/t\('showAdjSet'\)/.test(client));
  check('命盘库不填名时自动命名：日期 + 时辰 + 性别',
    () => [ui.autoChartName({ name: '', year: 1990, month: 6, day: 15, gender: 'male' }, '申时') === '1990-06-15 申时 男',
      ui.autoChartName({ name: '', year: 1990, month: 6, day: 15, gender: 'male' }, '申时')]);
  check('命盘库不填名时有称呼就用称呼（去掉首尾空白）',
    () => ui.autoChartName({ name: ' 甲 ', year: 1992, month: 5, day: 3, gender: 'female' }, '巳时') === '甲');

  check('引用宫位文本含宫名、干支与本宫星曜（黄金用例的命宫）', () => {
    const ch = loaded.win.ZWCore.paipan({ date: '1992-05-03', time: '09:30', gender: 'male', longitude: 105.97 }).chart;
    const soul = ch.palaces[ch.soulIndex];
    const quoteText = ui.palaceQuoteText(soul, '空宫');
    const starNames = soul.major.concat(soul.minor).map((s) => s.name);
    return [quoteText.startsWith(soul.name + ' ' + soul.stem + soul.branch + ' · ') && starNames.length > 0 && starNames.every((n) => quoteText.includes(n)), quoteText];
  });
  check('引用空宫时写明空宫', () => {
    const s = ui.palaceQuoteText({ name: '迁移', stem: '庚', branch: '辰', major: [], minor: [] }, '空宫');
    return [s === '迁移 庚辰 · 空宫', s];
  });
  check('宫位标签：「宫名 干支」；没有宫位时为空串',
    () => ui.palaceLabel({ name: '命宫', stem: '甲', branch: '子' }) === '命宫 甲子' && ui.palaceLabel(null) === '');
  check('报告选段按钮坐标计入正文滚动量（滚过第一屏后仍贴着选区）', () => {
    const p = ui.pickPoint({ left: 340, top: 260 }, { left: 100, top: 200 }, 900, 0);
    return [p.x === 240 && p.y === 960, json(p)];
  });
  check('报告选段按钮坐标在容器左上角时保留最小边距', () => {
    const p = ui.pickPoint({ left: 110, top: 205 }, { left: 100, top: 200 }, 0, 0);
    return [p.x === 80 && p.y === 32, json(p)];
  });

  /* ---------------------------------------------------------------- */
  section('v6 小工具：命盘 key 与默认表单');
  check('readingKeyOf(黄金用例) 的字面值', () => [ui.readingKeyOf(GOLDEN) === GOLDEN_KEY, ui.readingKeyOf(GOLDEN)]);
  check('readingKeyOf：经度写成数字、日期写成字符串、带称呼 → 同一个 key',
    () => ui.readingKeyOf(Object.assign({}, GOLDEN, { longitude: 105.97, year: '1992', name: '甲' })) === GOLDEN_KEY);
  check('readingKeyOf：没有 settings 时按默认口径（normal,exact,current,1）',
    () => ui.readingKeyOf({ calendar: 'solar', year: 1990, month: 6, day: 15, hour: 15, minute: 30, gender: 'male', longitude: '' }) === DEFAULT_KEY);

  /* 2026-11-24：真太阳时校正是每张盘的口径（spec 2026-11-24_solar-time-option §3.1）。settings.trueSolar === false = 不校正。
     不校正的盘和「同生辰、没填城市」的盘是同一张盘，key 也相同；key 的格式不变。 */
  {
    const OFF = Object.assign({}, GOLDEN, { settings: Object.assign({}, GOLDEN.settings, { trueSolar: false }) });
    const ON = Object.assign({}, GOLDEN, { settings: Object.assign({}, GOLDEN.settings, { trueSolar: true }) });
    check('effectiveLongitude：校正的盘是归一化后的经度，不校正的盘是空的，没填经度也是空的', () => {
      const f = ui.effectiveLongitude;
      const got = typeof f === 'function'
        ? [f(GOLDEN), f(ON), f(Object.assign({}, GOLDEN, { longitude: 105.97 })), f(OFF), f(Object.assign({}, GOLDEN, { longitude: '' })), f(null)] : null;
      return [json(got) === json(['105.97', '105.97', '105.97', '', '', '']), json(got)];
    });
    check('readingKeyOf：不校正的盘 = 没填经度的那个 key；trueSolar 是 true 或没写 = 原来的 key',
      () => [ui.readingKeyOf(OFF) === V1_AS_V2_KEY && ui.readingKeyOf(ON) === GOLDEN_KEY, ui.readingKeyOf(OFF) + ' / ' + ui.readingKeyOf(ON)]);
    check('readingInput：原始经度和口径都留着（不校正只影响交给引擎的经度）', () => {
      const r = ui.readingInput(OFF);
      return [r.longitude === '105.97' && r.settings.trueSolar === false, json(r)];
    });
    /* 黄金用例的合成变体：1992-02-03 06:00 男 经度 105.97。校正到 04:50 是寅时，不校正是卯时（spec §3.1 的表） */
    const DAWN = Object.assign({}, GOLDEN, { month: 2, day: 3, hour: 6, minute: 0 });
    const DAWN_OFF = Object.assign({}, DAWN, { settings: Object.assign({}, DAWN.settings, { trueSolar: false }) });
    check('自动盘名：校正的盘按校正后的时辰（寅时），不校正的盘按钟表时间的时辰（卯时）',
      () => [ui.defaultChartName(DAWN) === '1992-02-03 寅时 男' && ui.defaultChartName(DAWN_OFF) === '1992-02-03 卯时 男',
        ui.defaultChartName(DAWN) + ' / ' + ui.defaultChartName(DAWN_OFF)]);
    check('命盘库：不校正的条目存下 settings.trueSolar === false；校正的条目 settings 还是原来的四项', () => {
      const api = ui.createStorageApi(memoryStorage(), { now: () => 1763000000000 });
      const off = api.library.add(OFF, '乙').entry;
      const on = api.library.add(GOLDEN, '甲').entry;
      return [off.input.settings.trueSolar === false && off.input.longitude === '105.97' &&
        Object.keys(on.input.settings).join(',') === 'yearDivide,monthDivide,dayDivide,fixLeap', json([off.input.settings, on.input.settings])];
    });
  }
  /* 2026-12-08：夏令时也是每张盘的口径（spec 2026-12-08_novice-feedback §3.8）。settings.dst === true = 按 1986–1991 年的夏令时校正，
     false = 用户关掉，没有这个字段 = 老条目。key 只在 true 时在末尾多一段 |dst，别的情况和以前逐字相同。
     用例是黄金用例的合成变体：1988-07-10 10:30 男 经度 105.97。 */
  {
    const SUMMER = Object.assign({}, GOLDEN, { year: 1988, month: 7, day: 10, hour: 10, minute: 30 });
    const SUMMER_KEY = 'solar|1988|7|10|0|10|30|male|105.97|normal,exact,current,1';
    const dstOf = (v) => Object.assign({}, SUMMER, { settings: Object.assign({}, SUMMER.settings, { dst: v }) });
    check('readingKeyOf：dst === true 时末尾多一段 |dst', () => [ui.readingKeyOf(dstOf(true)) === SUMMER_KEY + '|dst', ui.readingKeyOf(dstOf(true))]);
    check('readingKeyOf：dst 是 false、没写、不是布尔 true → 和以前逐字相同',
      () => [[SUMMER, dstOf(false), dstOf('true'), dstOf(1), dstOf(null)].every((x) => ui.readingKeyOf(x) === SUMMER_KEY),
        json([SUMMER, dstOf(false), dstOf('true'), dstOf(1)].map((x) => ui.readingKeyOf(x)))]);
    check('readingKeyOf：按夏令时校正、又选了不按经度校正 → 经度那一段是空的，dst 还在', () => {
      const k = ui.readingKeyOf(Object.assign({}, SUMMER, { settings: Object.assign({}, SUMMER.settings, { dst: true, trueSolar: false }) }));
      return [k === 'solar|1988|7|10|0|10|30|male||normal,exact,current,1|dst', k];
    });
    check('readingInput：dst 原样留在 settings 里', () => [ui.readingInput(dstOf(true)).settings.dst === true && ui.readingInput(dstOf(false)).settings.dst === false &&
      !('dst' in ui.readingInput(SUMMER).settings), json(ui.readingInput(dstOf(true)).settings)]);
    check('命盘库：条目存下 settings.dst（true、false 都留着），按带 |dst 的 key 找得到；没写的条目 settings 还是原来的四项', () => {
      const api = ui.createStorageApi(memoryStorage(), { now: () => 1763000000000 });
      const on = api.library.add(dstOf(true), '校正').entry;
      const off = api.library.add(dstOf(false), '不校正').entry;
      const old = api.library.add(Object.assign({}, SUMMER, { gender: 'female' }), '老条目').entry;
      const hit = api.library.findByKey(SUMMER_KEY + '|dst');
      const plain = api.library.findByKey(SUMMER_KEY);
      return [on.input.settings.dst === true && off.input.settings.dst === false && Object.keys(old.input.settings).join(',') === 'yearDivide,monthDivide,dayDivide,fixLeap' &&
        !!hit && hit.id === on.id && !!plain && plain.id === off.id && api.library.list().length === 3, json([on.input.settings, off.input.settings, hit && hit.name, plain && plain.name])];
    });
    check('自动盘名：按夏令时校正的盘用校正后的时辰（辰时），关掉的用钟表时间的时辰（巳时）',
      () => [ui.defaultChartName(dstOf(true)) === '1988-07-10 辰时 男' && ui.defaultChartName(dstOf(false)) === '1988-07-10 巳时 男',
        ui.defaultChartName(dstOf(true)) + ' / ' + ui.defaultChartName(dstOf(false))]);
    check('解读记录：校正和不校正的盘各记各的', () => {
      const api = ui.createStorageApi(memoryStorage(), { now: () => 1763000000000 });
      api.readings.save(SUMMER_KEY + '|dst', { thread: [{ role: 'user', content: '校正的盘' }, { role: 'assistant', content: '甲' }] });
      api.readings.save(SUMMER_KEY, { thread: [{ role: 'user', content: '不校正的盘' }, { role: 'assistant', content: '乙' }] });
      const a = api.readings.load(SUMMER_KEY + '|dst'), b = api.readings.load(SUMMER_KEY);
      return [!!a && !!b && a.thread[0].content === '校正的盘' && b.thread[0].content === '不校正的盘', json([a && a.thread, b && b.thread])];
    });
    check('旧版 9 段的记录是没校正的盘留下的：不套到按夏令时校正的盘上，清掉校正的盘时也不动它', () => {
      const v1 = { 'solar|1988|7|10|0|10|30|male|105.97': { thread: [{ role: 'user', content: '旧版提问' }, { role: 'assistant', content: '旧版回答' }], hasReport: false, updatedAt: 1700000000000 } };
      const s = memoryStorage({ 'ziwei-pro.readings.v1': JSON.stringify(v1) });
      const api = ui.createStorageApi(s, { now: () => 1763000000000 });
      const onDst = api.readings.load(SUMMER_KEY + '|dst');
      api.readings.clear(SUMMER_KEY + '|dst');
      const kept = JSON.parse(s.getItem('ziwei-pro.readings.v1'));
      const plain = api.readings.load(SUMMER_KEY);
      return [onDst === null && !!kept['solar|1988|7|10|0|10|30|male|105.97'] && !!plain && plain.thread[0].content === '旧版提问', json([onDst, Object.keys(kept), plain && plain.thread])];
    });
  }
  check('readingInput 的字段和归一化（v5 原样：不含 city，经度是字符串）', () => {
    const x = ui.readingInput(Object.assign({}, GOLDEN, { longitude: 105.97, city: '某城' }));
    return [Object.keys(x).join(',') === 'name,calendar,year,month,day,isLeap,hour,minute,gender,longitude,place,occupation,settings' &&
      x.longitude === '105.97' && x.year === 1992, json(x)];
  });
  check('DEFAULT_FORM：v5 的默认值，口径 normal / exact / current / true', () => {
    const d = ui.DEFAULT_FORM;
    return [!!d && d.name === '' && d.calendar === 'solar' && d.year === 1990 && d.month === 6 && d.day === 15 && d.isLeap === false &&
      d.hour === 15 && d.minute === 30 && d.gender === 'male' && d.longitude === '' && d.city === '' && d.place === '' && d.occupation === '' &&
      json(d.settings) === json({ yearDivide: 'normal', monthDivide: 'exact', dayDivide: 'current', fixLeap: true }), json(d)];
  });
  check('源码保留 v5 的默认口径原文（settings: { yearDivide: …, fixLeap: true }）',
    () => /settings: \{ yearDivide: 'normal', monthDivide: 'exact', dayDivide: 'current', fixLeap: true \}/.test(client));
  check('源码保留：autopen 默认关（=== \'1\'）、旧 API Key 清理、formV133 迁移的判断',
    () => /getItem\('ziwei-pro\.autopen'\) === '1'/.test(client) && !/getItem\('ziwei-pro\.autopen'\) !== '0'/.test(client) &&
      /removeItem\('ziwei-workbench\.apikey'\)/.test(client) && !/setItem\('ziwei-workbench\.apikey'/.test(client) &&
      /ziwei-pro\.formV133/.test(client) && /monthDivide === 'normal'/.test(client));

  /* ---------------------------------------------------------------- */
  section('v6 本机存储：读 v5 的记录');
  /* 工厂不存在时返回一个一碰就抛错的占位，让后面的每条检查各自失败，而不是整个文件中途退出 */
  const missing = new Proxy({}, { get() { throw new Error('ZWUi.createStorageApi 不存在'); } });
  const mk = (storage, now) => (typeof ui.createStorageApi === 'function' ? ui.createStorageApi(storage, now ? { now } : undefined) : missing);
  check('ZWUi.createStorageApi 是工厂函数', () => typeof ui.createStorageApi === 'function');

  {
    const s = fixtureStorage(fx);
    const api = mk(s, clock(1763500000000));
    check('命盘库：读出 v5 的条目（id、名字、input 原样）', () => {
      const list = api.library.list();
      return [list.length === 1 && list[0].id === 'lib-1763000000000' && list[0].name === '1990-06-15 申时 男' &&
        json(list[0].input) === json(fx.storage['ziwei-pro.library'][0].input), json(list)];
    });
    check('上次命盘：读出黄金用例', () => {
      const last = api.lastChart.load();
      return [!!last && ui.readingKeyOf(last) === GOLDEN_KEY && last.longitude === '105.97', json(last)];
    });
    check('按 key 读出对话和报告（v2）', () => {
      const r = api.readings.load(GOLDEN_KEY);
      return [!!r && r.thread.length === 2 && r.thread[1].content === '命宫的示例回答。' && r.report.status === 'done' &&
        r.report.text === '## 一、命宫\n\n示例报告正文。' && r.studioTab === 'report' && r.updatedAt === 1763000200000, json(r)];
    });
    check('存着 running 的报告读出来是可继续的 error（正文保留）', () => {
      const r = api.readings.load(DEFAULT_KEY);
      return [!!r && r.report.status === 'error' && r.report.text === '写了一半的报告' && r.thread.length === 1, json(r && r.report)];
    });
    check('没有记录的 key → null', () => api.readings.load('solar|2000|1|1|0|0|0|male||normal,exact,current,1') === null);
    check('偏好：autopen = 1 → 开；showadj = 1 → 开；sky 没存 → 开',
      () => api.prefs.autoOpen() === true && api.prefs.showAdj() === true && api.prefs.sky() === true);

    const v1Before = s.getItem('ziwei-pro.readings.v1');
    check('v1 的 9 段 key：按 10 段 key 读出（报告取最后一条回答）', () => {
      const r = api.readings.load(V1_AS_V2_KEY);
      return [!!r && r.thread.length === 2 && r.report.status === 'done' && r.report.text === '旧版的完整报告正文。', json(r)];
    });
    check('v1 记录读一次就迁进 v2（键恰好是 thread, report, studioTab, name, updatedAt），v1 原样保留', () => {
      const v2 = JSON.parse(s.getItem('ziwei-pro.readings.v2'));
      const rec = v2[V1_AS_V2_KEY];
      return [!!rec && Object.keys(rec).join(',') === RECORD_FIELDS && rec.report.text === '旧版的完整报告正文。' &&
        s.getItem('ziwei-pro.readings.v1') === v1Before, json(rec)];
    });
    check('v1 记录只迁移一次：之后改 v1 不影响，读的是 v2', () => {
      const legacy = JSON.parse(s.getItem('ziwei-pro.readings.v1'));
      legacy['solar|1992|5|3|0|9|30|male|'].thread = [{ role: 'user', content: '被改过的旧版' }];
      s.setItem('ziwei-pro.readings.v1', JSON.stringify(legacy));
      const r = api.readings.load(V1_AS_V2_KEY);
      return [!!r && r.thread.length === 2 && r.thread[0].content === '旧版提问', json(r && r.thread)];
    });
    check('清掉一张盘的记录：v2 和同生辰的 v1 都清掉，别的盘不动', () => {
      api.readings.clear(V1_AS_V2_KEY);
      const v2 = JSON.parse(s.getItem('ziwei-pro.readings.v2'));
      const v1 = JSON.parse(s.getItem('ziwei-pro.readings.v1'));
      return [!v2[V1_AS_V2_KEY] && !v1['solar|1992|5|3|0|9|30|male|'] && !!v2[GOLDEN_KEY] && api.readings.load(V1_AS_V2_KEY) === null, json(Object.keys(v2))];
    });
  }

  /* ---------------------------------------------------------------- */
  section('v6 本机存储：写解读记录（上限与容错）');
  {
    const now = clock(1763600000000);
    const s = memoryStorage();
    const api = mk(s, now);
    check('写出去的记录：键恰好是 thread, report, studioTab, name, updatedAt', () => {
      api.readings.save(GOLDEN_KEY, { thread: [{ role: 'user', content: '问' }, { role: 'assistant', content: '答' }], report: null, studioTab: 'chat', name: '甲', extra: 1 });
      const rec = JSON.parse(s.getItem('ziwei-pro.readings.v2'))[GOLDEN_KEY];
      return [Object.keys(rec).join(',') === RECORD_FIELDS && rec.report === null && rec.studioTab === 'chat' && rec.name === '甲' && rec.updatedAt === 1763600000000, json(rec)];
    });
    check('studioTab 只有 report / chat 两种（v5 原样）', () => {
      api.readings.save(GOLDEN_KEY, { thread: [{ role: 'user', content: '问' }], studioTab: 'chart' });
      return JSON.parse(s.getItem('ziwei-pro.readings.v2'))[GOLDEN_KEY].studioTab === 'chat';
    });
    /* 2026-11-24：上限从 8 张提到 20 张（spec 2026-11-24_chat-history §3.1） */
    check('最多留 20 张盘，挤掉最久没更新的', () => {
      const keys = [];
      for (let i = 0; i < 21; i++) {
        now.tick(1000);
        const k = `solar|1990|6|${i + 1}|0|15|30|male||normal,exact,current,1`;
        keys.push(k);
        api.readings.save(k, { thread: [{ role: 'user', content: '问' + i }] });
      }
      const map = JSON.parse(s.getItem('ziwei-pro.readings.v2'));
      const left = Object.keys(map);
      /* 循环前已有一张（GOLDEN），共 22 张：留最新的 20 张，GOLDEN 和循环里的第一张被挤掉 */
      return [left.length === 20 && !map[GOLDEN_KEY] && !map[keys[0]] && keys.slice(1).every((k) => !!map[k]), left.join(' ')];
    });
    check('每张盘最多 24 条消息（留最后 24 条）', () => {
      const thread = Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: '第' + i + '条' }));
      api.readings.save(GOLDEN_KEY, { thread });
      const rec = JSON.parse(s.getItem('ziwei-pro.readings.v2'))[GOLDEN_KEY];
      return [rec.thread.length === 24 && rec.thread[0].content === '第6条' && rec.thread[23].content === '第29条', rec.thread.length];
    });
    /* 2026-12-14（spec 2026-12-14_assistant-chart-layer）：带了层的用户消息记着 layer: { tab, label, when } */
    check('用户消息的 layer 原样存下；不合法的 layer 丢掉，消息本身留着', () => {
      const good = { tab: 'monthly', label: '流月 · 2026年农历十月', when: { y: 2026, m: 11, d: 19 } };
      api.readings.save(GOLDEN_KEY, { thread: [
        { role: 'user', content: '这个月', layer: good },
        { role: 'assistant', content: '答', layer: good },
        { role: 'user', content: '本命', layer: { tab: 'natal', label: '本命', when: { y: 2026, m: 11, d: 19 } } },
        { role: 'user', content: '坏日期', layer: { tab: 'daily', label: '流日', when: { y: 2026, m: 13, d: 1 } } },
        { role: 'user', content: '长叫法', layer: { tab: 'yearly', label: '年'.repeat(41), when: { y: 2026, m: 11, d: 19 } } },
        { role: 'user', content: '多余字段', layer: Object.assign({ extra: 1 }, good) }
      ] });
      const rec = JSON.parse(s.getItem('ziwei-pro.readings.v2'))[GOLDEN_KEY];
      const back = api.readings.load(GOLDEN_KEY);
      const want = [
        { role: 'user', content: '这个月', layer: good }, { role: 'assistant', content: '答' }, { role: 'user', content: '本命' },
        { role: 'user', content: '坏日期' }, { role: 'user', content: '长叫法' }, { role: 'user', content: '多余字段', layer: good }];
      return [json(rec.thread) === json(want) && json(back.thread) === json(want), json(rec.thread)];
    });
    check('历史对话里的 layer 也留着', () => {
      const good = { tab: 'daily', label: '流日 · 2026年11月19日', when: { y: 2026, m: 11, d: 19 } };
      api.chats.save(GOLDEN_KEY, [{ id: 'c-l', thread: [{ role: 'user', content: '今天', layer: good }, { role: 'assistant', content: '答' }], updatedAt: 3000 }]);
      const a = api.chats.load(GOLDEN_KEY);
      return [!!a[0] && json(a[0].thread[0]) === json({ role: 'user', content: '今天', layer: good }), json(a)];
    });
    check('单条消息最多 60000 字，单份报告最多 120000 字', () => {
      api.readings.save(GOLDEN_KEY, { thread: [{ role: 'assistant', content: '字'.repeat(70000) }], report: { status: 'done', text: '文'.repeat(130000) } });
      const rec = JSON.parse(s.getItem('ziwei-pro.readings.v2'))[GOLDEN_KEY];
      return [rec.thread[0].content.length === 60000 && rec.report.text.length === 120000, `${rec.thread[0].content.length} / ${rec.report.text.length}`];
    });
    check('running 的报告存成 error（正文保留，可接着写）', () => {
      api.readings.save(GOLDEN_KEY, { thread: [], report: { status: 'running', text: '半截正文', startedAt: 5 } });
      const rec = JSON.parse(s.getItem('ziwei-pro.readings.v2'))[GOLDEN_KEY];
      const back = api.readings.load(GOLDEN_KEY);
      return [rec.report.status === 'error' && rec.report.text === '半截正文' && back.report.status === 'error' && back.report.text === '半截正文', json(rec.report)];
    });
    check('对话和报告都空 → 删掉这张盘的记录', () => {
      api.readings.save(GOLDEN_KEY, { thread: [], report: { status: 'done', text: '   ' } });
      return !JSON.parse(s.getItem('ziwei-pro.readings.v2'))[GOLDEN_KEY];
    });
    check('key 为空时什么都不做', () => {
      const before = s.getItem('ziwei-pro.readings.v2');
      api.readings.save('', { thread: [{ role: 'user', content: '问' }] });
      return s.getItem('ziwei-pro.readings.v2') === before && api.readings.load('') === null;
    });
  }
  {
    check('setItem 抛错时保存记录、上次命盘、表单、偏好、命盘库都不抛错', () => {
      const api = mk(throwingSetStorage(), clock(1763600000000));
      api.readings.save(GOLDEN_KEY, { thread: [{ role: 'user', content: '问' }] });
      api.readings.clear(GOLDEN_KEY);
      api.lastChart.save(GOLDEN);
      api.form.save(Object.assign({}, GOLDEN));
      api.form.load();
      api.prefs.setAutoOpen(true); api.prefs.setShowAdj(true); api.prefs.setSky(false);
      const added = api.library.add(GOLDEN, '甲');
      api.importV5Once();
      api.clearLocalRecords();
      api.cleanupLegacy();
      return [!!added && !!added.entry && api.library.list().length === 1, '命盘库在本次会话里仍然更新'];
    });
    check('getItem 抛错时一律返回默认值', () => {
      const bad = { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('SecurityError'); }, removeItem() { throw new Error('SecurityError'); } };
      const api = mk(bad);
      const f = api.form.load();
      return [api.readings.load(GOLDEN_KEY) === null && api.lastChart.load() === null && api.library.list().length === 0 &&
        api.prefs.autoOpen() === false && api.prefs.showAdj() === false && api.prefs.sky() === true &&
        f.monthDivide === undefined && f.settings.monthDivide === 'exact' && f.year === 1990, json(f)];
    });
    check('配额不够时挤掉最旧的记录直到写得下（v5 原样）', () => {
      const now = clock(1763600000000);
      const s = quotaStorage(1400);
      const api = mk(s, now);
      const keys = [1, 2, 3].map((d) => `solar|1990|6|${d}|0|15|30|male||normal,exact,current,1`);
      for (const k of keys) { now.tick(1000); api.readings.save(k, { thread: [{ role: 'user', content: '问'.repeat(150) }] }); }
      now.tick(1000);
      api.readings.save(GOLDEN_KEY, { thread: [{ role: 'user', content: '问'.repeat(500) }] });
      const map = JSON.parse(s.getItem('ziwei-pro.readings.v2') || '{}');
      return [!!map[GOLDEN_KEY] && !map[keys[0]], Object.keys(map).join(' ')];
    });
  }

  /* ---------------------------------------------------------------- */
  section('v6 本机存储：历史对话（spec 2026-11-24_chat-history §3.1）');
  {
    const CHATS = 'ziwei-pro.chats.v1';
    const T = (q, a) => [{ role: 'user', content: q }, { role: 'assistant', content: a }];
    const hasChats = !!(mk(memoryStorage()).chats && typeof mk(memoryStorage()).chats.load === 'function' && typeof mk(memoryStorage()).chats.save === 'function');
    check('存储 API 有 chats.load / chats.save', () => hasChats);
    if (hasChats) {
      const now = clock(1763700000000);
      const s = memoryStorage();
      const api = mk(s, now);
      check('没存过：读出来是空数组，不写任何键', () => [json(api.chats.load(GOLDEN_KEY)) === '[]' && s.getItem(CHATS) === null, json(api.chats.load(GOLDEN_KEY))]);
      check('存两条：写进 ziwei-pro.chats.v1，键是命盘 key，每条恰好是 id, thread, updatedAt，顺序不变（新的在前）', () => {
        const saved = api.chats.save(GOLDEN_KEY, [{ id: 'c-2', thread: T('问二', '答二'), updatedAt: 2000, extra: 1 }, { id: 'c-1', thread: T('问一', '答一'), updatedAt: 1000 }]);
        const raw = JSON.parse(s.getItem(CHATS));
        const list = raw[GOLDEN_KEY] || [];
        return [saved === true && Object.keys(raw).join() === GOLDEN_KEY && list.length === 2 && list.every((c) => Object.keys(c).join(',') === 'id,thread,updatedAt') &&
          list[0].id === 'c-2' && list[0].updatedAt === 2000 && list[1].thread[0].content === '问一', json(raw)];
      });
      check('读回来和存进去的一样；改读回来的对象不影响下一次读', () => {
        const a = api.chats.load(GOLDEN_KEY);
        a[0].thread[0].content = '被改了';
        a.pop();
        const b = api.chats.load(GOLDEN_KEY);
        return [b.length === 2 && b[0].thread[0].content === '问二' && b[1].id === 'c-1', json(b)];
      });
      check('历史是另一个键：readings.v2 没有被写', () => s.getItem('ziwei-pro.readings.v2') === null);
      check('消息按现有规则清理（留最后 24 条、去掉空的回答）；清理后没有消息的对话不存', () => {
        const long = Array.from({ length: 30 }, (_, i) => ({ role: i % 2 ? 'assistant' : 'user', content: '第' + i + '条' }));
        api.chats.save(DEFAULT_KEY, [{ id: 'c-a', thread: long, updatedAt: 5 }, { id: 'c-b', thread: [{ role: 'assistant', content: '' }], updatedAt: 4 }, { id: 'c-c', thread: [], updatedAt: 3 }]);
        const list = api.chats.load(DEFAULT_KEY);
        return [list.length === 1 && list[0].id === 'c-a' && list[0].thread.length === 24 && list[0].thread[0].content === '第6条', json(list.map((c) => [c.id, c.thread.length]))];
      });
      check('同一个 id 只留前面那条；没有 id 的不存', () => {
        api.chats.save(DEFAULT_KEY, [{ id: 'c-x', thread: T('前', '答'), updatedAt: 9 }, { id: 'c-x', thread: T('后', '答'), updatedAt: 8 }, { thread: T('没有 id', '答'), updatedAt: 7 }]);
        const list = api.chats.load(DEFAULT_KEY);
        return [list.length === 1 && list[0].thread[0].content === '前', json(list)];
      });
      check('每张盘最多 20 条，去掉排在后面的（最旧的）', () => {
        const many = Array.from({ length: 23 }, (_, i) => ({ id: 'c-' + (100 - i), thread: T('问' + i, '答'), updatedAt: 100 - i }));
        api.chats.save(DEFAULT_KEY, many);
        const list = api.chats.load(DEFAULT_KEY);
        return [list.length === 20 && list[0].id === 'c-100' && list[19].id === 'c-81', list.map((c) => c.id).join(' ')];
      });
      check('存空数组：这张盘从键里删掉，别的盘不动', () => {
        api.chats.save(DEFAULT_KEY, []);
        const raw = JSON.parse(s.getItem(CHATS));
        return [!(DEFAULT_KEY in raw) && raw[GOLDEN_KEY].length === 2, json(Object.keys(raw))];
      });
      check('key 为空时什么都不做', () => {
        const before = s.getItem(CHATS);
        const r = api.chats.save('', [{ id: 'c-9', thread: T('问', '答'), updatedAt: 1 }]);
        return r === false && s.getItem(CHATS) === before && json(api.chats.load('')) === '[]';
      });
      check('清除本机记录：历史对话也清掉', () => {
        api.clearLocalRecords();
        return [s.getItem(CHATS) === null && api.chats.load(GOLDEN_KEY).length === 0, String(s.getItem(CHATS))];
      });
      check('存的值读不出来（不是 JSON、不是对象、这张盘不是数组）：当成没有历史，之后还能正常存', () => {
        const out = ['{oops', '[1,2]', '"x"', json({ [GOLDEN_KEY]: 'x' }), json({ [GOLDEN_KEY]: [null, 3, { id: 'c-1' }] })].map((bad) => {
          const st = memoryStorage({ [CHATS]: bad });
          const a = mk(st);
          const empty = a.chats.load(GOLDEN_KEY).length === 0;
          a.chats.save(GOLDEN_KEY, [{ id: 'c-1', thread: T('问', '答'), updatedAt: 1 }]);
          return empty && a.chats.load(GOLDEN_KEY).length === 1;
        });
        return [out.every(Boolean), json(out)];
      });
      check('setItem 抛错：保存不外抛、返回 false；getItem 抛错：读出来是空数组', () => {
        const a = mk(throwingSetStorage());
        const r = a.chats.save(GOLDEN_KEY, [{ id: 'c-1', thread: T('问', '答'), updatedAt: 1 }]);
        const bad = { getItem() { throw new Error('SecurityError'); }, setItem() { throw new Error('SecurityError'); }, removeItem() { throw new Error('SecurityError'); } };
        return [r === false && json(mk(bad).chats.load(GOLDEN_KEY)) === '[]', String(r)];
      });
      check('配额不够：去掉所有盘里最旧的一条历史再试，直到写得下', () => {
        const st = quotaStorage(1000);
        const a = mk(st);
        const okA = a.chats.save(GOLDEN_KEY, [{ id: 'c-2', thread: T('问'.repeat(100), '答'.repeat(100)), updatedAt: 2000 }, { id: 'c-1', thread: T('问'.repeat(100), '答'.repeat(100)), updatedAt: 1000 }]);
        const okB = a.chats.save(DEFAULT_KEY, [{ id: 'c-9', thread: T('问'.repeat(150), '答'.repeat(150)), updatedAt: 3000 }]);
        const raw = JSON.parse(st.getItem(CHATS) || '{}');
        /* 两张盘的三条一起写不下（约 1150 字）：最旧的是黄金用例那张盘的 c-1，去掉它就写得下（约 850 字） */
        return [okA === true && okB === true && json((raw[GOLDEN_KEY] || []).map((c) => c.id)) === '["c-2"]' && json((raw[DEFAULT_KEY] || []).map((c) => c.id)) === '["c-9"]',
          json([okA, okB, Object.keys(raw), (st.getItem(CHATS) || '').length])];
      });
      check('怎么去都写不下：返回 false，已经存好的别的盘的历史原样不动', () => {
        const st = quotaStorage(400);
        const a = mk(st);
        a.chats.save(DEFAULT_KEY, [{ id: 'c-old', thread: T('早先的一问', '早先的一答'), updatedAt: 500 }]);
        const before = st.getItem(CHATS);
        const r = a.chats.save(GOLDEN_KEY, [{ id: 'c-big', thread: T('问'.repeat(600), '答'), updatedAt: 9000 }]);
        return [r === false && before !== null && st.getItem(CHATS) === before && a.chats.load(DEFAULT_KEY).length === 1 && a.chats.load(GOLDEN_KEY).length === 0,
          json([r, st.getItem(CHATS) === before])];
      });
      check('一条就超过配额：存不进去，返回 false，原来的不留半截', () => {
        const st = quotaStorage(200);
        const a = mk(st);
        const r = a.chats.save(GOLDEN_KEY, [{ id: 'c-1', thread: T('问'.repeat(300), '答'), updatedAt: 1 }]);
        return [r === false && st.getItem(CHATS) === null, String(st.getItem(CHATS))];
      });
    }
  }

  /* ---------------------------------------------------------------- */
  section('v6 本机存储：上次命盘、清除本机记录、表单、偏好');
  {
    const s = memoryStorage();
    const api = mk(s);
    check('上次命盘：存的是 readingInput（v5 原样），读回同一个 key', () => {
      api.lastChart.save(Object.assign({}, GOLDEN, { longitude: 105.97, city: '某城' }));
      const raw = JSON.parse(s.getItem('ziwei-pro.lastChart.v1'));
      return [!('city' in raw) && raw.longitude === '105.97' && ui.readingKeyOf(api.lastChart.load()) === GOLDEN_KEY, json(raw)];
    });
    check('上次命盘：没有年份的记录当作没有', () => { s.setItem('ziwei-pro.lastChart.v1', '{"name":""}'); return api.lastChart.load() === null; });
  }
  {
    const s = fixtureStorage(fx);
    const api = mk(s, clock(1763500000000));
    const libBefore = s.getItem('ziwei-pro.library');
    check('清除本机记录：readings.v2、readings.v1、lastChart.v1 没了，命盘库、表单、偏好还在', () => {
      api.clearLocalRecords();
      return [s.getItem('ziwei-pro.readings.v2') === null && s.getItem('ziwei-pro.readings.v1') === null && s.getItem('ziwei-pro.lastChart.v1') === null &&
        s.getItem('ziwei-pro.library') === libBefore && s.getItem('ziwei-pro.form') !== null && s.getItem('ziwei-pro.autopen') === '1', json(Object.keys(s.dump()))];
    });
    check('旧版遗留的 ziwei-workbench.apikey 被清掉；v5 的 studio / rail 不读不删', () => {
      api.cleanupLegacy();
      return s.getItem('ziwei-workbench.apikey') === null && s.getItem('ziwei-pro.studio') === '1' && s.getItem('ziwei-pro.rail') === '0';
    });
  }
  {
    const s = fixtureStorage(fx);
    const api = mk(s);
    check('表单：旧默认 monthDivide normal 第一次读时改成 exact，写回表单并记下 formV133', () => {
      const f = api.form.load();
      const saved = JSON.parse(s.getItem('ziwei-pro.form'));
      return [f.settings.monthDivide === 'exact' && saved.settings.monthDivide === 'exact' && s.getItem('ziwei-pro.formV133') === '1' &&
        f.city === '' && f.year === 1990 && f.settings.dayDivide === 'current', json(f)];
    });
    check('表单：迁移之后用户自己选的 normal 保留', () => {
      const f = api.form.load();
      api.form.save(Object.assign({}, f, { settings: Object.assign({}, f.settings, { monthDivide: 'normal' }) }));
      return [api.form.load().settings.monthDivide === 'normal' && mk(s).form.load().settings.monthDivide === 'normal', s.getItem('ziwei-pro.form')];
    });
    check('表单：空 storage → DEFAULT_FORM 的值，也记下 formV133（不改写表单）', () => {
      const e = memoryStorage();
      const f = mk(e).form.load();
      return [json(f) === json(ui.DEFAULT_FORM) && e.getItem('ziwei-pro.formV133') === '1' && e.getItem('ziwei-pro.form') === null, json(e.dump())];
    });
    check('表单：存下的未知字段不进表单；settings 用存下的那份（v5 原样，不和默认值合并）', () => {
      const e = memoryStorage({ 'ziwei-pro.formV133': '1', 'ziwei-pro.form': JSON.stringify({ hour: 9, junk: 1, settings: { dayDivide: 'forward' } }) });
      const f = mk(e).form.load();
      return [f.hour === 9 && !('junk' in f) && f.year === 1990 && json(f.settings) === json({ dayDivide: 'forward' }), json(f)];
    });
    check('表单：返回的 settings 不是 DEFAULT_FORM.settings 本身（改它不污染默认值）', () => {
      const f = mk(memoryStorage()).form.load();
      f.settings.monthDivide = 'normal';
      return ui.DEFAULT_FORM.settings.monthDivide === 'exact';
    });
  }
  {
    const s = memoryStorage();
    const api = mk(s);
    check('偏好：空 storage 下自动打开关、杂曜关、3D 星图开', () => api.prefs.autoOpen() === false && api.prefs.showAdj() === false && api.prefs.sky() === true);
    check('偏好：写成 1 / 0（v5 原样），读回一致', () => {
      api.prefs.setAutoOpen(true); api.prefs.setShowAdj(true); api.prefs.setSky(false);
      const a = [s.getItem('ziwei-pro.autopen'), s.getItem('ziwei-pro.showadj'), s.getItem('ziwei-pro.sky')].join(',');
      const b = [api.prefs.autoOpen(), api.prefs.showAdj(), api.prefs.sky()].join(',');
      api.prefs.setAutoOpen(false); api.prefs.setShowAdj(false); api.prefs.setSky(true);
      const c = [s.getItem('ziwei-pro.autopen'), s.getItem('ziwei-pro.showadj'), s.getItem('ziwei-pro.sky')].join(',');
      return [a === '1,1,0' && b === 'true,true,false' && c === '0,0,1', `${a} | ${b} | ${c}`];
    });
    check('偏好：sky 只有 \'0\' 是关，其余都是开；autopen 只有 \'1\' 是开', () => {
      s.setItem('ziwei-pro.sky', 'off'); const sky = api.prefs.sky();
      s.setItem('ziwei-pro.autopen', 'true'); const auto = api.prefs.autoOpen();
      return sky === true && auto === false;
    });
    check('偏好：外观默认深色；只认 dark / light / auto，别的值读写都按 dark', () => {
      const s2 = memoryStorage();
      const api2 = mk(s2);
      const first = api2.prefs.theme();
      api2.prefs.setTheme('light'); const a = [s2.getItem('ziwei-pro.theme'), api2.prefs.theme()].join(',');
      api2.prefs.setTheme('auto'); const b = [s2.getItem('ziwei-pro.theme'), api2.prefs.theme()].join(',');
      api2.prefs.setTheme('sepia'); const c = [s2.getItem('ziwei-pro.theme'), api2.prefs.theme()].join(',');
      s2.setItem('ziwei-pro.theme', 'LIGHT'); const d = api2.prefs.theme();
      return [first === 'dark' && a === 'light,light' && b === 'auto,auto' && c === 'dark,dark' && d === 'dark', `${first} | ${a} | ${b} | ${c} | ${d}`];
    });
    /* 2026-12-08（spec 2026-12-08_novice-feedback §3.2）：紫微师面板的宽度。没有键 = 随面板自动 */
    check('偏好：紫微师宽度默认没有（自动），放大默认关', () => {
      const s3 = memoryStorage();
      const api3 = mk(s3);
      return [api3.prefs.asWidth() === null && api3.prefs.asWide() === false, JSON.stringify([api3.prefs.asWidth(), api3.prefs.asWide()])];
    });
    check('偏好：紫微师宽度存成正整数；null 把键删掉；放大存 1、还原删键', () => {
      const s3 = memoryStorage();
      const api3 = mk(s3);
      api3.prefs.setAsWidth(500.6); const a = [s3.getItem('ziwei-pro.aswidth'), api3.prefs.asWidth()];
      api3.prefs.setAsWidth(null); const b = [s3.getItem('ziwei-pro.aswidth'), api3.prefs.asWidth()];
      api3.prefs.setAsWide(true); const c = [s3.getItem('ziwei-pro.aswide'), api3.prefs.asWide()];
      api3.prefs.setAsWide(false); const d = [s3.getItem('ziwei-pro.aswide'), api3.prefs.asWide()];
      const got = JSON.stringify([a, b, c, d]);
      return [got === JSON.stringify([['501', 501], [null, null], ['1', true], [null, false]]), got];
    });
    check('偏好：紫微师宽度读到不是正整数的值按没有；写 0、负数、NaN 等于删键', () => {
      const s3 = memoryStorage();
      const api3 = mk(s3);
      const read = ['abc', '-5', '0', '', '12.5px', 'Infinity'].map((v) => { s3.setItem('ziwei-pro.aswidth', v); return api3.prefs.asWidth(); });
      const wrote = [0, -3, NaN, 'x'].map((v) => { s3.setItem('ziwei-pro.aswidth', '400'); api3.prefs.setAsWidth(v); return s3.getItem('ziwei-pro.aswidth'); });
      s3.setItem('ziwei-pro.aswide', 'true'); const wide = api3.prefs.asWide();
      const got = JSON.stringify([read, wrote, wide]);
      return [got === JSON.stringify([[null, null, null, null, null, null], [null, null, null, null], false]), got];
    });
    check('「清除本机记录」不动紫微师宽度（它和外观、模型一样是偏好）', () => {
      const s3 = memoryStorage();
      const api3 = mk(s3);
      api3.prefs.setAsWidth(520); api3.prefs.setAsWide(true);
      api3.clearLocalRecords();
      const got = JSON.stringify([api3.prefs.asWidth(), api3.prefs.asWide()]);
      return [got === '[520,true]', got];
    });
    check('外观解析：dark / light 原样；auto 看宿主是不是深色', () => {
      const r = ui.resolveTheme;
      const got = [r('dark', false), r('light', true), r('auto', true), r('auto', false), r(undefined, false), r('x', true)].join(',');
      return [got === 'dark,light,dark,light,dark,dark', got];
    });
  }

  /* ---------------------------------------------------------------- */
  section('v6 本机存储：命盘库');
  {
    const now = clock(1763700000000);
    const s = memoryStorage();
    const api = mk(s, now);
    check('新增：id 是 lib-<毫秒>，input 恰好是 v5 的那些字段，排在最前', () => {
      const a = api.library.add(Object.assign({}, ui.DEFAULT_FORM), '');
      now.tick(5);
      const b = api.library.add(Object.assign({}, GOLDEN, { longitude: 105.97, city: '某城', extra: 1 }), '  甲  ');
      const list = JSON.parse(s.getItem('ziwei-pro.library'));
      return [/^lib-\d+$/.test(b.entry.id) && b.entry.id === 'lib-1763700000005' && list.length === 2 && list[0].id === b.entry.id &&
        Object.keys(list[0].input).join(',') === V5_INPUT_FIELDS && Object.keys(list[1].input).join(',') === V5_INPUT_FIELDS &&
        Object.keys(list[0]).join(',') === 'id,name,input' &&
        list[0].name === '甲' && list[0].input.isLeap === false && list[0].input.city === '某城' && list[0].input.longitude === '105.97' &&
        ui.readingKeyOf(list[0].input) === GOLDEN_KEY && a.entry.name === '1990-06-15 申时 男', json(list)];
    });
    check('新增：不填名时用引擎的时辰和公历日期自动命名（黄金用例经真太阳时校正后是辰时）', () => {
      const r = api.library.add(Object.assign({}, GOLDEN), '');
      return [r.entry.name === '1992-05-03 辰时 男', r.entry.name];
    });
    check('新增：同一毫秒连加两张，id 不重复', () => {
      const x = api.library.add(GOLDEN, '乙'), y = api.library.add(GOLDEN, '丙');
      return [x.entry.id !== y.entry.id && /^lib-\d+$/.test(y.entry.id), `${x.entry.id} ${y.entry.id}`];
    });
    check('新增：最多 60 张，挤掉最旧的', () => {
      for (let i = 0; i < 70; i++) { now.tick(10); api.library.add(GOLDEN, '丁' + i); }
      const list = api.library.list();
      return [list.length === 60 && list[0].name === '丁69' && list[59].name === '丁10' &&
        JSON.parse(s.getItem('ziwei-pro.library')).length === 60, `${list.length} ${list[0].name} ${list[59].name}`];
    });
  }
  {
    const now = clock(1763800000000);
    const s = memoryStorage();
    const api = mk(s, now);
    let a = {}, b = {}, c = {};
    try {
      a = api.library.add(GOLDEN, '甲').entry; now.tick(10);
      b = api.library.add(GOLDEN, '乙').entry; now.tick(10);
      c = api.library.add(GOLDEN, '丙').entry; now.tick(10);
    } catch { /* 下面的检查各自失败 */ }
    check('改名：去首尾空白、截到 12 个字，entry.name 和 entry.input.name 一起改', () => {
      const r = api.library.rename(b.id, '  一二三四五六七八九十甲乙丙  ');
      const saved = JSON.parse(s.getItem('ziwei-pro.library')).find((e) => e.id === b.id);
      return [!!r && saved.name === '一二三四五六七八九十甲乙' && saved.input.name === '一二三四五六七八九十甲乙' &&
        ui.readingKeyOf(saved.input) === GOLDEN_KEY, json(saved)];
    });
    check('改名：空名不改，找不到的 id 返回 null', () => {
      const r1 = api.library.rename(b.id, '   ');
      const r2 = api.library.rename('lib-1', '甲');
      return [r1 === null && r2 === null && api.library.list().find((e) => e.id === b.id).name === '一二三四五六七八九十甲乙', json([r1, r2])];
    });
    check('改生辰：id 和名字不变，key 随生辰变；旧 key 下的记录留在原处', () => {
      api.readings.save(GOLDEN_KEY, { thread: [{ role: 'user', content: '问' }] });
      const r = api.library.updateInput(c.id, Object.assign({}, GOLDEN, { hour: 10, name: '丙' }));
      const saved = JSON.parse(s.getItem('ziwei-pro.library')).find((e) => e.id === c.id);
      return [!!r && saved.name === '丙' && Object.keys(saved.input).join(',') === V5_INPUT_FIELDS &&
        ui.readingKeyOf(saved.input) === 'solar|1992|5|3|0|10|30|male|105.97|normal,exact,current,1' &&
        api.readings.load(GOLDEN_KEY) !== null, json(saved)];
    });
    check('按 key 找条目', () => {
      const e = api.library.findByKey('solar|1992|5|3|0|10|30|male|105.97|normal,exact,current,1');
      return [!!e && e.id === c.id && api.library.findByKey('nope') === null, json(e)];
    });
    check('删除后撤销：回到原位置（按 id 里的时间插回，期间新加的盘不丢）', () => {
      const removed = api.library.remove(b.id);
      const mid = api.library.list().map((e) => e.id);
      now.tick(10);
      const d = api.library.add(GOLDEN, '丁').entry;
      api.library.undo(removed);
      const after = JSON.parse(s.getItem('ziwei-pro.library')).map((e) => e.id);
      return [!!removed && removed.entry.id === b.id && mid.join() === [c.id, a.id].join() &&
        after.join() === [d.id, c.id, b.id, a.id].join() && json(api.library.list().find((e) => e.id === b.id)) === json(removed.entry), after.join(' ')];
    });
    check('撤销两次不重复插入', () => {
      const removed = api.library.remove(a.id);
      api.library.undo(removed); api.library.undo(removed);
      return api.library.list().filter((e) => e.id === a.id).length === 1;
    });
    check('打开时记 openedAt；最近 N 张按 openedAt 新→旧，没打开过的按 id 时间', () => {
      now.set(1763900000000);
      api.library.touch(a.id);
      const touched = JSON.parse(s.getItem('ziwei-pro.library')).find((e) => e.id === a.id);
      const ids = api.library.list().map((e) => e.id);
      const recent = api.library.recent(2).map((e) => e.id);
      const all = api.library.recent().map((e) => e.id);
      return [touched.openedAt === 1763900000000 && recent.join() === [a.id, ids[0]].join() && all.length === ids.length &&
        api.library.list().map((e) => e.id).join() === ids.join(), `${recent.join(' ')} | ${all.join(' ')}`];
    });
    check('最近 N 张默认取 8 张', () => {
      for (let i = 0; i < 10; i++) { now.tick(10); api.library.add(GOLDEN, '戊' + i); }
      return api.library.recent().length === 8;
    });
    check('删到一张不剩：命盘库为空（首页据此进入引导）', () => {
      for (const e of api.library.list()) api.library.remove(e.id);
      return [api.library.list().length === 0 && s.getItem('ziwei-pro.library') === '[]' && api.library.recent().length === 0, s.getItem('ziwei-pro.library')];
    });
    check('新开一个实例（相当于刷新）读到同样的命盘库', () => {
      const api2 = mk(s);
      return api2.library.list().length === 0;
    });
  }

  /* ---------------------------------------------------------------- */
  section('v6 本机存储：一次性导入（spec §3.7）');
  {
    const s = fixtureStorage(fx);
    const api = mk(s, clock(1763500000000));
    const before = s.dump();
    let res = null;
    check('首次运行：上次命盘和不在命盘库里的解读记录进命盘库', () => {
      res = api.importV5Once();
      const list = JSON.parse(s.getItem('ziwei-pro.library'));
      return [!!res && res.added.length === 2 && list.map((e) => e.id).join() === 'lib-1763500000000,lib-1763000000000,lib-1700000000000' &&
        list[0].name === '甲' && list[0].input.name === '甲' && ui.readingKeyOf(list[0].input) === GOLDEN_KEY &&
        list[2].name === '1992-05-03 巳时 男' && ui.readingKeyOf(list[2].input) === V1_AS_V2_KEY, json(list.map((e) => [e.id, e.name]))];
    });
    check('导入的条目和 v5 的格式完全一样（id lib-<毫秒>、input 是 v5 的字段、没有 openedAt）', () => {
      const list = JSON.parse(s.getItem('ziwei-pro.library'));
      return [list.every((e) => /^lib-\d+$/.test(e.id) && Object.keys(e).join(',') === 'id,name,input' && Object.keys(e.input).join(',') === V5_INPUT_FIELDS &&
        typeof e.input.isLeap === 'boolean' && typeof e.input.year === 'number' && typeof e.input.longitude === 'string'), json(list)];
    });
    check('已有的条目原样不动；记下 ziwei-pro.v6 = 1', () => {
      const list = JSON.parse(s.getItem('ziwei-pro.library'));
      return [json(list[1]) === json(fx.storage['ziwei-pro.library'][0]) && s.getItem('ziwei-pro.v6') === '1', s.getItem('ziwei-pro.v6')];
    });
    check('只增不改：除命盘库和 ziwei-pro.v6 之外，所有键的值一个字节都没变', () => {
      const after = s.dump();
      const changed = Object.keys(Object.assign({}, before, after)).filter((k) => k !== 'ziwei-pro.library' && k !== 'ziwei-pro.v6' && before[k] !== after[k]);
      return [changed.length === 0, changed.join(',')];
    });
    check('导入后每个条目的对话和报告仍能按 key 读到', () => {
      const list = api.library.list();
      const recs = list.map((e) => api.readings.load(ui.readingKeyOf(e.input)));
      return [recs.every(Boolean) && recs[0].report.text === '## 一、命宫\n\n示例报告正文。' && recs[2].report.text === '旧版的完整报告正文。', json(recs.map((r) => r && r.thread.length))];
    });
    check('再跑一次不新增（有 v6 标记）', () => {
      const r = api.importV5Once();
      return [r.added.length === 0 && api.library.list().length === 3, json(r)];
    });
    check('去掉 v6 标记再跑也不新增（按 key 去重）', () => {
      s.removeItem('ziwei-pro.v6');
      const r = mk(s, clock(1763600000000)).importV5Once();
      return [r.added.length === 0 && JSON.parse(s.getItem('ziwei-pro.library')).length === 3 && s.getItem('ziwei-pro.v6') === '1', json(r)];
    });
    check('导入过之后删光命盘库，再跑也不会把盘加回来', () => {
      const api3 = mk(s, clock(1763700000000));
      for (const e of api3.library.list()) api3.library.remove(e.id);
      const r = api3.importV5Once();
      return [r.added.length === 0 && api3.library.list().length === 0, json(r)];
    });
  }
  {
    check('命盘库为空、只有上次命盘和一条解读记录 → 导入后命盘库有这张盘，记录按 key 读得到', () => {
      const s = memoryStorage({
        'ziwei-pro.lastChart.v1': JSON.stringify(fx.storage['ziwei-pro.lastChart.v1']),
        'ziwei-pro.readings.v2': JSON.stringify({ [GOLDEN_KEY]: fx.storage['ziwei-pro.readings.v2'][GOLDEN_KEY] })
      });
      const api = mk(s, clock(1763500000000));
      const r = api.importV5Once();
      const list = api.library.list();
      return [r.added.length === 1 && list.length === 1 && list[0].name === '甲' && api.readings.load(ui.readingKeyOf(list[0].input)) !== null, json(list)];
    });
    check('只有解读记录（没有上次命盘）→ 从 key 还原生辰，称呼取记录里存的', () => {
      const s = memoryStorage({ 'ziwei-pro.readings.v2': JSON.stringify(fx.storage['ziwei-pro.readings.v2']) });
      const api = mk(s, clock(1763500000000));
      api.importV5Once();
      const list = api.library.list();
      return [list.length === 2 && list.map((e) => e.id).join() === 'lib-1763000200000,lib-1763000100000' &&
        list[0].name === '甲' && ui.readingKeyOf(list[0].input) === GOLDEN_KEY &&
        list[1].name === '1990-06-15 申时 男' && ui.readingKeyOf(list[1].input) === DEFAULT_KEY, json(list.map((e) => [e.id, e.name]))];
    });
    check('没有对话也没有报告的记录、认不出的 key 不导入', () => {
      const s = memoryStorage({ 'ziwei-pro.readings.v2': JSON.stringify({
        [GOLDEN_KEY]: { thread: [], report: null, studioTab: 'chat', name: '', updatedAt: 1763000000000 },
        'not|a|key': { thread: [{ role: 'user', content: '问' }], report: null, studioTab: 'chat', name: '', updatedAt: 1763000000000 }
      }) });
      const r = mk(s, clock(1763500000000)).importV5Once();
      return [r.added.length === 0 && s.getItem('ziwei-pro.library') === null && s.getItem('ziwei-pro.v6') === '1', json(r)];
    });
    check('命盘库已满 60 张时不导入，也不挤掉已有的', () => {
      const lib = Array.from({ length: 60 }, (_, i) => ({ id: 'lib-' + (1762000000000 - i), name: '己' + i, input: fx.storage['ziwei-pro.library'][0].input }));
      const s = memoryStorage({ 'ziwei-pro.library': JSON.stringify(lib), 'ziwei-pro.lastChart.v1': JSON.stringify(fx.storage['ziwei-pro.lastChart.v1']) });
      const r = mk(s, clock(1763500000000)).importV5Once();
      return [r.added.length === 0 && s.getItem('ziwei-pro.library') === JSON.stringify(lib), json(r)];
    });
    check('命盘库读不出来（不是 JSON 数组）时不导入、不覆盖', () => {
      const s = memoryStorage({ 'ziwei-pro.library': '{broken', 'ziwei-pro.lastChart.v1': JSON.stringify(fx.storage['ziwei-pro.lastChart.v1']) });
      const r = mk(s, clock(1763500000000)).importV5Once();
      return [r.added.length === 0 && s.getItem('ziwei-pro.library') === '{broken' && s.getItem('ziwei-pro.v6') === null, json(r)];
    });
    check('写不进命盘库时不记 v6 标记（下次再试）', () => {
      const m = memoryStorage({ 'ziwei-pro.lastChart.v1': JSON.stringify(fx.storage['ziwei-pro.lastChart.v1']) });
      const s = Object.assign(Object.create(null), {
        getItem: m.getItem, removeItem: m.removeItem,
        setItem: (k, v) => { if (k === 'ziwei-pro.library') throw new Error('QuotaExceededError'); m.setItem(k, v); }
      });
      const r = mk(s, clock(1763500000000)).importV5Once();
      return [r.added.length === 1 && m.getItem('ziwei-pro.library') === null && m.getItem('ziwei-pro.v6') === null, json(m.dump())];
    });
  }

  /* ---------------------------------------------------------------- */
  section('v6 本机存储：默认实例（window.localStorage）');
  check('vm 里没有 window.localStorage：默认实例读到默认值、写也不抛错', () => {
    const api = ui.localStore;
    api.readings.save(GOLDEN_KEY, { thread: [{ role: 'user', content: '问' }] });
    api.library.add(GOLDEN, '甲');
    return [!!api && api.prefs.autoOpen() === false && api.readings.load(GOLDEN_KEY) === null && api.lastChart.load() === null, ''];
  });
  check('读 window.localStorage 本身抛错（沙箱 iframe）时也不抛错', () => {
    const b = boot(client, (l) => { Object.defineProperty(l.win, 'localStorage', { get() { throw new Error('SecurityError'); }, configurable: true }); });
    const api = b.ui && b.ui.localStore;
    return [!b.err && !!api && api.prefs.autoOpen() === false && api.library.list().length === 0 && api.form.load().year === 1990, b.err && b.err.message];
  });
  check('懒绑定：apply() 之后才出现的 window.localStorage 也读得到', () => {
    const b = boot(client);
    b.loaded.win.localStorage = fixtureStorage(fx);
    const api = b.ui && b.ui.localStore;
    return [!b.err && !!api && api.library.list().length === 1 && api.prefs.autoOpen() === true, b.err && b.err.message];
  });
}
