/**
 * verify/diag-log.mjs — 诊断日志：写到 ~/.dsh/logs/ziwei-workbench/，异步、不挡 Host
 *
 * 2026-12-14 真机：仓库在 iCloud 同步的 ~/Documents 里，interpret-diag.log 被「优化存储」换出，
 * Host 用 appendFileSync 写它时停在同步 open() 上，整个 DSH Host 卡死（面板 Failed to fetch）。
 * spec：docs/specs/2026-12-14_diag-log-off-main-thread.md
 *
 * 运行: node verify/diag-log.mjs
 */
/* 本脚本专门测日志，所以要打开诊断；目录指到临时目录，不碰真实的 ~/.dsh */
process.env.ZIWEI_DIAG = '1';
process.env.ZIWEI_UPDATE_DISABLED = '1';

import { EventEmitter } from 'node:events';
import { existsSync, mkdtempSync, readFileSync, rmSync, statSync, writeFileSync } from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import vm from 'node:vm';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (name, cond, detail) => {
  if (cond) { pass++; console.log(`  ✅ ${name}`); }
  else { fail++; console.log(`  ❌ ${name}${detail ? ' — ' + detail : ''}`); }
};
const section = (t) => console.log(`\n== ${t} ==`);

const tmp = mkdtempSync(join(tmpdir(), 'ziwei-diag-'));
const LOG_DIR = join(tmp, 'nested', 'logs'); /* 故意不存在：要能自己建出来 */
process.env.ZIWEI_LOG_DIR = LOG_DIR;

const plugin = await import(pathToFileURL(join(root, 'index.js')).href + '?v=' + Date.now());
const flush = () => (typeof plugin.flushDiagLogs === 'function' ? plugin.flushDiagLogs() : Promise.resolve());
const read = (f) => { try { return readFileSync(join(LOG_DIR, f), 'utf8'); } catch (e) { return ''; } };

/* 内核（buildRequest 要用），同 verify/sse-hang.mjs */
const sb = { console };
sb.window = sb; sb.globalThis = sb; sb.self = sb;
const cx = vm.createContext(sb);
new vm.Script(readFileSync(join(root, 'engine-built.js'), 'utf8')).runInContext(cx);
new vm.Script(readFileSync(join(root, 'src', 'ziwei-core.js'), 'utf8')).runInContext(cx);
const core = sb.ZWCore;

const makeRes = () => {
  const res = new EventEmitter();
  res.statusCode = 0; res.headers = {}; res.body = ''; res.ended = false;
  res.setHeader = (k, v) => { res.headers[k.toLowerCase()] = v; };
  res.write = (s) => { res.body += s; return true; };
  res.end = (s) => { if (s) res.body += s; res.ended = true; res.emit('finish'); return res; };
  res.flushHeaders = () => {};
  return res;
};
const makeReq = (payload) => {
  const req = new EventEmitter();
  req.url = '/ziwei/interpret';
  setTimeout(() => { req.emit('data', Buffer.from(JSON.stringify(payload))); req.emit('end'); }, 0);
  return req;
};
const llmCtx = {
  get(name) {
    if (name === 'llm') {
      return { stream: () => (async function* () { yield { type: 'text-delta', text: '好' }; yield { type: 'finish', reason: { kind: 'stop' } }; })() };
    }
    if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'p', model: 'm' }) };
    return undefined;
  }
};
const interpretOnce = async () => {
  const res = makeRes();
  await plugin.handleInterpret(llmCtx, core, makeReq({ chartText: '命盘X', mode: 'brief' }), res);
  return res;
};

/* ------------------------------------------------------------------ */
section('1. 源码里没有同步写文件');
{
  const src = readFileSync(join(root, 'index.js'), 'utf8');
  ok('index.js 不含 appendFileSync', !/appendFileSync/.test(src));
  ok('index.js 不含 writeFileSync', !/writeFileSync/.test(src));
}

section('2. 日志目录');
{
  ok('导出 diagLogDir / flushDiagLogs', typeof plugin.diagLogDir === 'function' && typeof plugin.flushDiagLogs === 'function',
    `diagLogDir=${typeof plugin.diagLogDir} flushDiagLogs=${typeof plugin.flushDiagLogs}`);
  const saved = process.env.ZIWEI_LOG_DIR;
  delete process.env.ZIWEI_LOG_DIR;
  const def = typeof plugin.diagLogDir === 'function' ? plugin.diagLogDir() : '';
  process.env.ZIWEI_LOG_DIR = saved;
  ok('默认目录是 ~/.dsh/logs/ziwei-workbench', def === join(homedir(), '.dsh', 'logs', 'ziwei-workbench'), def);
  ok('ZIWEI_LOG_DIR 可以改目录', typeof plugin.diagLogDir === 'function' && plugin.diagLogDir() === LOG_DIR);
}

section('3. 装载日志：异步写到新目录，不碰插件目录');
{
  const pkgLog = join(root, 'host-diag.log');
  const pkgBefore = existsSync(pkgLog) ? statSync(pkgLog).mtimeMs : null;
  const ctx = {
    inject() { return () => {}; },
    get(name) {
      if (name === 'tools') return { register: () => () => {} };
      if (name === 'systemPrompt') return { section: () => () => {}, getSectionOrder: () => 2900 };
      return undefined;
    },
    effect: () => () => {},
    logger: { info() {}, warn() {}, error() {} }
  };
  plugin.apply(ctx);
  ok('apply() 返回时 host-diag.log 还不存在（写入是异步的）', !existsSync(join(LOG_DIR, 'host-diag.log')));
  await flush();
  ok('flush 之后 host-diag.log 在日志目录里，含 apply start', /=== apply start ===/.test(read('host-diag.log')), read('host-diag.log').slice(0, 120));
  const pkgAfter = existsSync(pkgLog) ? statSync(pkgLog).mtimeMs : null;
  ok('插件目录里的 host-diag.log 没被改动', pkgBefore === pkgAfter, `before=${pkgBefore} after=${pkgAfter}`);
}

section('4. 解读日志');
{
  const res = await interpretOnce();
  ok('解读正常结束（done）', /event: done/.test(res.body), res.body.slice(0, 160));
  await flush();
  ok('interpret-diag.log 多了一行 interpret mode=brief', /interpret mode=brief model=p\/m/.test(read('interpret-diag.log')), read('interpret-diag.log').slice(0, 160));
  ok('插件目录里没有新建 interpret-diag.log 的写入', !existsSync(join(root, 'interpret-diag.log')) || statSync(join(root, 'interpret-diag.log')).mtimeMs < Date.now() - 60000);
}

section('5. 超过 512KB 重写');
{
  writeFileSync(join(LOG_DIR, 'interpret-diag.log'), 'x'.repeat(600 * 1024));
  await interpretOnce();
  await flush();
  const size = statSync(join(LOG_DIR, 'interpret-diag.log')).size;
  ok('interpret-diag.log 超限后被重写', size < 4096, `size=${size}`);
  writeFileSync(join(LOG_DIR, 'host-diag.log'), 'x'.repeat(600 * 1024));
  plugin.apply({ inject() { return () => {}; }, get: () => undefined, effect: () => () => {}, logger: { info() {}, warn() {}, error() {} } });
  await flush();
  const hsize = statSync(join(LOG_DIR, 'host-diag.log')).size;
  ok('host-diag.log 超限后被重写', hsize < 64 * 1024, `size=${hsize}`);
}

section('6. 写不进去也不抛、不挡请求');
{
  const blocker = join(tmp, 'a-file');
  writeFileSync(blocker, 'not a dir');
  process.env.ZIWEI_LOG_DIR = join(blocker, 'logs'); /* 父路径是普通文件，mkdir 必然失败 */
  const origWarn = console.warn; const warns = [];
  console.warn = (...a) => { warns.push(a.join(' ')); };
  let threw = null; let res = null;
  try { res = await interpretOnce(); } catch (e) { threw = e; }
  let flushThrew = null;
  try { await flush(); } catch (e) { flushThrew = e; }
  console.warn = origWarn;
  ok('解读照常完成，不抛错', !threw && res && /event: done/.test(res.body), threw ? String(threw) : '');
  ok('flushDiagLogs() 照常 resolve', !flushThrew, flushThrew ? String(flushThrew) : '');
  ok('失败只 console.warn', warns.some((w) => /diag/.test(w)), JSON.stringify(warns));
  /* 失败之后队列还能继续用 */
  process.env.ZIWEI_LOG_DIR = LOG_DIR;
  await interpretOnce();
  await flush();
  ok('前一次失败不影响后面的写入', (read('interpret-diag.log').match(/interpret mode=brief/g) || []).length >= 2, read('interpret-diag.log').slice(0, 200));
}

section('7. ZIWEI_DIAG=0 什么都不写');
{
  const off = join(tmp, 'off');
  process.env.ZIWEI_LOG_DIR = off;
  process.env.ZIWEI_DIAG = '0';
  await interpretOnce();
  await flush();
  process.env.ZIWEI_DIAG = '1';
  ok('日志目录没被创建', !existsSync(off));
}

rmSync(tmp, { recursive: true, force: true });
console.log(`\n${'='.repeat(52)}`);
console.log(`诊断日志自检: ${pass} 通过, ${fail} 失败`);
console.log('='.repeat(52));
process.exit(fail === 0 ? 0 : 1);
