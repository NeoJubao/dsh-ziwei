/* 20-util：小工具。ZWUI 收纯函数，后面的文件往上挂；27-zwui 把它暴露成 window.ZWUi 供自检用。 */
const ZWUI = {};

/* 档位按面板实测宽度（docs/ui-contract/layout.md「档位」）：
 *   MID  = SIDE_MIN + GUTTER + BOARD_MIN + PAGE_PAD_X                  = 244 + 16 + 420 + 40       = 720
 *   WIDE = ASSISTANT_W + SIDE_MIN + GUTTER + BOARD_COMFORT + PAGE_PAD_X = 360 + 244 + 16 + 520 + 40 = 1180
 * 首帧还没量到宽度（<= 0）按窄档。体检脚本核对这里的两个字面量等于公式。 */
function tierOf(panelW) {
  if (!(panelW > 0)) return 'narrow';
  if (panelW >= 1180) return 'wide';
  if (panelW >= 720) return 'mid';
  return 'narrow';
}
ZWUI.tierOf = tierOf;

/* 紫微师面板和主区域怎么分这块面板（ADR-0006，数值见 layout.md §4.1）。纯函数。
   asLayoutOf(panelW, prefs, open)   prefs = { asWidth: 拖出来的宽度 | null, asWide: 是否放大 }（store 的 prefs，可以是 null）
   docked    只有宽档且面板开着才并排（占一列）；其余时候它浮在上面，不占宽度
   width     并排时紫微师的宽度（px）：放大 → 面板的 56%；拖过 → 拖出来的宽度（夹在 min 和 max 之间，不改写偏好）；
             否则默认 = 面板的 30%，夹在 360–560，并给主区域留够两栏的 820
   min / max 可拖的范围：360 到「面板宽 − 440」（主区域最窄 440，用窄档排法）
   def       默认宽度（「恢复默认」之后的宽度）
   total     面板宽（取整）
   wide      放大着（并排时才算）
   mainTier  主区域（顶栏、命盘页、报告页）的档位：并排时按「面板宽 − 紫微师宽」算，否则就是整块面板的档位
   不是宽档时 width / min / max / def 都是 0（浮出的宽度由样式定） */
const AS_W_MIN = 360;
const AS_W_DEF_MAX = 560;
const AS_W_DEF_RATIO = 0.30;
const AS_W_WIDE_RATIO = 0.56;
const AS_MAIN_COMFORT = 820;
const AS_MAIN_MIN = 440;
/* 存下来的宽度：正数才算数（取整），否则是 null = 自动 */
function asWidthPrefOf(v) {
  return typeof v === 'number' && isFinite(v) && Math.round(v) > 0 ? Math.round(v) : null;
}
ZWUI.asWidthPrefOf = asWidthPrefOf;
function asLayoutOf(panelW, prefs, open) {
  const tier = tierOf(panelW);
  if (tier !== 'wide') return { docked: false, width: 0, min: 0, max: 0, def: 0, total: Math.max(0, Math.round(panelW) || 0), wide: false, mainTier: tier };
  const p = prefs || {};
  const within = function (v, lo, hi) { return Math.max(lo, Math.min(hi, v)); };
  const total = Math.round(panelW);
  const min = AS_W_MIN;
  const max = Math.max(min, total - AS_MAIN_MIN);
  const def = Math.min(within(Math.round(total * AS_W_DEF_RATIO), min, AS_W_DEF_MAX), Math.max(min, total - AS_MAIN_COMFORT));
  const own = asWidthPrefOf(p.asWidth);
  const enlarged = p.asWide === true;
  const width = enlarged ? within(Math.round(total * AS_W_WIDE_RATIO), min, max) : own === null ? def : within(own, min, max);
  const docked = !!open;
  return { docked: docked, width: width, min: min, max: max, def: def, total: total, wide: docked && enlarged, mainTier: docked ? tierOf(total - width) : tier };
}
ZWUI.asLayoutOf = asLayoutOf;

/* 外观偏好只有三个值：dark（默认）/ light / auto（跟随 DSH）。别的一律按 dark。 */
function themePrefOf(v) {
  return v === 'light' || v === 'auto' ? v : 'dark';
}
ZWUI.themePrefOf = themePrefOf;

/* 根节点 data-theme 的值：auto 时看宿主是不是深色（body[data-ds-dark-theme]，由调用方读了传进来） */
function resolveTheme(pref, hostDark) {
  const p = themePrefOf(pref);
  if (p === 'auto') return hostDark ? 'dark' : 'light';
  return p;
}
ZWUI.resolveTheme = resolveTheme;

/* 模型选择：{ provider, model } 两个都是 1–200 字的字符串才算数（和 Host 的 pickModelOverride 同一个口径），否则是 null = 跟随 DSH 默认 */
function modelPrefOf(v) {
  if (!v || typeof v !== 'object') return null;
  const pick = function (x) { return typeof x === 'string' && x.trim() && x.length <= 200 ? x.trim() : ''; };
  const provider = pick(v.provider), model = pick(v.model);
  return provider && model ? { provider: provider, model: model } : null;
}
ZWUI.modelPrefOf = modelPrefOf;

function sameModel(a, b) {
  return (!a && !b) || (!!a && !!b && a.provider === b.provider && a.model === b.model);
}
ZWUI.sameModel = sameModel;

/* 三方四正：对宫 = +6，三合 = +4 / +8（宫位序号 mod 12）。和 v5 同一个函数。 */
function relatedPalaces(index) {
  const i = +index;
  return { opp: (i + 6) % 12, tri: [(i + 4) % 12, (i + 8) % 12] };
}
ZWUI.relatedPalaces = relatedPalaces;

/* 以下从 v5（src/ui-pro.js 的 ZWUI 和 DEFAULT_FORM）原样搬来，行为不变。
 * v5 的 revealDelta（选宫后详情滚多少）是旧布局专属，v6 不搬。 */

/* ---------------- 默认表单 ---------------- */
const DEFAULT_FORM = {
  name: '', calendar: 'solar', year: 1990, month: 6, day: 15,
  isLeap: false, hour: 15, minute: 30, gender: 'male',
  longitude: '', city: '', place: '', occupation: '',
  /* dayDivide 默认 current（按当日），与紫微师/独立版 iztro runner 一致 */
  settings: { yearDivide: 'normal', monthDivide: 'exact', dayDivide: 'current', fixLeap: true }
};
ZWUI.DEFAULT_FORM = DEFAULT_FORM;

/* ---------------- 出生城市 → 经度 ----------------
 * 城市中心近似经度（东经，0.1°；0.1° ≈ 0.4 分钟真太阳时），按省分组：4 个直辖市、333 个地级市 / 州 / 盟 / 地区、
 * 没有上级地级单位的省直辖市、港澳和台湾六市。自治州、盟、地区用通行的简称（凉山、延边、锡林郭勒、阿里），经度取驻地。
 * v5 的 94 城是当时自编的值，原样保留；其余取自 GeoNames（CC BY 4.0，见 THIRD_PARTY_NOTICES.md 第 6 节）。
 * 用户也可以直接填经度；查不到的按钟表时间排盘并提示。县级在 19-counties 的 COUNTY_TABLE（2026-12-08 起）。 */
const CITY_TABLE = {
  '北京': { '北京': 116.4 },
  '天津': { '天津': 117.2 },
  '上海': { '上海': 121.5 },
  '重庆': { '重庆': 106.5 },
  '河北': {
    '石家庄': 114.5, '唐山': 118.2, '秦皇岛': 119.6, '邯郸': 114.5, '邢台': 114.5, '保定': 115.5, '张家口': 114.9, '承德': 118.0,
    '沧州': 116.9, '廊坊': 116.7, '衡水': 115.7
  },
  '山西': {
    '太原': 112.5, '大同': 113.3, '阳泉': 113.6, '长治': 113.1, '晋城': 112.8, '朔州': 112.4, '晋中': 112.8, '运城': 111.0,
    '忻州': 112.7, '临汾': 111.5, '吕梁': 111.1
  },
  '内蒙古': {
    '呼和浩特': 111.7, '包头': 109.8, '乌海': 106.8, '赤峰': 119.0, '通辽': 122.3, '鄂尔多斯': 109.8, '呼伦贝尔': 119.8,
    '巴彦淖尔': 107.4, '乌兰察布': 113.1, '兴安': 122.1, '锡林郭勒': 116.1, '阿拉善': 105.7
  },
  '辽宁': {
    '沈阳': 123.4, '大连': 121.6, '鞍山': 123.0, '抚顺': 123.9, '本溪': 123.8, '丹东': 124.4, '锦州': 121.1, '营口': 122.2,
    '阜新': 121.7, '辽阳': 123.2, '盘锦': 122.1, '铁岭': 123.8, '朝阳': 120.5, '葫芦岛': 120.8
  },
  '吉林': {
    '长春': 125.3, '吉林': 126.6, '四平': 124.4, '辽源': 125.1, '通化': 125.9, '白山': 126.4, '松原': 124.8, '白城': 122.8,
    '延边': 129.5
  },
  '黑龙江': {
    '哈尔滨': 126.5, '齐齐哈尔': 124.0, '鸡西': 131.0, '鹤岗': 130.3, '双鸭山': 131.1, '大庆': 125.1, '伊春': 128.9, '佳木斯': 130.3,
    '七台河': 131.0, '牡丹江': 129.6, '黑河': 127.5, '绥化': 127.0, '大兴安岭': 124.1
  },
  '江苏': {
    '南京': 118.8, '无锡': 120.3, '徐州': 117.3, '常州': 120.0, '苏州': 120.6, '南通': 120.9, '连云港': 119.2, '淮安': 119.0,
    '盐城': 120.2, '扬州': 119.4, '镇江': 119.5, '泰州': 119.9, '宿迁': 118.3
  },
  '浙江': {
    '杭州': 120.2, '宁波': 121.6, '温州': 120.7, '嘉兴': 120.8, '湖州': 120.1, '绍兴': 120.6, '金华': 119.6, '衢州': 118.9,
    '舟山': 122.2, '台州': 121.4, '丽水': 119.9
  },
  '安徽': {
    '合肥': 117.3, '芜湖': 118.4, '蚌埠': 117.4, '淮南': 117.0, '马鞍山': 118.5, '淮北': 116.8, '铜陵': 117.8, '安庆': 117.0,
    '黄山': 118.3, '滁州': 118.3, '阜阳': 115.8, '宿州': 117.0, '六安': 116.5, '亳州': 115.8, '池州': 117.5, '宣城': 118.8
  },
  '福建': {
    '福州': 119.3, '厦门': 118.1, '莆田': 119.0, '三明': 117.6, '泉州': 118.7, '漳州': 117.7, '南平': 118.2, '龙岩': 117.0,
    '宁德': 119.5
  },
  '江西': {
    '南昌': 115.9, '景德镇': 117.2, '萍乡': 113.9, '九江': 116.0, '新余': 114.9, '鹰潭': 117.0, '赣州': 114.9, '吉安': 115.0,
    '宜春': 114.4, '抚州': 116.3, '上饶': 117.9
  },
  '山东': {
    '济南': 117.0, '青岛': 120.4, '淄博': 118.1, '枣庄': 117.6, '东营': 118.5, '烟台': 121.4, '潍坊': 119.2, '济宁': 116.6,
    '泰安': 117.1, '威海': 122.1, '日照': 119.5, '临沂': 118.4, '德州': 116.4, '聊城': 116.0, '滨州': 118.0, '菏泽': 115.5
  },
  '河南': {
    '郑州': 113.6, '开封': 114.3, '洛阳': 112.5, '平顶山': 113.3, '安阳': 114.4, '鹤壁': 114.3, '新乡': 113.8, '焦作': 113.2,
    '濮阳': 115.0, '许昌': 113.9, '漯河': 114.0, '三门峡': 111.2, '南阳': 112.5, '商丘': 115.7, '信阳': 114.1, '周口': 114.6,
    '驻马店': 114.0, '济源': 112.6
  },
  '湖北': {
    '武汉': 114.3, '黄石': 115.0, '十堰': 110.8, '宜昌': 111.3, '襄阳': 112.1, '鄂州': 114.9, '荆门': 112.2, '孝感': 113.9,
    '荆州': 112.2, '黄冈': 114.9, '咸宁': 114.3, '随州': 113.4, '恩施': 109.5, '仙桃': 113.4, '潜江': 112.9, '天门': 113.2,
    '神农架': 110.7
  },
  '湖南': {
    '长沙': 112.9, '株洲': 113.1, '湘潭': 112.9, '衡阳': 112.6, '邵阳': 111.5, '岳阳': 113.1, '常德': 111.7, '张家界': 110.5,
    '益阳': 112.3, '郴州': 113.0, '永州': 111.6, '怀化': 110.0, '娄底': 112.0, '湘西': 109.7
  },
  '广东': {
    '广州': 113.3, '韶关': 113.6, '深圳': 114.1, '珠海': 113.6, '汕头': 116.7, '佛山': 113.1, '江门': 113.1, '湛江': 110.4,
    '茂名': 110.9, '肇庆': 112.5, '惠州': 114.4, '梅州': 116.1, '汕尾': 115.3, '河源': 114.7, '阳江': 112.0, '清远': 113.0,
    '东莞': 113.8, '中山': 113.4, '潮州': 116.6, '揭阳': 116.4, '云浮': 112.0
  },
  '广西': {
    '南宁': 108.4, '柳州': 109.4, '桂林': 110.3, '梧州': 111.3, '北海': 109.1, '防城港': 108.4, '钦州': 108.7, '贵港': 109.6,
    '玉林': 110.2, '百色': 106.6, '贺州': 111.6, '河池': 108.1, '来宾': 109.2, '崇左': 107.4
  },
  '海南': {
    '海口': 110.3, '三亚': 109.5, '三沙': 112.3, '儋州': 109.6, '五指山': 109.5, '琼海': 110.5, '文昌': 110.8, '万宁': 110.4,
    '东方': 108.7
  },
  '四川': {
    '成都': 104.1, '自贡': 104.8, '攀枝花': 101.7, '泸州': 105.4, '德阳': 104.4, '绵阳': 104.7, '广元': 105.8, '遂宁': 105.6,
    '内江': 105.1, '乐山': 103.8, '南充': 106.1, '眉山': 103.8, '宜宾': 104.6, '广安': 106.6, '达州': 107.5, '雅安': 103.0,
    '巴中': 106.7, '资阳': 104.6, '阿坝': 102.2, '甘孜': 102.0, '凉山': 102.3
  },
  '贵州': {
    '贵阳': 106.6, '六盘水': 104.8, '遵义': 106.9, '安顺': 105.9, '毕节': 105.3, '铜仁': 109.2, '黔西南': 104.9, '黔东南': 108.0,
    '黔南': 107.5
  },
  '云南': {
    '昆明': 102.7, '曲靖': 103.8, '玉溪': 102.5, '保山': 99.2, '昭通': 103.7, '丽江': 100.2, '普洱': 101.0, '临沧': 100.1,
    '楚雄': 101.5, '红河': 103.4, '文山': 104.3, '西双版纳': 100.8, '大理': 100.2, '德宏': 98.6, '怒江': 98.9, '迪庆': 99.7
  },
  '西藏': {
    '拉萨': 91.1, '日喀则': 88.9, '昌都': 97.2, '林芝': 94.4, '山南': 91.8, '那曲': 92.1, '阿里': 80.1
  },
  '陕西': {
    '西安': 108.9, '铜川': 109.0, '宝鸡': 107.2, '咸阳': 108.7, '渭南': 109.5, '延安': 109.5, '汉中': 107.0, '榆林': 109.7,
    '安康': 109.0, '商洛': 109.9
  },
  '甘肃': {
    '兰州': 103.8, '嘉峪关': 98.3, '金昌': 102.2, '白银': 104.2, '天水': 105.7, '武威': 102.6, '张掖': 100.5, '平凉': 106.7,
    '酒泉': 98.5, '庆阳': 107.6, '定西': 104.6, '陇南': 104.9, '临夏': 103.2, '甘南': 102.9
  },
  '青海': {
    '西宁': 101.8, '海东': 102.4, '海北': 101.0, '黄南': 102.0, '海南': 100.6, '果洛': 100.2, '玉树': 97.0, '海西': 97.4
  },
  '宁夏': {
    '银川': 106.2, '石嘴山': 106.4, '吴忠': 106.2, '固原': 106.3, '中卫': 105.2
  },
  '新疆': {
    '乌鲁木齐': 87.6, '克拉玛依': 84.9, '吐鲁番': 89.2, '哈密': 93.5, '昌吉': 87.3, '博尔塔拉': 82.1, '巴音郭楞': 86.2, '阿克苏': 80.3,
    '克孜勒苏': 76.2, '喀什': 76.0, '和田': 79.9, '伊犁': 81.3, '塔城': 83.0, '阿勒泰': 88.1, '石河子': 86.0
  },
  '香港': { '香港': 114.2 },
  '澳门': { '澳门': 113.5 },
  '台湾': {
    '台北': 121.6, '新北': 121.5, '桃园': 121.3, '台中': 120.7, '台南': 120.2, '高雄': 120.3
  }
};
/* 两张表原样挂出去，只给自检核对用（县级表 COUNTY_TABLE 在 19-counties，是生成的） */
ZWUI.CITY_TABLE = CITY_TABLE;
ZWUI.COUNTY_TABLE = COUNTY_TABLE;
const CITY_PROVINCES = Object.keys(CITY_TABLE);
const CITY_LON = {};
const CITY_PROVINCE_OF = {};
CITY_PROVINCES.forEach(function (prov) {
  Object.keys(CITY_TABLE[prov]).forEach(function (nm) { CITY_LON[nm] = CITY_TABLE[prov][nm]; CITY_PROVINCE_OF[nm] = prov; });
});
const CITY_NAMES = Object.keys(CITY_LON);
/* 不带省时能认的名字：和别的省重名的州名（青海的海南）不算，它只在「青海海南」里认 */
const CITY_NAMES_BARE = CITY_NAMES.filter(function (nm) { return !CITY_TABLE[nm] || CITY_PROVINCE_OF[nm] === nm; });

/* names 里在 text 中出现的最长的那个；一样长时取靠后的（「吉林长春」→ 长春）。没有返回 null */
function cityNameIn(text, names) {
  let best = null, bestAt = -1;
  for (let ci = 0; ci < names.length; ci++) {
    const nm = names[ci];
    const at = text.lastIndexOf(nm);
    if (at < 0) continue;
    if (!best || nm.length > best.length || (nm.length === best.length && at > bestAt)) { best = nm; bestAt = at; }
  }
  return best;
}

/* ---------------- 县级（COUNTY_TABLE，19-counties） ----------------
 * 简称：去掉「某某族自治县 / 自治旗」，或结尾的 林区 / 特区 / 新区 / 矿区 / 市 / 县 / 区 / 旗；
 * 剩不到两个字的没有简称（沛县只认全称），和省同名的也不算简称（河南蒙古族自治县不抢「河南」）。 */
/* 民族名后面要跟「族」才算（陵水黎族自治县的「水」、彭水的「水」是地名）；蒙古、哈萨克、锡伯、塔吉克、鄂伦春可以不带 */
const COUNTY_ETH = '蒙古|回|藏|维吾尔|苗|彝|壮|布依|朝鲜|满|侗|瑶|白|土家|哈尼|哈萨克|傣|黎|傈僳|佤|畲|拉祜|水|东乡|纳西|景颇|柯尔克孜|土|达斡尔|仫佬|羌|布朗|撒拉|毛南|仡佬|锡伯|阿昌|普米|塔吉克|怒|鄂温克|德昂|保安|裕固|独龙|鄂伦春|门巴|珞巴|各';
const COUNTY_ETH_RE = new RegExp('((' + COUNTY_ETH + ')族|蒙古|哈萨克|锡伯|塔吉克|鄂伦春)+自治(县|旗)$');
function countyStemOf(name) {
  let st = name.replace(COUNTY_ETH_RE, '');
  if (st === name) st = name.replace(/(林区|特区|新区|矿区|市|县|区|旗)$/, '');
  else if (st.length < 2) st = name.replace(/族?自治(县|旗)$/, '');
  return st.length >= 2 && st !== name && !CITY_TABLE[st] ? st : null;
}

/* 县级索引，第一次用到时才建：recs 是全部县级单位（表里的顺序），keys 是能在文字里找的名字（全称和简称） */
let COUNTY_INDEX = null;
function countyIndex() {
  if (COUNTY_INDEX) return COUNTY_INDEX;
  const recs = [];
  const byKey = {};
  const keys = [];
  const add = function (key, rec, full) {
    if (!byKey[key]) { byKey[key] = { key: key, full: [], stem: [] }; keys.push(byKey[key]); }
    byKey[key][full ? 'full' : 'stem'].push(rec);
  };
  Object.keys(COUNTY_TABLE).forEach(function (prov) {
    Object.keys(COUNTY_TABLE[prov]).forEach(function (pref) {
      Object.keys(COUNTY_TABLE[prov][pref]).forEach(function (name) {
        const rec = { name: name, stem: countyStemOf(name), prov: prov, pref: pref, lon: COUNTY_TABLE[prov][pref][name], label: null };
        recs.push(rec);
        add(name, rec, true);
        if (rec.stem) add(rec.stem, rec, false);
      });
    });
  });
  COUNTY_INDEX = { recs: recs, byKey: byKey, keys: keys };
  return COUNTY_INDEX;
}

/* name 在 text 里有没有一处出现，和 [at, at + len) 不重叠 */
function mentionedApart(text, name, at, len) {
  let from = 0;
  for (;;) {
    const i = text.indexOf(name, from);
    if (i < 0) return false;
    if (i + name.length <= at || i >= at + len) return true;
    from = i + 1;
  }
}

/* 在一段文字里找地方。prov 给了就只在这个省里找。返回
 *   { pref: 地级名 } / { recs: [县级记录…] }（一条是确定的，多条是重名）/ null。
 * 规则（spec 2026-12-08_novice-feedback §3.4）：
 *   1. 县级名字出现了，它所属的地级单位也在别处写着（衡阳耒阳、长春朝阳区）：就是这个县。
 *      简称和自己的地级单位同名的（朝阳县在朝阳市）只在写全称时才算。
 *   2. 否则，县级名字整个落在一个地级名字里的不算（连云港里的「连云」、衡阳里的「衡阳」）。
 *   3. 剩下的县级名字取最长的（一样长时全称优先，再取靠后的）。文字里没有地级名字，或者它把地级名字包在里面
 *      （衡阳县、大理市），就是这个县；和前面写的市对不上的（东莞长安），按市。 */
function placeIn(text, prov) {
  if (!text) return null;
  const idx = countyIndex();
  const prefNames = prov ? Object.keys(CITY_TABLE[prov]) : CITY_NAMES_BARE;
  const pName = cityNameIn(text, prefNames);
  const pAt = pName ? text.lastIndexOf(pName) : -1;
  const inScope = function (r) { return !prov || r.prov === prov; };
  const better = function (c, best) {
    if (!best) return true;
    if (c.len !== best.len) return c.len > best.len;
    if (c.full !== best.full) return c.full;
    return c.at > best.at;
  };
  let tied = null;   // 规则 1
  let loose = null;  // 规则 3
  for (let ki = 0; ki < idx.keys.length; ki++) {
    const k = idx.keys[ki];
    const at = text.lastIndexOf(k.key);
    if (at < 0) continue;
    const len = k.key.length;
    for (let pass = 0; pass < 2; pass++) {
      const full = pass === 0;
      const recs = (full ? k.full : k.stem).filter(inScope);
      if (!recs.length) continue;
      const withPref = recs.filter(function (r) {
        return r.pref && r.pref !== r.prov && prefNames.indexOf(r.pref) >= 0 && (full || r.stem !== r.pref) && mentionedApart(text, r.pref, at, len);
      });
      if (withPref.length) {
        const c = { at: at, len: len, full: full, recs: withPref };
        if (better(c, tied)) tied = c;
      }
      let covered = false;
      for (let ni = 0; ni < prefNames.length && !covered; ni++) {
        const nm = prefNames[ni];
        if (nm.length < len) continue;
        let from = 0;
        for (;;) {
          const i = text.indexOf(nm, from);
          if (i < 0) break;
          if (i <= at && i + nm.length >= at + len) { covered = true; break; }
          from = i + 1;
        }
      }
      if (!covered) {
        const c = { at: at, len: len, full: full, recs: recs };
        if (better(c, loose)) loose = c;
      }
    }
  }
  if (tied) return { recs: tied.recs };
  if (loose && (!pName || (loose.at <= pAt && loose.at + loose.len >= pAt + pName.length))) return { recs: loose.recs };
  return pName ? { pref: pName } : null;
}

/* 整段文字（已去掉「中国」和首尾空白）是哪里：省 / 地级 / 县级 / 查不到。parseBirthplace 和 countyLabelOf 共用。
 * 返回 { pref, prov } / { recs } / { province } / null。 */
function placeOf(raw) {
  const idx = countyIndex();
  /* 整段就是一个县级全称：先认它（河北区、海南区、河南蒙古族自治县不被前面的省名截走） */
  if (idx.byKey[raw] && idx.byKey[raw].full.length) return { recs: idx.byKey[raw].full };
  let prov = null;
  for (let pi = 0; pi < CITY_PROVINCES.length; pi++) {
    if (raw.indexOf(CITY_PROVINCES[pi]) === 0) { prov = CITY_PROVINCES[pi]; break; }
  }
  if (prov) {
    const names = Object.keys(CITY_TABLE[prov]);
    const tail = raw.slice(prov.length).trim();
    const hit = placeIn(tail.replace(/^(省|市|(壮族|回族|维吾尔)?自治区|特别行政区)\s*/, ''), prov);
    if (hit) return hit.pref ? { pref: hit.pref, prov: prov } : hit;
    if (names.length === 1) return { pref: names[0], prov: prov };
    if ((tail === '' || tail === '市') && names.indexOf(prov) >= 0) return { pref: prov, prov: prov };
    return { province: prov };
  }
  const best = placeIn(raw, null);
  if (best) return best.pref ? { pref: best.pref, prov: CITY_PROVINCE_OF[best.pref] } : best;
  let mention = null, mentionAt = -1;
  for (let mi = 0; mi < CITY_PROVINCES.length; mi++) {
    const at = raw.indexOf(CITY_PROVINCES[mi]);
    if (at >= 0 && (mention === null || at < mentionAt)) { mention = CITY_PROVINCES[mi]; mentionAt = at; }
  }
  return mention ? { province: mention } : null;
}

/* 县级单位的显示名：县级市去掉「市」（耒阳），县、旗用全称（衡阳县），区带上地级单位（衡阳珠晖区、北京朝阳区）。
 * 显示名会被存下来、再交回 parseBirthplace，所以要保证它只指这一个地方：简称重名的退回全称（东兴市），
 * 全称也不行的在前面加地级、再加省。 */
function countyLabelOf(rec) {
  if (rec.label) return rec.label;
  const isDistrict = /区$/.test(rec.name);
  const isCity = /市$/.test(rec.name);
  const withPref = (rec.pref || '') + rec.name;
  /* 区和所在的市同名（克拉玛依区）就不再写一遍市名 */
  const tries = isDistrict ? (rec.pref && rec.name.indexOf(rec.pref) === 0 ? [rec.name, withPref] : [withPref])
    : (isCity && rec.stem ? [rec.stem, rec.name, withPref] : [rec.name, withPref]);
  tries.push(rec.prov + (rec.pref && rec.pref !== rec.prov ? rec.pref : '') + rec.name);
  for (let ti = 0; ti < tries.length; ti++) {
    const r = placeOf(tries[ti]);
    if (r && r.recs && r.recs.length === 1 && r.recs[0] === rec) { rec.label = tries[ti]; return rec.label; }
  }
  rec.label = tries[tries.length - 1];
  return rec.label;
}

/* 出生城市框的解析：
 *   empty（不填，按钟表时间）/ city（查到了：地级带所在的省；县级另带 prefecture 和 level: 'county'，city 是显示名）/
 *   number（直接填经度）/ province（只认出了省：范围太大，不给经度，cities 是这个省的城市）/
 *   ambiguous（重名的县级单位，options 是候选 [{ label, value, lon }]，value 交回来就是那一个）/ unknown（查不到）。
 * 以省名开头的只在这个省里找（「北京朝阳」是北京的朝阳区，不是辽宁的朝阳市；省写错了不借用别省的地方）；
 * 只写省名而省里有同名城市的按城市（「吉林」），写成「吉林省」按省；直辖市、港澳只写名字就是它。
 * 不以省名开头的在全表里找；一个地方都没有、但提到了省的，按省。县级怎么认见 placeIn。 */
function parseBirthplace(text) {
  const raw = String(text == null ? '' : text).trim().replace(/^(中华人民共和国|中国)\s*/, '');
  if (!raw) return { kind: 'empty', lon: null, city: null };
  const num = raw.replace(/^东经\s*/, '').replace(/\s*(°|度)?\s*(E|东)?$/i, '');
  if (/^-?\d+(\.\d+)?$/.test(num)) {
    const v = +num;
    return v >= 60 && v <= 140 ? { kind: 'number', lon: v, city: null } : { kind: 'unknown', lon: null, city: null };
  }
  const r = placeOf(raw);
  if (!r) return { kind: 'unknown', lon: null, city: null };
  if (r.pref) return { kind: 'city', lon: CITY_TABLE[r.prov][r.pref], city: r.pref, province: r.prov };
  if (r.province) return { kind: 'province', lon: null, city: null, province: r.province, cities: Object.keys(CITY_TABLE[r.province]) };
  if (r.recs.length === 1) {
    const c = r.recs[0];
    return { kind: 'city', lon: c.lon, city: countyLabelOf(c), province: c.prov, prefecture: c.pref || null, level: 'county' };
  }
  return {
    kind: 'ambiguous', lon: null, city: null,
    options: r.recs.map(function (c) { const label = countyLabelOf(c); return { label: label, value: label, lon: c.lon }; })
  };
}
ZWUI.parseBirthplace = parseBirthplace;

/* 边打边给的候选：[{ label, value, note, lon }]，最多 limit 个（默认 8）。空输入和数字不给。
 * 排序：名字完全相同的（全称或简称）→ 以它开头的 → 包含它的；同一档里地级在前、县级在后，再按表里的顺序。
 * 正好是一个地级单位时，把它下面的县级接在后面（县、县级市、旗在前，区在后）。
 * 只写了省名的，给这个省的城市。前面带着省或市（湖南耒、衡阳耒、北京朝）时，先在这个范围里按后半截找。
 * 整段正好是一个县级全称的排最前（河北区是天津的区）。只有「市 / 县 / 区」这样的字不给。
 * label 是显示名，note 是它在哪（湖南衡阳），value 交回 parseBirthplace 得到的就是这个地方。 */
const CITY_SUGGEST_MAX = 8;
function citySuggest(text, limit) {
  const raw = String(text == null ? '' : text).trim().replace(/^(中华人民共和国|中国)\s*/, '');
  const max = limit > 0 ? Math.floor(limit) : CITY_SUGGEST_MAX;
  if (!raw || /^[-\d.\s°度东经E]+$/i.test(raw) || /^[省市县区旗州盟镇乡村]+$/.test(raw)) return [];
  const idx = countyIndex();
  const out = [];
  const seen = {};
  const push = function (o) {
    if (out.length >= max || seen[o.value]) return;
    seen[o.value] = true;
    out.push(o);
  };
  const ofPref = function (nm) {
    const prov = CITY_PROVINCE_OF[nm];
    const bare = CITY_NAMES_BARE.indexOf(nm) >= 0;
    return { label: nm, value: bare ? nm : prov + nm, note: prov === nm ? '' : prov, lon: CITY_LON[nm] };
  };
  const ofCounty = function (r) {
    const label = countyLabelOf(r);
    const pref = r.pref && r.pref !== r.prov && label.indexOf(r.pref) !== 0 ? r.pref : '';
    return { label: label, value: label, note: (label.indexOf(r.prov) === 0 ? '' : r.prov) + pref, lon: r.lon };
  };
  /* 0 完全相同 / 1 以它开头 / 2 包含 / -1 不沾边 */
  const rankOf = function (q, name, alias) {
    if (name === q || alias === q) return 0;
    const at = name.indexOf(q);
    return at === 0 ? 1 : (at > 0 ? 2 : -1);
  };
  const collect = function (q, prefNames, recs) {
    const tiers = [[], [], []];
    prefNames.forEach(function (nm) { const k = rankOf(q, nm, nm + '市'); if (k >= 0) tiers[k].push(ofPref(nm)); });
    const exactPref = tiers[0].length === 1 ? tiers[0][0].label : null;
    const late = [[], [], []];
    recs.forEach(function (r) { const k = rankOf(q, r.name, r.stem); if (k >= 0) late[k].push(r); });
    for (let k = 0; k < 3; k++) {
      tiers[k].forEach(push);
      late[k].forEach(function (r) { push(ofCounty(r)); });
      if (k === 0 && exactPref) {
        const under = idx.recs.filter(function (r) { return r.pref === exactPref && r.prov === CITY_PROVINCE_OF[exactPref]; });
        under.filter(function (r) { return !/区$/.test(r.name); }).forEach(function (r) { push(ofCounty(r)); });
        under.filter(function (r) { return /区$/.test(r.name); }).forEach(function (r) { push(ofCounty(r)); });
      }
    }
  };
  if (idx.byKey[raw]) idx.byKey[raw].full.forEach(function (r) { push(ofCounty(r)); });
  /* 前面带着省：在省里找后半截；只写了省名的，给这个省的城市 */
  let prov = null;
  for (let pi = 0; pi < CITY_PROVINCES.length; pi++) {
    if (raw.indexOf(CITY_PROVINCES[pi]) === 0) { prov = CITY_PROVINCES[pi]; break; }
  }
  const provTail = prov ? raw.slice(prov.length).trim().replace(/^(省|市|(壮族|回族|维吾尔)?自治区|特别行政区)\s*/, '') : '';
  if (prov && !provTail && !out.length) Object.keys(CITY_TABLE[prov]).forEach(function (nm) { push(ofPref(nm)); });
  /* 前面带着市：只在这个市的县级里找后半截 */
  const head = cityNameIn(raw, prov ? Object.keys(CITY_TABLE[prov]) : CITY_NAMES_BARE);
  const headAt = head ? raw.indexOf(head) : -1;
  const prefTail = head && (headAt === 0 || (prov && raw.slice(prov.length).replace(/^(省|市)/, '').indexOf(head) === 0))
    ? raw.slice(raw.indexOf(head) + head.length).replace(/^市/, '').trim() : '';
  if (head && prefTail) {
    const hp = CITY_PROVINCE_OF[head];
    collect(prefTail, [], idx.recs.filter(function (r) { return r.pref === head && r.prov === hp; }));
  }
  /* 后半截只剩「区」「县」这样的字（河北区）就不按省缩小了 */
  if (prov && provTail && !/^[省市县区旗州盟镇乡村]+$/.test(provTail)) {
    collect(provTail, Object.keys(CITY_TABLE[prov]), idx.recs.filter(function (r) { return r.prov === prov; }));
  }
  collect(raw, CITY_NAMES, idx.recs);
  return out;
}
ZWUI.citySuggest = citySuggest;

/* 命盘库不填名时的自动盘名：有称呼用称呼，否则「公历日期 时辰 性别」。 */
function autoChartName(input, timeName, labels) {
  const x = input || {};
  const nm = String(x.name || '').trim();
  if (nm) return nm;
  const lb = labels || { male: '男', female: '女' };
  const pad = function (n) { return ('0' + (+n || 0)).slice(-2); };
  return [(+x.year || 0) + '-' + pad(x.month) + '-' + pad(x.day), timeName || '', x.gender === 'female' ? lb.female : lb.male]
    .filter(Boolean).join(' ');
}
ZWUI.autoChartName = autoChartName;

/* 两份输入是不是同一张盘：只比会改变命盘的字段（含排盘设置），沿用解读记录 key 的归一化（readingKeyOf 在 21-storage）。 */
function sameBirthInput(a, b) {
  if (!a || !b) return false;
  return readingKeyOf(a) === readingKeyOf(b);
}
ZWUI.sameBirthInput = sameBirthInput;

/* 报告收尾正文。流式增量已累计进 accumulated；done 是本轮全文。
   续写时本轮全文只接在续写前正文 base 之后，不能再接在 accumulated 之后（否则重复）。 */
function mergeReportText(o) {
  const done = String((o && o.done) || '');
  if (o && o.cont) return String(o.base || '') + done;
  return done || String((o && o.accumulated) || '');
}
ZWUI.mergeReportText = mergeReportText;

/* 对话流式写入：host 的 delta 是增量片段。
   new = 另起一个回答气泡；append = 接在本轮气泡后；replace = 用 done 的本轮全文替换本轮气泡。 */
function applyAssistantText(thread, text, mode) {
  const copy = (thread || []).slice();
  const last = copy[copy.length - 1];
  const s = String(text || '');
  if (mode !== 'new' && last && last.role === 'assistant') {
    copy[copy.length - 1] = { role: 'assistant', content: mode === 'replace' ? s : String(last.content || '') + s };
    return copy;
  }
  copy.push({ role: 'assistant', content: s });
  return copy;
}
ZWUI.applyAssistantText = applyAssistantText;

/* 宫位的「宫名 干支」。引擎宫位对象只有 stem/branch，没有 gz 字段。 */
function palaceLabel(p) {
  if (!p) return '';
  return String(p.name || '') + ' ' + String(p.stem || '') + String(p.branch || '');
}
ZWUI.palaceLabel = palaceLabel;

/* 引用宫位时带给模型的文本：宫名 干支 · 主星与辅星名；无星时写空宫。 */
function palaceQuoteText(p, emptyLabel) {
  if (!p) return '';
  const names = [].concat(p.major || [], p.minor || []).map(function (s) { return s && s.name; }).filter(Boolean);
  return palaceLabel(p) + ' · ' + (names.length ? names.join('、') : String(emptyLabel || ''));
}
ZWUI.palaceQuoteText = palaceQuoteText;

/* 报告选段浮动按钮的坐标。按钮绝对定位在可滚动的正文容器内，
   所以视口差之外还要加上容器的滚动量；左/上保留最小边距。 */
function pickPoint(rangeRect, boxRect, scrollTop, scrollLeft) {
  return {
    x: Math.max(80, rangeRect.left - boxRect.left + (scrollLeft || 0)),
    y: Math.max(32, rangeRect.top - boxRect.top + (scrollTop || 0))
  };
}
ZWUI.pickPoint = pickPoint;
