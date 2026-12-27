#!/usr/bin/env node
/**
 * scripts/host-smoke.mjs — 在真实的 DSH 宿主里冒烟（spec 2026-12-27_dsh-04-compat §3.5）
 *
 *   node scripts/host-smoke.mjs --dsh <目录>        用已经装好的 DSH（含 node_modules/@deepseek-ai/dsh 的目录，或 dsh 包自己的目录）
 *   node scripts/host-smoke.mjs --install <版本>    先从 npm 装一份到临时目录（0.4.0-rc.1、next …），再测它
 *   --keep                                          跑完保留临时目录（排查用）
 *
 * verify/ 里的自检用的是桩，宿主改了接口它们照样全绿。这里启动真的 `dsh web`，检查：
 *   插件没有因为版本范围被跳过；4 个工具注册在真实的工具服务里，ziwei_check 4/4；面板的 client 模块进了页面；
 *   没有凭据是 401；五条路由；/ziwei/workspace 有目录；一次提问经真实的 llm 服务流式答完。
 *
 * engines.dsh 不含这个版本时，记一项失败，再用放宽了范围的临时副本把其余的跑完：
 * 分得清是「只差改声明」还是「真的坏了」。
 *
 * 不碰 ~/.dsh：DSH_HOME、诊断日志都在临时目录。模型是本机的假服务，不发外部请求（--install 除外，它要访问 npm）。
 * 需要 PATH 上有 pnpm（`dsh plugin add` 用它）。任何一项失败，退出码是 1。
 */
import { spawn, spawnSync } from 'node:child_process';
import { cpSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import http from 'node:http';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '..');
const PKG = JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8'));
const START_MS = 60000;
const PROBE_MS = 20000;

/* ---------------- 参数 ---------------- */
const argv = process.argv.slice(2);
const option = (name) => { const i = argv.indexOf(name); return i >= 0 ? argv[i + 1] : undefined; };
const keep = argv.includes('--keep');
const usage = (msg) => { console.error(`${msg}\n用法：node scripts/host-smoke.mjs --dsh <目录> | --install <版本> [--keep]`); process.exit(2); };
const dshArg = option('--dsh');
const installArg = option('--install');
if (!dshArg === !installArg) usage('--dsh 和 --install 要给且只给一个');
if (installArg && !/^[\w.-]+$/.test(installArg)) usage(`版本写法不对：${installArg}`);

/* ---------------- 结果 ---------------- */
let pass = 0, fail = 0;
const ok = (name, cond, detail) => {
  if (cond) { pass++; console.log(`  ✅ ${name}`); }
  else { fail++; console.log(`  ❌ ${name}${detail ? ' — ' + String(detail).slice(0, 600) : ''}`); }
  return !!cond;
};
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const work = mkdtempSync(join(tmpdir(), 'ziwei-smoke-'));
let host = null;
let model = null;

/* ---------------- 假模型：OpenAI 兼容的流式接口 ---------------- */
const ANSWER = ['命宫', '在丑', '，先稳后发。'];
function startModel() {
  const requests = [];
  const server = http.createServer((req, res) => {
    let body = '';
    req.on('data', (c) => { body += c; });
    req.on('end', () => {
      if (!String(req.url).endsWith('/chat/completions')) { res.end('{}'); return; }
      const asked = JSON.parse(body);
      requests.push(asked);
      res.writeHead(200, { 'content-type': 'text/event-stream' });
      const send = (choices, extra) => res.write(`data: ${JSON.stringify(Object.assign({ id: 'smoke', object: 'chat.completion.chunk', created: 1, model: asked.model, choices }, extra))}\n\n`);
      for (const content of ANSWER) send([{ index: 0, delta: { role: 'assistant', content }, finish_reason: null }]);
      send([{ index: 0, delta: {}, finish_reason: 'stop' }]);
      send([], { usage: { prompt_tokens: 10, completion_tokens: 5, total_tokens: 15 } });
      res.end('data: [DONE]\n\n');
    });
  });
  return new Promise((r) => server.listen(0, '127.0.0.1', () => r({ server, requests, port: server.address().port })));
}

/* ---------------- 探针插件：在宿主里看真实的服务 ---------------- */
const PROBE = `
import { writeFileSync } from 'node:fs';
export const name = 'ziwei-smoke-probe';
export const inject = ['tools', 'workspaceRegistry'];
const NAMES = ['ziwei_paipan', 'ziwei_check', 'ziwei_templates', 'ziwei_context'];
export function apply(ctx) {
  const out = { tools: [], check: '', workspace: '', error: '' };
  const find = (n) => { try { return ctx.tools.get(n); } catch { return undefined; } };
  (async () => {
    const until = Date.now() + ${PROBE_MS / 2};
    while (Date.now() < until && !NAMES.every(find)) await new Promise((r) => setTimeout(r, 100));
    out.tools = NAMES.filter(find);
    const check = find('ziwei_check');
    if (check) out.check = (await check.execute({}, {})).text;
    out.workspace = (await ctx.workspaceRegistry.create(process.env.ZIWEI_SMOKE_WORKSPACE)).id;
  })().catch((e) => { out.error = String((e && e.stack) || e); })
    .finally(() => writeFileSync(process.env.ZIWEI_SMOKE_OUT, JSON.stringify(out)));
}
`;
function writeProbe(dir) {
  mkdirSync(dir, { recursive: true });
  writeFileSync(join(dir, 'package.json'), JSON.stringify({
    name: 'ziwei-smoke-probe', version: '0.0.0', private: true, type: 'module', exports: { '.': './index.js', './package.json': './package.json' },
    dsh: { manifestVersion: 1, bundle: { patch: './cordis.patch.yml' } }
  }));
  writeFileSync(join(dir, 'cordis.patch.yml'), "- insert:\n    - id: ziwei-smoke-probe\n      name: 'ziwei-smoke-probe'\n");
  writeFileSync(join(dir, 'index.js'), PROBE);
}

/* ---------------- 放宽了版本范围的插件副本 ---------------- */
function relaxedCopy() {
  const dir = join(work, 'plugin');
  cpSync(ROOT, dir, { recursive: true, filter: (src) => !/[\\/](\.git|node_modules|dist|docs)$/.test(src) });
  writeFileSync(join(dir, 'package.json'), JSON.stringify(Object.assign({}, PKG, { engines: Object.assign({}, PKG.engines, { dsh: '*' }) }), null, 2));
  return dir;
}

/* ---------------- DSH 在哪 ---------------- */
function resolveDsh() {
  let base = dshArg ? resolve(dshArg) : join(work, 'dsh');
  if (installArg) {
    mkdirSync(base, { recursive: true });
    writeFileSync(join(base, 'package.json'), '{"private":true}');
    console.log(`安装 @deepseek-ai/dsh@${installArg} …`);
    const r = spawnSync('npm', ['install', '--no-audit', '--no-fund', '--loglevel=error', `@deepseek-ai/dsh@${installArg}`],
      { cwd: base, encoding: 'utf8', shell: process.platform === 'win32' });
    if (r.status !== 0) throw new Error('npm install 失败：' + String(r.stderr || r.error).slice(0, 800));
  }
  const nested = join(base, 'node_modules', '@deepseek-ai', 'dsh');
  if (existsSync(join(nested, 'package.json'))) base = nested;
  const bin = join(base, 'lib', 'bin.js');
  if (!existsSync(bin)) throw new Error(`这里没有 DSH：${base}`);
  return { bin, version: JSON.parse(readFileSync(join(base, 'package.json'), 'utf8')).version };
}

async function stopHost() {
  if (!host || host.exitCode !== null || host.signalCode !== null) return;
  const gone = new Promise((r) => host.once('exit', r));
  host.kill('SIGTERM');
  await Promise.race([gone, sleep(5000)]);
  if (host.exitCode === null && host.signalCode === null) { host.kill('SIGKILL'); await gone; }
}

async function main() {
  const dsh = resolveDsh();
  console.log(`== 真实宿主冒烟：DSH ${dsh.version}，插件 ${PKG.version}（engines.dsh ${PKG.engines.dsh}） ==`);
  model = await startModel();
  const workspaceDir = join(work, 'workspace');
  mkdirSync(workspaceDir);
  writeProbe(join(work, 'probe'));
  const probeOut = join(work, 'probe.json');
  const env = Object.assign({}, process.env, {
    DSH_HOME: join(work, 'home'), DSH_TELEMETRY_DISABLED: '1', ZIWEI_LOG_DIR: join(work, 'logs'), ZIWEI_UPDATE_DISABLED: '1',
    ZIWEI_SMOKE_OUT: probeOut, ZIWEI_SMOKE_WORKSPACE: workspaceDir, ZIWEI_SMOKE_KEY: 'smoke'
  });
  const overlay = join(work, 'model.yml');
  writeFileSync(overlay, `- id: llm-pi-ai
  config:
    providers:
      ziwei-smoke:
        apiKeyEnv: ZIWEI_SMOKE_KEY
        api: openai-completions
        baseURL: http://127.0.0.1:${model.port}/v1
        models:
          - id: smoke-model
            contextWindow: 64000
            maxTokens: 8192
`);
  const add = (dir) => spawnSync(process.execPath, [dsh.bin, 'plugin', '--profile', 'web', 'add', `link:${dir}`], { cwd: work, env, encoding: 'utf8' });
  let added = add(ROOT);
  const rejected = added.status !== 0 && /incompatible with dsh/.test(added.stderr + added.stdout);
  ok(`engines.dsh 包含 ${dsh.version}`, !rejected, PKG.engines.dsh);
  if (rejected) {
    console.log('  … 改用放宽了范围的临时副本接着测');
    added = add(relaxedCopy());
  }
  if (!ok('dsh plugin add（本插件）', added.status === 0, added.stderr || added.stdout)) return;
  added = add(join(work, 'probe'));
  if (!ok('dsh plugin add（探针）', added.status === 0, added.stderr || added.stdout)) return;

  let log = '';
  host = spawn(process.execPath, [dsh.bin, 'web', '--patch', overlay, '--no-open', '--port', '0'], { cwd: work, env, stdio: ['ignore', 'pipe', 'pipe'] });
  host.stdout.on('data', (c) => { log += c; });
  host.stderr.on('data', (c) => { log += c; });
  const tail = () => log.replace(/token=[\w-]+/g, 'token=…').slice(-600);
  let entry = null;
  for (const until = Date.now() + START_MS; Date.now() < until && !entry && host.exitCode === null; await sleep(200)) {
    entry = /https?:\/\/127\.0\.0\.1:\d+\/\?token=[\w-]+/.exec(log);
  }
  if (!ok('宿主启动并给出访问地址', !!entry, tail())) return;
  ok('启动时没有跳过插件', !/incompatible with dsh/.test(log), tail());

  for (const until = Date.now() + PROBE_MS; Date.now() < until && !existsSync(probeOut); await sleep(200));
  await sleep(100);
  const probe = existsSync(probeOut) ? JSON.parse(readFileSync(probeOut, 'utf8')) : { tools: [], check: '', workspace: '', error: '探针没有写出结果' };
  ok('4 个 ziwei_* 工具都在真实的工具服务里', probe.tools.length === 4, probe.tools.join(',') + ' ' + probe.error);
  ok('ziwei_check 4/4', /4\/4/.test(probe.check), probe.check || probe.error);

  const url = new URL(entry[0]);
  const login = await fetch(url, { redirect: 'manual' });
  const cookie = login.headers.getSetCookie().map((c) => c.split(';')[0]).join('; ');
  const call = async (path, init = {}) => {
    const res = await fetch(url.origin + path, Object.assign({}, init, { headers: Object.assign({ cookie, origin: url.origin }, init.headers) }));
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch (e) { json = null; }
    return { status: res.status, text, json, detail: `${res.status} ${text.slice(0, 300)}` };
  };
  const post = (path, body) => call(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

  let r = await call('/');
  ok('页面里有面板的 client 模块', r.status === 200 && r.text.includes(PKG.name), r.status);
  const bare = await fetch(url.origin + '/ziwei/models');
  ok('没有凭据 → 401', bare.status === 401, bare.status);
  r = await call('/ziwei/version');
  ok('/ziwei/version', r.status === 200 && r.json && r.json.current === PKG.version, r.detail);
  r = await call('/ziwei/models');
  ok('/ziwei/models 列出已接入的模型', r.status === 200 && r.json && r.json.providers.some((p) => p.id === 'ziwei-smoke' && p.models.some((m) => m.id === 'smoke-model')), r.detail);
  r = await call('/ziwei/workspace');
  const target = (r.json && r.json.target) || {};
  /* 注册表存的是物理路径（macOS 的临时目录是个符号链接），只比最后一段 */
  ok('/ziwei/workspace 给出工作区和目录', r.status === 200 && target.workspaceId === probe.workspace && /[\\/]workspace$/.test(target.cwd || ''), r.detail);
  r = await post('/ziwei/context', { chartText: '冒烟', fullText: '冒烟用的命盘文字' });
  ok('/ziwei/context', r.status === 200 && r.json && r.json.ok === true, r.detail);
  r = await post('/ziwei/interpret', {});
  ok('/ziwei/interpret 空盘 → 400，不调模型', r.status === 400 && model.requests.length === 0, r.detail);
  r = await post('/ziwei/interpret', { chartText: '冒烟用的命盘文字', question: '你好', model: { provider: 'ziwei-smoke', model: 'smoke-model' } });
  const frames = [...r.text.matchAll(/^event: (\S+)$/gm)].map((m) => m[1]);
  const done = /event: done\ndata: (.*)/.exec(r.text);
  ok('/ziwei/interpret 经真实的 llm 服务流式答完', r.status === 200 && frames[0] === 'start' && frames.filter((f) => f === 'delta').length >= 2 &&
    !!done && JSON.parse(done[1]).text === ANSWER.join(''), r.text.slice(-500));
  ok('模型收到了问题和命盘', model.requests.length === 1 && /你好/.test(JSON.stringify(model.requests[0].messages)) && /冒烟用的命盘文字/.test(JSON.stringify(model.requests[0].messages)));
}

try {
  await main();
} catch (e) {
  ok('冒烟跑完没有抛错', false, (e && e.stack) || e);
} finally {
  await stopHost();
  if (model) { model.server.closeAllConnections(); model.server.close(); }
  if (keep) console.log(`临时目录保留在 ${work}`);
  else rmSync(work, { recursive: true, force: true, maxRetries: 3 });
}
console.log(`\n${'='.repeat(52)}\n真实宿主冒烟: ${pass} 通过, ${fail} 失败\n${'='.repeat(52)}`);
process.exitCode = fail === 0 && pass > 0 ? 0 : 1;
