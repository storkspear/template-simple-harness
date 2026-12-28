// 화면 서버. 임시 HOME 과 레포 사본에서 실제 프로세스로 켜서 본다. 실행: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { coreLineCount } from '../tools/lib/harness.mjs';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function setup(t) {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'simple-harness-')));
  const repo = path.join(root, '레포 사본');
  for (const d of ['harness', 'skills', 'tools']) fs.cpSync(path.join(SRC, d), path.join(repo, d), { recursive: true });
  fs.mkdirSync(path.join(repo, 'web'));
  fs.writeFileSync(path.join(repo, 'web', 'index.html'), '<!doctype html><title>화면</title>');
  fs.mkdirSync(path.join(repo, 'web-private'));
  fs.writeFileSync(path.join(repo, 'web-private', 'x.txt'), 'SECRET');
  const home = path.join(root, 'home');
  fs.mkdirSync(home);
  const env = { ...process.env, SIMPLE_HARNESS_HOME: home };
  const child = spawn(process.execPath, [path.join(repo, 'tools', 'serve.mjs')], { env });
  t.after(async () => {
    if (child.exitCode === null && child.signalCode === null) await new Promise((done) => { child.once('exit', done); child.kill(); });
    fs.rmSync(root, { recursive: true, force: true });
  });
  const port = await new Promise((done, fail) => {
    let out = '';
    const timer = setTimeout(() => fail(new Error(`서버가 뜨지 않음: ${out}`)), 8000);
    for (const s of [child.stdout, child.stderr]) s.on('data', (d) => {
      out += d;
      const m = /http:\/\/127\.0\.0\.1:(\d+)/.exec(out);
      if (m) { clearTimeout(timer); done(Number(m[1])); }
    });
    child.once('exit', () => { clearTimeout(timer); fail(new Error(`서버가 꺼짐: ${out}`)); });
  });
  // fetch 는 ../ 를 미리 접어 버리므로 경로를 그대로 보내는 http.request 를 쓴다.
  const call = (url, { method = 'GET', headers, body: sent } = {}) => new Promise((done, fail) => {
    const req = http.request({ host: '127.0.0.1', port, path: url, method, headers, agent: false }, (res) => {
      let body = '';
      res.setEncoding('utf8').on('data', (d) => { body += d; }).on('end', () => done({ status: res.statusCode, headers: res.headers, body }));
    });
    req.on('error', fail).end(sent);
  });
  const api = async () => JSON.parse((await call('/api/harness')).body);
  const edit = (rel, fn) => { const f = path.join(repo, 'harness', rel); fs.writeFileSync(f, fn(fs.readFileSync(f, 'utf8'))); };
  const install = () => assert.equal(spawnSync(process.execPath, [path.join(repo, 'tools', 'install.mjs')], { env }).status, 0);
  return { root, repo, home, port, call, api, edit, install };
}
const snap = (dir) => Object.fromEntries(fs.readdirSync(dir, { recursive: true }).sort().map((r) => {
  const f = path.join(dir, r);
  return [r, fs.statSync(f).isDirectory() ? 'dir' : fs.readFileSync(f).toString('base64')];
}));
const connects = (host, port) => new Promise((done) => {
  const s = net.connect({ host, port, timeout: 2000 });
  const end = (ok) => { s.destroy(); done(ok); };
  s.once('connect', () => end(true)).once('error', () => end(false)).once('timeout', () => end(false));
});

test('API 모양: 정해 둔 키만, 값은 파일 그대로', async (t) => {
  const x = await setup(t);
  const r = await x.call('/api/harness');
  assert.equal(r.status, 200);
  assert.match(r.headers['content-type'], /^application\/json/);
  assert.equal(r.headers['cache-control'], 'no-store');
  const d = JSON.parse(r.body);
  assert.deepEqual(Object.keys(d), ['core', 'coreLines', 'limits', 'teams', 'mcpCatalog', 'harnessSkills', 'installed']);
  assert.equal(d.core, fs.readFileSync(path.join(x.repo, 'harness/core.md'), 'utf8'));
  assert.equal(d.installed, false);
  assert.deepEqual(d.limits, { core: 40, job: 60, team: 30, preload: 150, preloadChars: 3000 });
  const teams = JSON.parse(fs.readFileSync(path.join(x.repo, 'harness/teams.json'), 'utf8')).teams;
  assert.deepEqual(d.teams.map((c) => [c.id, c.name, c.members.map((m) => [m.id, m.name, m.job])]), teams.map((c) => [c.id, c.name, c.members.map((m) => [m.id, m.name, m.job])]));
  const members = d.teams.flatMap((c) => c.members);
  const { skills: catalog } = JSON.parse(fs.readFileSync(path.join(x.repo, 'harness/skills-catalog.json'), 'utf8'));
  for (const m of members) {
    assert.deepEqual(Object.keys(m), ['id', 'name', 'job', 'label', 'when', 'next', 'auto_next', 'model', 'mcp', 'skills', 'preload', 'rules', 'rulesLines']);
    for (const s of [...m.skills, ...m.preload]) {
      assert.deepEqual(Object.keys(s), ['name', 'label', 'use', 'description', 'body']);
      assert.ok(s.body && s.description, s.name);
      assert.deepEqual([s.label, s.use], [catalog[s.name].label, catalog[s.name].use]);
    }
    assert.equal(typeof m.auto_next, 'boolean');
    for (const s of m.mcp) assert.deepEqual(Object.keys(s), ['name', 'label', 'use']);
    assert.equal(m.rulesLines, m.rules.split('\n').length);
  }
  const dev = members.find((m) => m.job === 'developer');
  assert.deepEqual([dev.label, dev.next, dev.auto_next, dev.model, dev.mcp[0].name], ['개발자', 'qa', true, 'inherit', 'context7']);
  assert.match(dev.rules, /^## /);
  // 필요할 때 읽는 것과 미리 싣는 것을 나눠 낸다
  const names = (job) => { const m = members.find((v) => v.job === job); return [m.skills.map((s) => s.name), m.preload.map((s) => s.name)]; };
  assert.deepEqual([names('designer'), names('planner'), names('ops-sales'), names('qa')], [[['ui-ux-pro-max', 'frontend-design'], []], [['create-prd'], []], [[], ['process-doc']], [[], []]]);
  assert.equal(d.coreLines, coreLineCount(d.core)); // 팀원 표를 뺀 줄 수
  assert.ok(d.coreLines < d.core.trimEnd().split('\n').length);
  // 안 쓰는 MCP 까지 목록에 있고, 쓰는 팀원이 맞는다
  const { servers } = JSON.parse(fs.readFileSync(path.join(x.repo, 'harness/mcp-catalog.json'), 'utf8'));
  assert.deepEqual(d.mcpCatalog, Object.entries(servers).map(([name, s]) => ({ name, label: s.label, use: s.use, auth: s.auth, config: s.config, usedBy: members.filter((m) => m.mcp.some((v) => v.name === name)).map((m) => m.id) })));
  assert.deepEqual(d.mcpCatalog.find((s) => s.name === 'context7').usedBy, ['developer-1']);
  assert.deepEqual(d.mcpCatalog.find((s) => s.name === 'notion').usedBy, []);
});

test('요청마다 새로 읽음: 팀을 비우거나 설치하면 다음 요청에 보임', async (t) => {
  const x = await setup(t);
  assert.ok((await x.api()).teams.length > 0);
  x.edit('teams.json', () => '{ "teams": [] }');
  assert.deepEqual((await x.api()).teams, []);
  x.edit('teams.json', () => '{ "teams": [ { "id": "empty", "name": "빈 팀" } ] }');
  assert.deepEqual((await x.api()).teams, [{ id: 'empty', name: '빈 팀', rules: null, members: [] }]);
  x.install();
  assert.equal((await x.api()).installed, true);
});

test('스킬 본문: 레포의 것은 앞 설정을 뗀 본문, 레포에 없으면 null, skills/ 밖은 읽지 않음', async (t) => {
  const x = await setup(t);
  const { harnessSkills } = await x.api();
  assert.deepEqual(harnessSkills.map((s) => s.name), ['team-builder', 'harness-view', 'harness-report']);
  for (const s of harnessSkills) {
    assert.ok(s.description.length > 10 && s.label && s.use, s.name);
    assert.doesNotMatch(s.body, /\{\{|^description:/m);
    if (s.name === 'harness-report') continue; // 하네스 폴더를 고치거나 읽지 않는다
    assert.match(s.body, /^하네스 폴더: /);
    assert.ok(s.body.includes(x.repo.replaceAll('\\', '/')), s.name);
  }
  fs.mkdirSync(path.join(x.repo, 'skills', 'mine'));
  fs.writeFileSync(path.join(x.repo, 'skills', 'mine', 'SKILL.md'), '\uFEFF---\r\nname: mine\r\nallowed-tools: Read\r\n---\r\n## 작업 순서\r\n1. 하나\r\n');
  fs.writeFileSync(path.join(x.repo, 'web-private', 'SKILL.md'), 'SECRET');
  x.edit('jobs/qa.md', (s) => s.replace(/^skills: .*$/m, 'skills: [mine, elsewhere, plugin:thing, ../web-private]'));
  const qa = (await x.api()).teams.flatMap((c) => c.members).find((m) => m.job === 'qa');
  assert.deepEqual(qa.skills, [{ name: 'mine', label: '', use: '', description: '', body: '## 작업 순서\n1. 하나' }, ...['elsewhere', 'plugin:thing', '../web-private'].map((name) => ({ name, label: '', use: '', description: '', body: null }))]);
  // 목록에 적으면 레포에 없는 스킬(~/.claude/skills 의 것)도 표시 이름이 나온다. 하나만 적으면 나머지는 빈 문자열
  x.edit('skills-catalog.json', (s) => { const c = JSON.parse(s); Object.assign(c.skills, { mine: { label: '내 스킬' }, elsewhere: { label: '다른 곳', use: '시험할 때' } }); return JSON.stringify(c); });
  const named = (await x.api()).teams.flatMap((c) => c.members).find((m) => m.job === 'qa').skills;
  assert.deepEqual(named.slice(0, 2).map((s) => [s.label, s.use, s.body === null]), [['내 스킬', '', false], ['다른 곳', '시험할 때', true]]);
  // 설명은 한 줄이거나, 따옴표로 감쌌거나, 여러 줄(> · |)이다
  for (const [text, want] of [['description: 표를 정리한다: 빠르게', '표를 정리한다: 빠르게'], ['description: "따옴표 안"', '따옴표 안'], ['description: >\n  첫 줄\n  둘째 줄\nlicense: MIT', '첫 줄 둘째 줄'], ['description: |-\n  첫 줄\n\n  둘째 줄', '첫 줄 둘째 줄']]) {
    fs.writeFileSync(path.join(x.repo, 'skills', 'mine', 'SKILL.md'), `---\nname: mine\n${text}\n---\n본문\n`);
    const [mine] = (await x.api()).teams.flatMap((c) => c.members).find((m) => m.job === 'qa').skills;
    assert.deepEqual(mine, { name: 'mine', label: '내 스킬', use: '', description: want, body: '본문' });
  }
});

test('읽기 실패: 500 과 까닭을 내고, 고치면 다시 켜지 않아도 됨', async (t) => {
  const x = await setup(t);
  const good = fs.readFileSync(path.join(x.repo, 'harness/teams.json'), 'utf8');
  x.edit('teams.json', () => '{ "teams": [');
  const r = await x.call('/api/harness');
  assert.equal(r.status, 500);
  assert.match(JSON.parse(r.body).error, /teams\.json/);
  x.edit('teams.json', () => good);
  assert.equal((await x.call('/api/harness')).status, 200);
});

test('127.0.0.1 에서만 듣고, 다른 이름의 Host 는 거절', async (t) => {
  const x = await setup(t);
  assert.equal(await connects('127.0.0.1', x.port), true);
  const others = Object.values(os.networkInterfaces()).flat().filter((a) => !a.internal && a.family === 'IPv4').map((a) => a.address);
  for (const host of ['::1', ...others]) assert.equal(await connects(host, x.port), false, host);
  if (!others.length) t.diagnostic('바깥 주소가 없는 컴퓨터라 ::1 만 확인함');
  assert.equal((await x.call('/api/harness', { headers: { host: `evil.example:${x.port}` } })).status, 403);
  assert.equal((await x.call('/api/harness', { headers: { host: `localhost:${x.port}` } })).status, 200);
});

test('쓰는 메서드는 405, 어떤 요청도 파일을 바꾸지 않음', async (t) => {
  const x = await setup(t);
  const before = snap(x.root);
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS']) {
    for (const url of ['/api/harness', '/', '/index.html']) {
      const r = await x.call(url, { method });
      assert.deepEqual([r.status, r.headers.allow], [405, 'GET, HEAD'], `${method} ${url}`);
    }
  }
  assert.equal((await x.call('/api/harness')).status, 200);
  const head = await x.call('/', { method: 'HEAD' });
  assert.deepEqual([head.status, head.body], [200, '']);
  assert.deepEqual(snap(x.root), before);
});

test('화면 파일은 web/ 안에서만', async (t) => {
  const x = await setup(t);
  const home = await x.call('/?v=1');
  assert.deepEqual([home.status, home.headers['content-type']], [200, 'text/html; charset=utf-8']);
  assert.match(home.body, /화면/);
  assert.match(home.headers['content-security-policy'], /default-src 'self'/);
  for (const url of ['/../harness/core.md', '/%2e%2e/harness/core.md', '/..%2fharness%2fcore.md', '/..%5charness%5ccore.md', '/../web-private/x.txt', '/..%2fweb-private/x.txt', '//etc/hosts', '/index.html%00', '/없음.js'.replace('없음', '%EC%97%86'), '/none.js', '/%zz']) {
    const r = await x.call(url);
    assert.equal(r.status, 404, url);
    assert.doesNotMatch(r.body, /SECRET|팀/, url);
  }
});

test('4780 이 쓰는 중이면 다음 번호', async (t) => {
  const busy = net.createServer();
  await new Promise((done) => busy.once('error', done).listen(4780, '127.0.0.1', done)); // 이미 누가 쓰고 있어도 조건은 같다
  t.after(() => busy.close());
  const x = await setup(t);
  assert.ok(x.port > 4780, String(x.port));
  assert.equal((await x.call('/api/harness')).status, 200);
});

const post = (x, body, headers = {}) => x.call('/api/model', { method: 'POST', headers: { origin: `http://127.0.0.1:${x.port}`, 'content-type': 'application/json', ...headers }, body: typeof body === 'string' ? body : JSON.stringify(body) });
const agent = (x, id) => fs.readFileSync(path.join(x.home, '.claude', 'agents', `${id}.md`), 'utf8');

test('모델 바꾸기: 그 직업 파일의 model 값만 바뀌고 나머지는 바이트까지 그대로', async (t) => {
  const x = await setup(t);
  const file = path.join(x.repo, 'harness/jobs/qa.md');
  const body = '## 담당 업무\r\nmodel: haiku\r\n---\r\nmodel: haiku';
  const text = (model) => `\uFEFF---\r\nlabel: 검수\r\nwhen: 볼 때\r\n# model: haiku\r\nmodel: ${model}  # 메모: model: haiku\r\nmcp: []\r\nskills: []\r\n---\r\n${body}`;
  fs.writeFileSync(file, Buffer.concat([Buffer.from(text('inherit')), Buffer.from([0x0A, 0xFF, 0xFE])])); // 끝에 UTF-8 이 아닌 바이트
  const before = snap(x.root);
  for (const model of ['opus', 'haiku', 'sonnet', 'inherit', 'opus']) {
    const r = await post(x, { job: 'qa', model });
    assert.equal(r.status, 200, r.body);
    assert.equal(JSON.parse(r.body).teams.flatMap((c) => c.members).find((m) => m.job === 'qa').model, model);
    assert.deepEqual(fs.readFileSync(file), Buffer.concat([Buffer.from(text(model)), Buffer.from([0x0A, 0xFF, 0xFE])]));
  }
  const after = snap(x.root);
  assert.deepEqual(Object.keys(after), Object.keys(before));
  assert.deepEqual(Object.keys(after).filter((k) => after[k] !== before[k]), [path.relative(x.root, file)]); // 설치 전이면 HOME 에 아무것도 만들지 않는다
});

test('모델 바꾸기: 설치되어 있으면 그 직업의 에이전트 파일에 반영', async (t) => {
  const x = await setup(t);
  x.edit('teams.json', (s) => JSON.stringify({ teams: [...JSON.parse(s).teams, { id: 'more', name: '둘째', members: [{ id: 'qa-2', name: '둘', job: 'qa' }] }] }));
  x.install();
  const before = agent(x, 'qa-1');
  const others = () => { const all = snap(x.home); for (const k of Object.keys(all)) if (/qa-\d\.md$/.test(k)) delete all[k]; return all; };
  const rest = others();
  assert.doesNotMatch(before, /^model:/m);
  assert.equal((await post(x, { job: 'qa', model: 'haiku' })).status, 200);
  for (const id of ['qa-1', 'qa-2']) assert.match(agent(x, id), /^model: haiku$/m);
  assert.deepEqual(others(), rest);
  assert.equal((await post(x, { job: 'qa', model: 'inherit' })).status, 200);
  assert.equal(agent(x, 'qa-1'), before);
});

test('모델 바꾸기: 다른 폴더의 하네스가 설치된 HOME 은 건드리지 않음', async (t) => {
  const x = await setup(t);
  x.install();
  const manifest = path.join(x.home, '.claude/simple-harness/manifest.json');
  fs.writeFileSync(manifest, JSON.stringify({ ...JSON.parse(fs.readFileSync(manifest, 'utf8')), repo: path.join(x.root, '다른 곳') }));
  const before = snap(x.home);
  assert.equal((await post(x, { job: 'qa', model: 'haiku' })).status, 500);
  assert.deepEqual(snap(x.home), before);
});

test('모델 바꾸기: 허용하지 않은 값 · 없는 직업 · 다른 곳에서 온 요청은 거절하고 아무것도 바꾸지 않음', async (t) => {
  const x = await setup(t);
  x.install();
  const before = snap(x.root);
  const ok = { job: 'qa', model: 'haiku' };
  for (const bad of [{ job: 'qa', model: 'gpt' }, { job: 'qa', model: 'haiku\nmcp: [notion]' }, { job: 'qa', model: ['haiku'] }, { job: 'qa' }, { job: 'none', model: 'haiku' }, { job: '../jobs/qa', model: 'haiku' }, { job: '../core', model: 'haiku' }, { job: 'constructor', model: 'haiku' }, { job: ['qa'], model: 'haiku' }, [], null, 1, '{', '', JSON.stringify({ ...ok, pad: 'x'.repeat(2000) })]) {
    const r = await post(x, bad);
    assert.equal(r.status, 400, JSON.stringify(bad));
    assert.ok(JSON.parse(r.body).error);
  }
  for (const [headers, status] of [[{ origin: 'http://evil.example' }, 403], [{ origin: `http://127.0.0.1:${x.port + 1}` }, 403], [{ origin: `https://127.0.0.1:${x.port}` }, 403], [{ origin: 'null' }, 403], [{ origin: `http://evil.example:${x.port}`, host: `evil.example:${x.port}` }, 403], [{ 'content-type': 'text/plain' }, 415], [{ 'content-type': 'application/x-www-form-urlencoded' }, 415], [{ 'content-type': 'text/plain; application/json' }, 415]]) {
    assert.equal((await post(x, ok, headers)).status, status, JSON.stringify(headers));
  }
  assert.equal((await x.call('/api/model', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(ok) })).status, 403); // Origin 이 없음
  for (const method of ['GET', 'PUT', 'DELETE', 'OPTIONS']) {
    const r = await x.call('/api/model', { method });
    assert.deepEqual([r.status, r.headers.allow], [405, 'POST'], method);
  }
  assert.deepEqual(snap(x.root), before);
  assert.equal((await post(x, ok, { origin: `http://localhost:${x.port}`, host: `localhost:${x.port}`, 'content-type': 'application/json; charset=utf-8' })).status, 200);
});

test('모델 바꾸기: 명단에서 바꾼 id 가 사용자의 에이전트와 겹쳐도, 설치된 파일만 바꾸고 사용자의 것은 그대로', async (t) => {
  const x = await setup(t);
  x.install();
  x.edit('teams.json', (s) => s.replace('"qa-1"', '"mine"'));
  fs.writeFileSync(path.join(x.home, '.claude/agents/mine.md'), '내 것');
  const before = snap(x.root);
  assert.equal((await post(x, { job: 'qa', model: 'haiku' })).status, 200);
  assert.deepEqual(changedIn(x, before), [path.join(x.home, '.claude/agents/qa-1.md'), path.join(x.repo, 'harness/jobs/qa.md')].sort());
});

test('직업을 바꾸고 build 하지 않은 팀원은 설치할 때의 직업을 따르고, model 한 줄만 바뀜', async (t) => {
  const x = await setup(t);
  addMember(x, 'two');
  x.install();
  x.edit('teams.json', (s) => s.replace(/("id":"two".*?"job":)"qa"/, '$1"developer"'));
  assert.equal(JSON.parse(fs.readFileSync(path.join(x.repo, 'harness/teams.json'), 'utf8')).teams.at(-1).members[0].job, 'developer');
  x.edit('jobs/qa.md', (s) => `${s}- 아직 build 하지 않은 줄\n`); // 본문을 다시 만들면 드러난다
  const was = agent(x, 'two');
  const file = (id) => path.join(x.home, `.claude/agents/${id}.md`);
  let before = snap(x.root);
  assert.equal((await post(x, { job: 'developer', model: 'haiku' })).status, 200);
  assert.deepEqual(changedIn(x, before), [file('developer-1'), path.join(x.repo, 'harness/jobs/developer.md')].sort());
  assert.equal(agent(x, 'two'), was);
  before = snap(x.root);
  assert.equal((await post(x, { job: 'qa', model: 'opus' })).status, 200);
  assert.deepEqual(changedIn(x, before), [file('qa-1'), file('two'), path.join(x.repo, 'harness/jobs/qa.md')].sort());
  assert.equal(agent(x, 'two'), was.replace(/^(description: .*\n)/m, '$1model: opus\n'));
  assert.equal((await post(x, { job: 'qa', model: 'sonnet' })).status, 200);
  assert.equal(agent(x, 'two'), was.replace(/^(description: .*\n)/m, '$1model: sonnet\n'));
});

// ── 재설계 상황표의 모델 바꾸기(4 · 6 · 7 · 8 · 9) ──
// before 뒤에 바뀐 파일. 생기거나 없어진 것이 있으면 실패
const changedIn = (x, before) => {
  const after = snap(x.root);
  assert.deepEqual(Object.keys(after), Object.keys(before));
  return Object.keys(after).filter((k) => after[k] !== before[k]).map((k) => path.join(x.root, k)).sort();
};
const addMember = (x, id) => x.edit('teams.json', (s) => JSON.stringify({ teams: [...JSON.parse(s).teams, { id: 'more', name: '둘째', members: [{ id, name: '둘', job: 'qa' }] }] }));

test('상황 6: 같은 직업의 둘째 에이전트 파일이 읽기 전용이면 500, 직업 파일과 두 에이전트 모두 이전 모델', async (t) => {
  const x = await setup(t);
  addMember(x, 'qa-2');
  x.install();
  const file = path.join(x.home, '.claude/agents/qa-2.md');
  fs.chmodSync(file, 0o444);
  const before = snap(x.root);
  const r = await post(x, { job: 'qa', model: 'haiku' });
  assert.equal(r.status, 500);
  assert.ok(JSON.parse(r.body).error);
  assert.deepEqual(snap(x.root), before);
  fs.chmodSync(file, 0o644);
  assert.equal((await post(x, { job: 'qa', model: 'haiku' })).status, 200);
  for (const id of ['qa-1', 'qa-2']) assert.match(agent(x, id), /^model: haiku$/m);
});

test('상황 7: 더하고 build 하지 않은 팀원은 모델을 바꿔도 설치되지 않고, 그 직업 파일과 설치된 에이전트만 바뀜', async (t) => {
  const x = await setup(t);
  x.install();
  addMember(x, 'qa-2');
  x.edit('jobs/cs.md', (s) => `${s}- 아직 build 하지 않은 줄\n`);
  fs.mkdirSync(path.join(x.repo, 'skills/new-one'));
  fs.writeFileSync(path.join(x.repo, 'skills/new-one/SKILL.md'), 's');
  const before = snap(x.root);
  assert.equal((await post(x, { job: 'qa', model: 'haiku' })).status, 200);
  assert.deepEqual(changedIn(x, before), [path.join(x.home, '.claude/agents/qa-1.md'), path.join(x.repo, 'harness/jobs/qa.md')].sort());
});

test('상황 4 · 8 · 9: 다른 폴더의 설치이거나, 끝나지 않았거나, 설치 기록이 손상됐으면 모델 바꾸기도 멈추고 아무것도 바꾸지 않음', async (t) => {
  const x = await setup(t);
  x.install();
  assert.equal((await x.api()).installed, true);
  const manifest = path.join(x.home, '.claude/simple-harness/manifest.json');
  const good = JSON.parse(fs.readFileSync(manifest, 'utf8'));
  for (const [m, why] of [[{ ...good, repo: path.join(x.root, 'A') }, /--move/], [{ ...good, files: [...good.files, path.join(x.root, 'x.md')] }, /손상/], [{ ...good, files: [...good.files, `${x.home}/.claude/agents/../../x.md`] }, /손상/], [{ ...good, createdDirs: [x.root] }, /손상/], [{ ...good, pending: 'move' }, /install\.mjs 를 다시 실행/]]) {
    fs.writeFileSync(manifest, JSON.stringify(m));
    const before = snap(x.root);
    const r = await post(x, { job: 'qa', model: 'haiku' });
    assert.equal(r.status, 500);
    assert.match(JSON.parse(r.body).error, why);
    assert.deepEqual(snap(x.root), before);
    assert.equal((await x.api()).installed, false); // 화면은 그대로 열린다
  }
});

test('상황 8: 설치된 에이전트 파일이 링크로 바뀌었으면 모델 바꾸기도 따라가지 않고 멈춤', { skip: process.platform === 'win32' }, async (t) => {
  const x = await setup(t);
  x.install();
  const file = path.join(x.home, '.claude/agents/qa-1.md');
  const away = path.join(x.root, 'away.md');
  fs.renameSync(file, away);
  fs.symlinkSync(away, file);
  const before = snap(x.root);
  const r = await post(x, { job: 'qa', model: 'haiku' });
  assert.equal(r.status, 500);
  assert.match(JSON.parse(r.body).error, /손상/);
  assert.deepEqual(snap(x.root), before);
  assert.ok(fs.lstatSync(file).isSymbolicLink());
});

test('팀 규칙: 있는 팀은 본문과 줄 수, 없는 팀은 null, 요청마다 새로 읽음', async (t) => {
  const x = await setup(t);
  const dir = path.join(x.repo, 'harness', 'teams');
  fs.rmSync(dir, { recursive: true, force: true });
  const [first, second] = (await x.api()).teams;
  assert.deepEqual([first.rules, second.rules], [null, null]);
  fs.mkdirSync(dir);
  fs.writeFileSync(path.join(dir, `${second.id}.md`), '## 말투\n- 짧게\n- 쉽게\n\n## 양식\n1. 제목\n');
  const after = (await x.api()).teams;
  assert.equal(after[0].rules, null);
  assert.equal(after[1].rules.lines, 6);
  assert.match(after[1].rules.body, /^## 말투\n- 짧게\n- 쉽게\n\n## 양식\n1\. 제목$/);
});
