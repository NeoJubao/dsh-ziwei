/* ================================================================
 * 28-cast：起课——小六壬时课（spec：docs/specs/2026-12-03_xiaoliuren-cast.md）
 *
 * 首页长按浑天仪或点「起一课」时用。课只由时刻决定：同一个时辰里起多少次都是同一课，所以这里全是纯函数，
 * 不碰星图、不碰存储。星图只负责把算好的结果演出来（src/sky.js 的 cast）。
 *
 * 口径：
 *   - 时刻是设备的本地钟表时间，不做真太阳时校正。
 *   - 月、日取当天的农历；闰月按月份的数字算（闰六月当六月）。
 *   - 23:00 到次日 01:00 都是子时；23:00–24:00 仍用当天的农历日（和排盘默认的晚子时口径一致）。
 *   - 六神按 大安、留连、速喜、赤口、小吉、空亡 编号 0–5。从大安起正月数到本月，从月上落点起初一数到本日，
 *     从日上落点起子时数到本时。
 * ================================================================ */

/* 起一课。ms：时刻（毫秒）。返回 { at, lunar, branch, steps: [月上, 日上, 时上], result }；
   算不出来（不是时间、农历表范围之外）时返回 null。branch：时辰的地支，子 = 0。 */
function castAt(ms) {
  if (typeof ms !== 'number' || !isFinite(ms)) return null;
  const dt = new Date(ms);
  const at = { y: dt.getFullYear(), m: dt.getMonth() + 1, d: dt.getDate(), h: dt.getHours(), mi: dt.getMinutes() };
  let l = null;
  try { l = scopeLunar({ y: at.y, m: at.m, d: at.d }); } catch (e) { l = null; }
  if (!l || !(l.month >= 1) || !(l.day >= 1)) return null;
  const branch = E.timeIndexFromHourMinute(at.h, at.mi) % 12;
  const a = (l.month - 1) % 6;
  const b = (a + l.day - 1) % 6;
  const c = (b + branch) % 6;
  return { at: at, lunar: { month: l.month, day: l.day, isLeap: !!l.isLeap }, branch: branch, steps: [a, b, c], result: c };
}

/* 六神的文字：键名逐个写出来（自检按 '键名' 查字典键有没有被引用，不能拼）。
   等级的色调：good（上上、上吉、中吉）/ flat（中平）/ bad（中下、下下）；等级是工作台加的标注，不是古诀原文。 */
const CAST_ZHI = ['子', '丑', '寅', '卯', '辰', '巳', '午', '未', '申', '酉', '戌', '亥'];
const CAST_NAME_KEYS = ['castName0', 'castName1', 'castName2', 'castName3', 'castName4', 'castName5'];
const CAST_GRADE_KEYS = ['castGrade0', 'castGrade1', 'castGrade2', 'castGrade3', 'castGrade4', 'castGrade5'];
const CAST_VERSE_KEYS = ['castVerse0', 'castVerse1', 'castVerse2', 'castVerse3', 'castVerse4', 'castVerse5'];
const CAST_TEXT_KEYS = ['castText0', 'castText1', 'castText2', 'castText3', 'castText4', 'castText5'];
const CAST_TONES = ['good', 'flat', 'good', 'bad', 'good', 'bad'];

function castHourText(branch) {
  return t('castHour', { zhi: CAST_ZHI[branch] });
}

/* 给界面用的文字：{ title, steps: [月, 日, 时 三步], name, grade, tone, verse, text, line } */
function castView(cast) {
  if (!cast || !cast.steps || !cast.lunar) return null;
  const from = [birthLunarMonthText(cast.lunar.month, cast.lunar.isLeap), birthLunarDayText(cast.lunar.day), castHourText(cast.branch)];
  const i = cast.result;
  const verse = t(CAST_VERSE_KEYS[i]), text = t(CAST_TEXT_KEYS[i]);
  return {
    title: t('castTitle', { hour: castHourText(cast.branch) }),
    steps: cast.steps.map(function (s, k) { return from[k] + ' → ' + t(CAST_NAME_KEYS[s]); }),
    name: t(CAST_NAME_KEYS[i]), grade: t(CAST_GRADE_KEYS[i]), tone: CAST_TONES[i],
    verse: verse, text: text, line: t('castLine', { verse: verse, text: text })
  };
}

/* 带给紫微师的引用：{ label, text }，交给 store.ask 的 quote。text 是三行，中间不能有空行
   （80-assistant 的气泡按最后一个空行把引用和问题切开）。 */
function castQuote(cast) {
  const v = castView(cast);
  if (!v) return null;
  return {
    label: v.title + ' · ' + v.name,
    text: [
      t('castQuoteTime', {
        date: scopeIso(cast.at), hour: castHourText(cast.branch),
        month: birthLunarMonthText(cast.lunar.month, cast.lunar.isLeap), day: birthLunarDayText(cast.lunar.day)
      }),
      t('castQuoteSteps', { a: v.steps[0], b: v.steps[1], c: v.steps[2] }),
      t('castQuoteMeaning', { name: v.name, grade: v.grade, line: v.line })
    ].join('\n')
  };
}

/* 只发给模型的说明：放在时间卡「本轮聚焦」的位置（请求里问题的最前面），不进对话气泡。
   这是给模型的规矩，不是界面文字，所以不进字典，和 24-scope 的 scopeRequest 一样直接写中文。
   里面同时提到「大限」和「流年」：Host 的 buildRequest 按这两个词猜提问意图，两个都在时它不再另加一段聚焦。 */
const CAST_FOCUS = '【本轮聚焦】命主刚在工作台起了一课小六壬（见下面的引用）。这一课由工作台按起课的时刻算出，以引用为准，不要重算，也不要另起一课。' +
  '读法：课看这件事眼下的势，命盘看命主这段时间的底子；先读课，再对照文末「当前定位」里的流日和流月，并结合当前大限和流年；' +
  '课和盘的说法不一致时照实都写出来，不要硬凑成一个结论。';
const CAST_FOCUS_ASKED = '命主要问的事在引用后面。事情是什么时候的不清楚时，先按眼前说，并在结尾问一句是什么时候的事。';
const CAST_FOCUS_OPEN = '命主还没说具体想问的事：先用三五句话读这一课和今天的流日，再问命主想问哪件事、大概是什么时候的事；这一轮不展开长文。';
const CAST_NO_SCOPE = '【当前定位】今天不在这张盘能排的范围里，没有流月和流日可以对照。';

/* 带课提问时交给 store.ask 的 scope：{ contextBlock, focusLine }。
   contextBlock 是本月的流月和今天的流日两段定位（大限和流年在命盘文本里本来就有）；h 是这张盘今天的运限，
   排不出来时给一句说明（请求体只在有 contextBlock 时才带 focusLine）。hasQuestion：命主有没有写要问的事。 */
function castScope(chart, h, when, hasQuestion) {
  const blocks = [];
  if (chart && h) {
    /* 流日的定位里已经先带了它所在的流月（spec 2026-12-14_assistant-chart-layer），这里取流日这一份就是两段 */
    let r = null;
    try { r = scopeRequest(chart, h, 'daily', when); } catch (e) { r = null; }
    if (r && r.contextBlock) blocks.push(r.contextBlock);
  }
  return {
    contextBlock: blocks.length ? blocks.join('\n\n') : CAST_NO_SCOPE,
    focusLine: CAST_FOCUS + (hasQuestion ? CAST_FOCUS_ASKED : CAST_FOCUS_OPEN)
  };
}

ZWUI.cast = { castAt: castAt, castView: castView, castQuote: castQuote, castScope: castScope };
