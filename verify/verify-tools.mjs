/**
 * verify/verify-tools.mjs — 用真实 dsh-tools 校验工具定义
 *
 * verify.mjs 里的假 tools 服务 {register: d => …} 不做任何校验，
 * 这正是 output.schema:{type:'json'} 曾经漏过 58/58 全绿的原因。
 * 这里改用真实的 ToolRuntime + SystemPrompt 挂载插件，再用真实的
 * assertSupportedJsonSchema 校验每个已注册的工具定义。
 * （第一轮的 P0 正是因为假 tools 服务不做校验才漏过 58/58 全绿。）
 *
 * 运行: node verify/verify-tools.mjs
 */
import { existsSync, readFileSync, realpathSync } from 'node:fs';
import { delimiter, dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { homedir } from 'node:os';
import { EventEmitter } from 'node:events';
import { resolveRunner, runnerMissingHint } from './runner-path.mjs';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * 定位本机 DSH 安装里的 @deepseek-ai/* 包（真实 ToolRuntime 校验用）。
 * 不写死用户主目录绝对路径：环境变量点名的优先；没有点名时，在 PATH 上的 dsh、常见全局目录和激活中的 profile 里
 * 取版本最新的一份（以前是先找到哪份用哪份，本机留着的旧 DSH 会一直被当成"真实契约"，2026-12-27）。
 * 全部缺失时 verify/all 会把本子套件标成「已跳过」而不是假装通过。
 */
const toolsVersionIn = (dir) => {
  try { return JSON.parse(readFileSync(join(dir, '@deepseek-ai', 'dsh-tools', 'package.json'), 'utf8')).version || ''; } catch (e) { return ''; }
};
/* 0.4.0-rc.1 → [0, 4, 0, 2, 1]：alpha < rc < 正式版 */
const versionKey = (v) => {
  const [core, pre = ''] = String(v).split('-');
  const [tag, n] = pre.split('.');
  return [...core.split('.').map(Number), pre ? (tag === 'rc' ? 2 : 1) : 3, Number(n) || 0];
};
const newerFirst = (a, b) => {
  const x = versionKey(a.version), y = versionKey(b.version);
  for (let i = 0; i < x.length; i++) if (x[i] !== y[i]) return y[i] - x[i];
  return 0;
};
function dshNodeModules() {
  const usable = (dir) => !!dir && existsSync(join(dir, '@deepseek-ai', 'dsh-tools', 'lib', 'index.js'));
  const named = [
    process.env.DSH_NODE_MODULES,
    process.env.DSH_PROFILE_DIR ? join(process.env.DSH_PROFILE_DIR, 'node_modules') : '',
    process.env.DSH_HOME ? join(process.env.DSH_HOME, 'profiles', process.env.DSH_PROFILE || 'desktop', 'node_modules') : ''
  ].find(usable);
  if (named) return named;
  const found = [
    join(homedir(), '.bun', 'install', 'global', 'node_modules'),
    join(homedir(), '.dsh', 'profiles', process.env.DSH_PROFILE || 'desktop', 'node_modules'),
    join(homedir(), '.npm-global', 'lib', 'node_modules')
  ];
  /* PATH 上的 dsh → …/@deepseek-ai/dsh/lib/bin.js；依赖可能嵌在它自己的 node_modules 里，也可能和它平级 */
  for (const dir of String(process.env.PATH || '').split(delimiter)) {
    try {
      const pkg = join(dirname(realpathSync(join(dir, 'dsh'))), '..');
      found.push(join(pkg, 'node_modules'), join(pkg, '..', '..'));
    } catch (e) { /* 这个目录里没有 dsh */ }
  }
  const best = found.filter(usable).map((dir) => ({ dir, version: toolsVersionIn(dir) })).sort(newerFirst)[0];
  return best ? best.dir : '';
}
const NODE_MODULES = dshNodeModules();
const TOOLS_LIB = NODE_MODULES ? join(NODE_MODULES, '@deepseek-ai', 'dsh-tools', 'lib', 'index.js') : '';
const CORDIS_LIB = NODE_MODULES ? join(NODE_MODULES, '@deepseek-ai', 'cordis', 'lib', 'index.js') : '';
const PROMPT_LIB = NODE_MODULES ? join(NODE_MODULES, '@deepseek-ai', 'dsh-system-prompt', 'lib', 'index.js') : '';

let pass = 0, fail = 0;
const ok = (name, cond, detail) => {
  if (cond) { pass++; console.log(`  ✅ ${name}`); }
  else { fail++; console.log(`  ❌ ${name}${detail ? ' — ' + detail : ''}`); }
};

let toolsLib = null;
const SKIP_OK = process.env.ZIWEI_ALLOW_SKIP === '1';
/* 专用跳过退出码: 让聚合器认退出码而不是认文案（文案改了就静默退绿的坑） */
const EXIT_SKIPPED = 3;
let toolsLibError = null;
try { toolsLib = TOOLS_LIB ? await import(pathToFileURL(TOOLS_LIB).href) : null; } catch (e) { toolsLibError = e; toolsLib = null; }
if (!toolsLib) {
  const msg = `无法加载真实 dsh-tools：${String((toolsLibError && toolsLibError.message) || (TOOLS_LIB ? '未知错误' : '本机未找到 @deepseek-ai/dsh-tools'))}`;
  if (SKIP_OK) { console.log(`⚠️  SKIPPED（ZIWEI_ALLOW_SKIP=1）: ${msg}`); process.exit(EXIT_SKIPPED); }
  console.error(`❌ ${msg}`);
  console.error('   真实 ToolRuntime/ToolSchema 校验是拦住"工具静默全部不注册"的唯一哨兵；');
  console.error('   请恢复 DSH 安装，或显式设置 ZIWEI_ALLOW_SKIP=1 表示你接受本次跳过后再跑。');
  process.exit(1);
}
const { assertSupportedJsonSchema } = toolsLib;
/* 说清楚测的是哪一版：本机可能同时装着几份 DSH，旧的那份会先被找到。要换一份，用 DSH_NODE_MODULES 指过去 */
const TOOLS_VERSION = toolsVersionIn(NODE_MODULES) || '未知版本';
console.log(`dsh-tools ${TOOLS_VERSION}（${NODE_MODULES.replace(homedir(), '~')}）`);

/* 真正捕获注册的 ctx */
const registered = new Map();
const routes = new Map();
const promptSections = [];
const warnings = [];

const plugin = await import(pathToFileURL(join(root, 'index.js')).href + '?v=' + Date.now());

/* 真实 ToolRuntime + SystemPrompt：让 dsh-tools 自己的校验真正跑起来 */
let realTools = null;
try {
  const { Context } = await import(pathToFileURL(CORDIS_LIB).href);
  const ToolRuntimeMod = await import(pathToFileURL(TOOLS_LIB).href);
  const SystemPromptMod = await import(pathToFileURL(PROMPT_LIB).href);
  const realCtx = new Context();
  /* 0.4 的 SystemPrompt 要宿主解析过的配置，在裸 Context 里建不起来；注册工具用不到它，建不成就算了 */
  try { new (SystemPromptMod.default || SystemPromptMod)(realCtx, {}); } catch (e) { /* 见上 */ }
  const service = new (ToolRuntimeMod.default || ToolRuntimeMod)(realCtx, {});
  /* 0.3 起工具服务和注册表分开了，要先选一个根注册表（宿主里由 tool-registry-native 这一行做） */
  if (typeof service.setRoot === 'function') {
    const { NativeToolRegistry } = await import(pathToFileURL(join(dirname(TOOLS_LIB), 'pipeline.js')).href);
    service.setRoot(new NativeToolRegistry());
  }
  realTools = service;
} catch (e) {
  console.log(`  ⚠️  这一版的真实 ToolRuntime 没有挂起来（${String(e.message).split('\n')[0]}），工具注册在桩上；只有 schema 校验是真实的`);
}
const MODE = realTools ? '真实 ToolRuntime' : '只校验 schema，没有挂真实 ToolRuntime';

plugin.apply({
  get(name) {
    if (name === 'tools') {
      if (realTools) return realTools;
      return { register: (d) => { registered.set(d.name, d); return () => registered.delete(d.name); } };
    }
    if (name === 'systemPrompt') return { section: (s) => { promptSections.push(s); return () => {}; }, getSectionOrder: () => 2900 };
    if (name === 'webServer') return { register: (r) => { routes.set(r.path, r); return () => routes.delete(r.path); } };
    if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'p', model: 'm' }) };
    if (name === 'llm') return { stream: () => (async function* () { yield { type: 'finish', reason: { kind: 'stop' } }; })() };
    return undefined;
  },
  effect: () => () => {},
  logger: { warn: (m) => warnings.push(m), info: () => {}, error: () => {} }
});

console.log(`== 真实 dsh-tools 契约校验（${TOOLS_VERSION}，${MODE}） ==`);
if (realTools) {
  /* 唯一的真相来源：真实 runtime 自己的 get()，不再依赖桩记录 */
  for (const n of ['ziwei_paipan', 'ziwei_check', 'ziwei_templates', 'ziwei_context']) {
    const d = realTools.get(n);
    if (d) registered.set(n, d);
  }
  /* 0.2 用 schemas() 列出对外可见的工具；0.3 起换成 getAll() */
  const listed = typeof realTools.schemas === 'function' ? realTools.schemas() : realTools.getAll();
  const visible = listed.filter((x) => x.name.startsWith('ziwei_')).length;
  ok('真实 ToolRuntime 里 4 个 ziwei_* 工具均已注册', visible === 4, `实际 ${visible} 个可见`);
}
ok('4 个工具全部注册成功', registered.size === 4, `实际 ${registered.size}: ${[...registered.keys()].join(',')}`);
ok('注册过程零警告', warnings.length === 0, warnings.join(' | '));

/* 逐个用 dsh-tools 自己的校验器验收 */
for (const [name, def] of registered) {
  let paramErr = null, outErr = null;
  try { assertSupportedJsonSchema(def.parameters); } catch (e) { paramErr = e.message; }
  try { assertSupportedJsonSchema(def.output.schema); } catch (e) { outErr = e.message; }
  ok(`${name}: parameters 是受支持的 JSON Schema`, paramErr === null, paramErr);
  ok(`${name}: output.schema 是受支持的 JSON Schema`, outErr === null, outErr);
  ok(`${name}: output.render 返回 ContentBlock[]`, (() => {
    try {
      const blocks = def.output.render({}, { text: 'x' });
      return Array.isArray(blocks) && blocks.length > 0 && blocks.every((b) => b && typeof b.type === 'string');
    } catch (e) { return false; }
  })());
  ok(`${name}: 带 execute 函数`, typeof def.execute === 'function');
}

/* 参数必填项在真实 registry 下不被校验（我们手工构造定义），
   所以插件必须自己兜。这里把"静默兜底"当作回归红线来测。 */
console.log('\n== 缺参必须拒绝，不得静默兜底 ==');
const paipan = registered.get('ziwei_paipan');
const tryCall = async (args) => {
  try { return { ok: true, value: await paipan.execute(args, {}) }; }
  catch (e) { return { ok: false, error: String(e && e.message) }; }
};

const noGender = await tryCall({ date: '1992-05-03', time: '09:30' });
ok('缺 gender → 拒绝（不得默认男命）', noGender.ok === false && /gender/.test(noGender.error), noGender.error || JSON.stringify(noGender.value && noGender.value.text));

const badGender = await tryCall({ date: '1992-05-03', time: '09:30', gender: 'x' });
ok('gender 非法 → 拒绝', badGender.ok === false && /gender/.test(badGender.error), badGender.error);

const noTime = await tryCall({ date: '1992-05-03', gender: 'male' });
ok('缺 time → 拒绝', noTime.ok === false && /钟表时间/.test(noTime.error), noTime.error);

const male = await tryCall({ date: '1992-05-03', time: '09:30', gender: 'male', longitude: 105.97 });
const female = await tryCall({ date: '1992-05-03', time: '09:30', gender: 'female', longitude: 105.97 });
ok('男/女盘确实不同（证明性别真的参与排盘）', male.ok && female.ok && male.value.text !== female.value.text);

/* 晚子时口径：与独立版一致（按当日，不换日） */
/* 晚子时口径必须是「按当日」——用独立版 runner 的命宫主星作为黄金值核对，
   而不是只看文本里有没有出现 '23:30'（那种断言在口径退回换日派时照样通过）。 */
const lateRat = await tryCall({ date: '1985-07-15', time: '23:30', gender: 'male', longitude: 116.4 });
const RUNNER = resolveRunner();
let refSoulMajors = null;
/* 有来源产品 runner 时用它（最强证据）；没有时退回随仓库提交的 fixture。 */
try {
  let ref = null;
  if (RUNNER) {
    const { execFileSync } = await import('node:child_process');
    ref = JSON.parse(execFileSync('node', [RUNNER, '1985-07-15', '23:30', '男', '116.4'], { encoding: 'utf8' }));
  } else {
    const fixtureFile = join(root, 'verify', 'fixtures', 'paipan-reference.json');
    if (existsSync(fixtureFile)) {
      const fixture = JSON.parse(readFileSync(fixtureFile, 'utf8'));
      ref = fixture && fixture.cases ? fixture.cases['1985-07-15T23:30|男|116.4'] : null;
    }
  }
  if (!ref) throw new Error(runnerMissingHint());
  const soul = ref.十二宫.find((x) => x.宫 === '命宫');
  refSoulMajors = (soul.主星 || []).map((x) => String(x).replace(/[（(].*$/, '')).sort().join(',');
} catch (e) { refSoulMajors = null; }
if (refSoulMajors === null) {
  if (SKIP_OK) {
    console.log('  ⚠️  SKIPPED（ZIWEI_ALLOW_SKIP=1）: 晚子时黄金值核对（独立版 runner 不可用）');
  } else {
    fail++;
    console.log('  ❌ 无法核对晚子时口径：独立版 runner 不可用（这会让"口径与来源一致"失去保证）');
  }
} else {
  const m = lateRat.ok ? lateRat.value.text.match(/命宫\([^)]*\)\s*(?:大限[^|]*\|)?\s*([^\n]*)/) : null;
  /* 直接从工具返回的命盘正文里取「命宫(...)」那一行的星曜 */
  const line = (lateRat.value.text.split('\n').find((l) => /^命宫\(/.test(l.trim()) || /(^|\s)命宫\(/.test(l)) || '');
  const got = (line.match(/[\u4e00-\u9fa5]{2}\[[^\]]*\]/g) || [])
    .map((x) => x.replace(/\[.*$/, '')).sort().join(',');
  ok('晚子时默认口径的命宫主星与独立版一致', got === refSoulMajors,
    `ref=[${refSoulMajors}] wb=[${got}] (line=${JSON.stringify(line)})`);
}

/* dayDivide 逃生阀：默认 current，显式 forward 才切流派 */
const def = await tryCall({ date: '1985-07-15', time: '23:30', gender: 'male', longitude: 116.4 });
const fwd = await tryCall({ date: '1985-07-15', time: '23:30', gender: 'male', longitude: 116.4, dayDivide: 'forward' });
ok('dayDivide 默认 current，显式 forward 会排出不同的盘',
  def.ok && fwd.ok && def.value.text !== fwd.value.text,
  def.ok && fwd.ok ? '两盘相同（逃生阀失效）' : (def.error || fwd.error));

/* 黄金用例自检 */
const check = registered.get('ziwei_check');
const goldenRes = await check.execute({}, {});
ok('ziwei_check 报 4/4', goldenRes.ok === true && /4\/4/.test(goldenRes.text), goldenRes.text.slice(0, 120));

console.log(`\n${'='.repeat(52)}`);
console.log(`真实契约自检（dsh-tools ${TOOLS_VERSION}，${MODE}）: ${pass} 通过, ${fail} 失败`);
console.log('='.repeat(52));
process.exit(fail === 0 ? 0 : 1);
