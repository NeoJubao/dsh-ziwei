/**
 * verify/routes-auth.mjs — 路由方法 / 鉴权 / JSON Content-Type 守卫 (A3)
 *
 * 覆盖:
 *  - 6 条路由注册齐全（含 2026-11-20 加的 /ziwei/models）；
 *  - 有 connection 服务: connection.admit 拒绝 → 401/403；GET 写路由 → 405；非 JSON POST → 415；
 *  - 无 connection（非 Web 组合）: Host / Origin / sec-fetch-site fallback fence + 只 warn 一次；
 *  - 合法请求进入 handler 且**不触发 LLM**（/ziwei/interpret 用空命盘，在 llm.stream 之前 400）。
 *
 * 运行: node verify/routes-auth.mjs
 */
import { EventEmitter } from 'node:events';
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
let pass = 0, fail = 0;
const ok = (name, cond, detail) => {
  if (cond) { pass++; console.log(`  ✅ ${name}`); }
  else { fail++; console.log(`  ❌ ${name}${detail ? ' — ' + detail : ''}`); }
};
const section = (t) => console.log(`\n== ${t} ==`);

process.env.ZIWEI_UPDATE_DISABLED = '1'; /* 路由测试不访问 npm registry */
const plugin = await import(pathToFileURL(join(root, 'index.js')).href + '?v=' + Date.now());

/* ---------------- 最小 HTTP 桩 ---------------- */
function makeRes() {
  const res = new EventEmitter();
  res.statusCode = 0; res.headers = {}; res.body = ''; res.ended = false;
  res.setHeader = (k, v) => { res.headers[String(k).toLowerCase()] = v; };
  res.write = (s) => { res.body += s; return true; };
  res.end = (s) => { if (s) res.body += s; res.ended = true; res.emit('finish'); };
  res.flushHeaders = () => {};
  return res;
}
function makeReq({ method = 'POST', headers = {}, body = '{}', url = '/' } = {}) {
  const req = new EventEmitter();
  req.method = method;
  req.url = url;
  req.headers = Object.assign({ host: '127.0.0.1:50922' }, headers);
  setTimeout(() => {
    if (body) req.emit('data', Buffer.from(typeof body === 'string' ? body : JSON.stringify(body)));
    req.emit('end');
  }, 0);
  return req;
}
/* peer：DSH 0.3 起 webServer 准入后作为第三个参数传给 handler；0.2 不传（undefined） */
async function call(routes, path, options, peer) {
  const route = routes.get(path);
  if (!route) throw new Error('路由未注册: ' + path);
  const req = makeReq(options);
  const res = makeRes();
  await route.handler(req, res, peer);
  await new Promise((r) => setTimeout(r, 30)); /* 等 body 事件与异步 handler 收尾 */
  return res;
}
function makeCtx({ connection = null, omit = [], workspaceRegistry = null } = {}) {
  const routes = new Map();
  const logs = [];
  const llmCalls = { count: 0 };
  const injections = [];
  const stats = { toolsRegistered: 0 };
  const ctx = {
    inject(deps, callback) { injections.push(deps); callback(ctx); return () => {}; },
    get(name) {
      if (omit.includes(name)) return undefined;
      if (name === 'webServer') return { register: (r) => { routes.set(r.path, r); return () => {}; } };
      if (name === 'tools') return { register: () => { stats.toolsRegistered++; return () => {}; } };
      if (name === 'systemPrompt') return { section: () => () => {}, getSectionOrder: () => 2900 };
      if (name === 'llm') return {
        stream: () => {
          llmCalls.count++;
          return (async function* () { yield { type: 'finish', reason: { kind: 'stop' } }; })();
        },
        listProviders: () => [{ id: 'deepseek-official', name: 'DeepSeek' }, { id: 'empty-one', name: 'Empty' }, { id: 'broken', name: 'Broken' }],
        listModels: async (id) => {
          if (id === 'broken') throw new Error('provider down');
          if (id === 'empty-one') return [];
          return [{ provider: id, id: 'deepseek-flash', name: 'DeepSeek Flash' }, { provider: id, id: 'deepseek-pro', name: '' }];
        }
      };
      if (name === 'agentDefaultModel') return { currentSelection: () => ({ provider: 'test', model: 'test' }) };
      if (name === 'connection') return connection || undefined;
      if (name === 'workspaceRegistry') return workspaceRegistry || undefined;
      return undefined;
    },
    effect: () => () => {},
    logger: {
      info: (m) => logs.push({ level: 'info', msg: m }),
      warn: (m) => logs.push({ level: 'warn', msg: m }),
      error: (m) => logs.push({ level: 'error', msg: m })
    }
  };
  plugin.apply(ctx);
  return { routes, logs, llmCalls, injections, stats };
}
const ROUTES = ['/ziwei/interpret', '/ziwei/context', '/ziwei/workspace', '/ziwei/version', '/ziwei/models'];

/* ================================================================== *
 * 1. 启动健康日志
 * ================================================================== */
section('1. 健康日志（A1）');
{
  const { logs, injections, stats } = makeCtx();
  ok('服务齐全 → info「注册完成 tools=4 prompt=ok」',
    logs.some((l) => l.level === 'info' && /注册完成 tools=4 prompt=ok/.test(l.msg)),
    JSON.stringify(logs));
  ok('webServer/llm 通过 ctx.inject 按需等待（不再进必需 inject）',
    injections.some((deps) => deps.includes('webServer') && deps.includes('llm')),
    JSON.stringify(injections));
  const { logs: logs2, stats: stats2 } = makeCtx({ omit: ['webServer'] });
  ok('缺 webServer 不再报缺失，4 个工具仍全部注册（P1-3 防回归）',
    !logs2.some((l) => l.level === 'error' && /webServer/.test(l.msg)) && stats2.toolsRegistered === 4,
    JSON.stringify(logs2.filter((l) => l.level === 'error')) + ' tools=' + stats2.toolsRegistered);
  const { logs: logs3 } = makeCtx({ omit: ['tools', 'systemPrompt'] });
  ok('多个缺失服务都出现在 error 里',
    logs3.some((l) => l.level === 'error' && /tools/.test(l.msg) && /systemPrompt/.test(l.msg)),
    JSON.stringify(logs3.filter((l) => l.level === 'error')));
}

/* ================================================================== *
 * 2. 有 connection 服务: admit 鉴权 + 方法 + JSON
 * ================================================================== */
section('2. connection.admit 鉴权');
const connection = {
  requestRejection(req) {
    const cookie = String((req.headers && req.headers.cookie) || '');
    return /cookie/.test(cookie) ? undefined : 401;
  },
  admit(req) {
    const cookie = String((req.headers && req.headers.cookie) || '');
    if (!/cookie/.test(cookie)) return { rejection: 401 };
    if (/nonowner/.test(cookie)) return { peer: { id: 'peer-2', principal: { kind: 'viewer' } } };
    return { peer: { id: 'peer-1', principal: { kind: 'owner' } } };
  }
};
const { routes, llmCalls } = makeCtx({ connection });
ok('注册 5 条 ziwei 路由（含模型列表）', ROUTES.every((p) => routes.has(p)), [...routes.keys()].join(','));

let r = await call(routes, '/ziwei/interpret', { method: 'POST', headers: { 'content-type': 'application/json' } });
ok('无 cookie POST /ziwei/interpret → 401', r.statusCode === 401 && /未授权/.test(r.body), `${r.statusCode} ${r.body}`);
r = await call(routes, '/ziwei/context', { method: 'POST', headers: { 'content-type': 'application/json' } });
ok('无 cookie POST /ziwei/context → 401', r.statusCode === 401, `${r.statusCode} ${r.body}`);
r = await call(routes, '/ziwei/workspace', { method: 'GET', body: '' });
ok('无 cookie GET /ziwei/workspace → 401', r.statusCode === 401, `${r.statusCode} ${r.body}`);

r = await call(routes, '/ziwei/interpret', { method: 'POST', headers: { cookie: 'session=cookie; role=nonowner', 'content-type': 'application/json' }, body: '{}' });
ok('非 owner Peer → 403（与 /api 精确 Fetch 路由同口径）', r.statusCode === 403 && /所有者/.test(r.body), `${r.statusCode} ${r.body}`);

r = await call(routes, '/ziwei/interpret', { method: 'GET', body: '' });
ok('GET /ziwei/interpret → 405 且 Allow: POST', r.statusCode === 405 && r.headers.allow === 'POST', `${r.statusCode} allow=${r.headers.allow}`);
r = await call(routes, '/ziwei/workspace', { method: 'POST', headers: { cookie: 'session=cookie' } });
ok('POST /ziwei/workspace → 405 且 Allow: GET', r.statusCode === 405 && r.headers.allow === 'GET', `${r.statusCode} allow=${r.headers.allow}`);

r = await call(routes, '/ziwei/context', { method: 'POST', headers: { cookie: 'session=cookie' } });
ok('已授权但非 JSON Content-Type → 415', r.statusCode === 415 && /application\/json/i.test(r.body), `${r.statusCode} ${r.body}`);

r = await call(routes, '/ziwei/context', { method: 'POST', headers: { cookie: 'session=cookie', 'content-type': 'application/json' }, body: '{}' });
ok('合法 POST /ziwei/context 进入 handler（空盘 → 400）', r.statusCode === 400 && /命盘内容为空/.test(r.body), `${r.statusCode} ${r.body}`);

r = await call(routes, '/ziwei/interpret', { method: 'POST', headers: { cookie: 'session=cookie', 'content-type': 'application/json' }, body: '{}' });
ok('合法 POST /ziwei/interpret 进入 handler 且未触发 LLM（空盘 → 400）',
  r.statusCode === 400 && /命盘内容为空/.test(r.body) && llmCalls.count === 0,
  `${r.statusCode} ${r.body} llmCalls=${llmCalls.count}`);

/* 2026-12-08（spec 2026-12-08_novice-feedback §3.1）：/ziwei/handoff 不再注册 */
ok('/ziwei/handoff 不在路由表里', !routes.has('/ziwei/handoff'), [...routes.keys()].join(','));

r = await call(routes, '/ziwei/version', { method: 'GET', body: '' });
ok('无 cookie GET /ziwei/version → 401', r.statusCode === 401, `${r.statusCode} ${r.body}`);

r = await call(routes, '/ziwei/version', { method: 'POST', headers: { cookie: 'session=cookie' } });
ok('POST /ziwei/version → 405 且 Allow: GET', r.statusCode === 405 && r.headers.allow === 'GET', `${r.statusCode} allow=${r.headers.allow}`);

r = await call(routes, '/ziwei/version', { method: 'GET', headers: { cookie: 'session=cookie' }, body: '' });
ok('带 cookie GET /ziwei/version → 200（测试环境禁用外网，返回当前版本）', (() => {
  try {
    const j = JSON.parse(r.body);
    const pkg = JSON.parse(readFileSync(join(root, 'package.json'), 'utf8'));
    return r.statusCode === 200 && j.ok === true && j.current === pkg.version && j.disabled === true && j.latest === null;
  } catch (e) { return false; }
})(), `${r.statusCode} ${r.body}`);

r = await call(routes, '/ziwei/workspace', { method: 'GET', headers: { cookie: 'session=cookie' }, body: '' });
ok('带 cookie GET /ziwei/workspace → 200 JSON', (() => {
  try { return r.statusCode === 200 && JSON.parse(r.body).ok === true; } catch (e) { return false; }
})(), `${r.statusCode} ${r.body}`);

/* ================================================================== *
 * 3. 无 connection: fallback fence
 * ================================================================== */
section('3. 无 connection 的 fallback fence');
const { routes: fbRoutes, logs: fbLogs } = makeCtx();

r = await call(fbRoutes, '/ziwei/context', {
  method: 'POST',
  headers: { host: '127.0.0.1:50922', origin: 'https://evil.example', 'content-type': 'application/json' },
  body: '{}'
});
ok('跨站 Origin → 403', r.statusCode === 403 && /来源不可信/.test(r.body), `${r.statusCode} ${r.body}`);

r = await call(fbRoutes, '/ziwei/context', {
  method: 'POST',
  headers: { host: 'evil.example:8080', 'content-type': 'application/json' },
  body: '{}'
});
ok('非 loopback Host → 403', r.statusCode === 403, `${r.statusCode} ${r.body}`);

r = await call(fbRoutes, '/ziwei/context', {
  method: 'POST',
  headers: { host: '127.0.0.1:50922', 'sec-fetch-site': 'cross-site', 'content-type': 'application/json' },
  body: '{}'
});
ok('sec-fetch-site: cross-site → 403', r.statusCode === 403, `${r.statusCode} ${r.body}`);

r = await call(fbRoutes, '/ziwei/workspace', { method: 'GET', headers: { host: '127.0.0.1:50922' }, body: '' });
ok('loopback Host GET /ziwei/workspace → 200', r.statusCode === 200 && JSON.parse(r.body).ok === true, `${r.statusCode} ${r.body}`);

r = await call(fbRoutes, '/ziwei/workspace', { method: 'GET', headers: {}, body: '' });
ok('无 Host 视为本机 → 200', r.statusCode === 200, `${r.statusCode} ${r.body}`);

r = await call(fbRoutes, '/ziwei/context', {
  method: 'POST',
  headers: { host: '127.0.0.1:50922', origin: 'http://127.0.0.1:50922', 'content-type': 'application/json' },
  body: '{}'
});
ok('同源 Origin + loopback Host 放行进入 handler（空盘 → 400）', r.statusCode === 400 && /命盘内容为空/.test(r.body), `${r.statusCode} ${r.body}`);

/* 模型列表（面板的模型选择用）：GET，只读；列不出模型的提供方不出现 */
r = await call(fbRoutes, '/ziwei/models', { method: 'GET', headers: { host: '127.0.0.1:50922' }, body: '' });
{
  let j = null;
  try { j = JSON.parse(r.body); } catch (e) { j = null; }
  ok('GET /ziwei/models → 200，{ ok, providers, default }', r.statusCode === 200 && !!j && j.ok === true && Array.isArray(j.providers), `${r.statusCode} ${r.body}`);
  ok('只列出有模型的提供方；模型没有名字时用 id；出错的提供方跳过，不影响别的',
    !!j && JSON.stringify(j.providers) === JSON.stringify([{ id: 'deepseek-official', name: 'DeepSeek', models: [{ id: 'deepseek-flash', name: 'DeepSeek Flash' }, { id: 'deepseek-pro', name: 'deepseek-pro' }] }]),
    j ? JSON.stringify(j.providers) : r.body);
  ok('default 是 DSH 当前的默认模型', !!j && JSON.stringify(j.default) === JSON.stringify({ provider: 'test', model: 'test' }), j ? JSON.stringify(j.default) : '');
}
r = await call(fbRoutes, '/ziwei/models', { method: 'POST', headers: { host: '127.0.0.1:50922', 'content-type': 'application/json' }, body: '{}' });
ok('POST /ziwei/models → 405', r.statusCode === 405, `${r.statusCode} ${r.body}`);
r = await call(fbRoutes, '/ziwei/models', { method: 'GET', headers: { host: 'evil.example:8080' }, body: '' });
ok('非 loopback Host 读模型列表 → 403', r.statusCode === 403, `${r.statusCode} ${r.body}`);

const fallbackWarns = fbLogs.filter((l) => l.level === 'warn' && /connection/.test(l.msg));
ok('fallback 警告只 warn 一次', fallbackWarns.length === 1, `warn=${fallbackWarns.length} ${JSON.stringify(fallbackWarns)}`);

/* ================================================================== *
 * 4. DSH 0.3：webServer 已准入，把 Peer 作为第三个参数传给 handler
 *    0.3 删掉了 connection.requestRejection；在插件自己的 Context 里调
 *    connection.admit 会抛「cannot get property "connection.authentication"
 *    without inject」（2026-12-14 用 0.3.0-rc.1 真实包复现）。官方口径：
 *    网络 handler 使用 WebServer 选定的 Peer，不重复准入。
 *    spec：docs/specs/2026-12-14_dsh-03-route-peer.md
 * ================================================================== */
section('4. DSH 0.3：webServer 传入 Peer');
const admitCalls = { count: 0 };
const connection03 = {
  admit() {
    admitCalls.count++;
    throw new Error('cannot get property "connection.authentication" without inject');
  }
};
const { routes: routes03, llmCalls: llm03, logs: logs03 } = makeCtx({ connection: connection03 });
const OWNER = { id: 'peer-owner', principal: { kind: 'owner' } };
const VIEWER = { id: 'peer-viewer', principal: { kind: 'viewer' } };
const JSON_POST = () => ({ method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
const PLAIN_GET = () => ({ method: 'GET', body: '' });
const jsonOk = (res) => { try { return JSON.parse(res.body).ok === true; } catch (e) { return false; } };

r = await call(routes03, '/ziwei/models', PLAIN_GET(), OWNER);
ok('owner Peer GET /ziwei/models → 200', r.statusCode === 200 && jsonOk(r), `${r.statusCode} ${r.body}`);
r = await call(routes03, '/ziwei/interpret', JSON_POST(), OWNER);
ok('owner Peer POST /ziwei/interpret 进入 handler 且未触发 LLM（空盘 → 400）',
  r.statusCode === 400 && /命盘内容为空/.test(r.body) && llm03.count === 0,
  `${r.statusCode} ${r.body} llmCalls=${llm03.count}`);
r = await call(routes03, '/ziwei/context', JSON_POST(), OWNER);
ok('owner Peer POST /ziwei/context 进入 handler（空盘 → 400）', r.statusCode === 400 && /命盘内容为空/.test(r.body), `${r.statusCode} ${r.body}`);
r = await call(routes03, '/ziwei/version', PLAIN_GET(), OWNER);
ok('owner Peer GET /ziwei/version → 200', r.statusCode === 200 && jsonOk(r), `${r.statusCode} ${r.body}`);
r = await call(routes03, '/ziwei/workspace', PLAIN_GET(), OWNER);
ok('owner Peer GET /ziwei/workspace → 200', r.statusCode === 200 && jsonOk(r), `${r.statusCode} ${r.body}`);
ok('带 Peer 时不再调用 connection.admit（不重复准入）', admitCalls.count === 0, `admit 调用 ${admitCalls.count} 次`);

r = await call(routes03, '/ziwei/interpret', JSON_POST(), VIEWER);
ok('非 owner Peer → 403「仅允许本机所有者会话调用」', r.statusCode === 403 && /所有者/.test(r.body), `${r.statusCode} ${r.body}`);
r = await call(routes03, '/ziwei/models', PLAIN_GET(), { id: 'peer-without-principal' });
ok('Peer 没有 principal → 403（按非 owner 拒绝）', r.statusCode === 403 && /所有者/.test(r.body), `${r.statusCode} ${r.body}`);

r = await call(routes03, '/ziwei/interpret', PLAIN_GET(), OWNER);
ok('owner Peer GET /ziwei/interpret → 405 且 Allow: POST', r.statusCode === 405 && r.headers.allow === 'POST', `${r.statusCode} allow=${r.headers.allow}`);
r = await call(routes03, '/ziwei/context', { method: 'POST', headers: {}, body: '{}' }, OWNER);
ok('owner Peer 非 JSON POST → 415', r.statusCode === 415, `${r.statusCode} ${r.body}`);

/* 宿主没传 Peer、admit 又抛异常：照旧拒绝（403），但要把原因说出来 */
r = await call(routes03, '/ziwei/models', PLAIN_GET());
ok('无 Peer 且 admit 抛异常 → 403', r.statusCode === 403, `${r.statusCode} ${r.body}`);
ok('admit 抛异常时 logger.warn 写明原因',
  logs03.some((l) => l.level === 'warn' && /admit/.test(l.msg) && /without inject/.test(l.msg)),
  JSON.stringify(logs03.filter((l) => l.level === 'warn')));

/* ================================================================== *
 * 5. 当前工作区的目录
 *    0.2 / 0.3 的 Workspace 自己带 path；0.4 删掉了它，目录由默认环境给出
 *    （2026-12-27 用 0.4.0-rc.1 真实宿主复现：target 里没有 cwd）。
 *    spec：docs/specs/2026-12-27_dsh-04-compat.md §3.1
 * ================================================================== */
section('5. /ziwei/workspace 的目录');
const targetOf = async (workspaceRegistry) => {
  const { routes: rs } = makeCtx({ connection: connection03, workspaceRegistry });
  const res = await call(rs, '/ziwei/workspace', PLAIN_GET(), OWNER);
  let body = {};
  try { body = JSON.parse(res.body); } catch (e) { /* 断言里会看到 */ }
  return { status: res.statusCode, target: body.target || {}, raw: res.body };
};
const WS_OLD = [
  { id: 'w1', title: '旧的', path: '/work/old', updatedAt: '2026-12-01T00:00:00.000Z' },
  { id: 'w2', title: '新的', path: '/work/new', updatedAt: '2026-12-20T00:00:00.000Z' }
];
const WS_04 = [
  { id: 'w1', title: '旧的', defaultEnvironmentId: 'env-old', updatedAt: '2026-12-01T00:00:00.000Z' },
  { id: 'w2', title: '新的', defaultEnvironmentId: 'env-new', updatedAt: '2026-12-20T00:00:00.000Z' }
];
const ENV_DIRS = { 'env-old': '/work/old', 'env-new': '/work/new' };

let w = await targetOf({ list: () => WS_OLD });
ok('0.2 / 0.3：取最近活动的工作区，cwd 是它的 path',
  w.status === 200 && w.target.workspaceId === 'w2' && w.target.cwd === '/work/new', w.raw);
w = await targetOf({ list: () => WS_04, environments: { mainDirectory: (id) => ENV_DIRS[id] } });
ok('0.4：没有 path，cwd 是默认环境的主目录',
  w.status === 200 && w.target.workspaceId === 'w2' && w.target.cwd === '/work/new', w.raw);
w = await targetOf({ list: () => WS_04, environments: { mainDirectory: () => { throw new Error('unknown environment'); } } });
ok('读环境抛错：仍是 200，cwd 是空串，id 和标题照给',
  w.status === 200 && w.target.workspaceId === 'w2' && w.target.title === '新的' && w.target.cwd === '', w.raw);
w = await targetOf({ list: () => WS_04 });
ok('既没有 path 也没有 environments：cwd 是空串', w.status === 200 && w.target.workspaceId === 'w2' && w.target.cwd === '', w.raw);

console.log(`\n${'='.repeat(52)}`);
console.log(`路由守卫自检: ${pass} 通过, ${fail} 失败`);
console.log('='.repeat(52));
process.exit(fail === 0 ? 0 : 1);
