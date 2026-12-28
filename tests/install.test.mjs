// 임시 HOME 과 레포 사본에서만 돈다. 실제 ~/.claude 는 건드리지 않는다. 실행: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { coreLineCount, parseJob, readHarness } from '../tools/lib/harness.mjs';

const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

function setup(t, folder = '레포 사본') {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'simple-harness-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const repo = path.join(root, folder);
  for (const d of ['harness', 'skills', 'tools']) fs.cpSync(path.join(SRC, d), path.join(repo, d), { recursive: true });
  const home = path.join(root, 'home');
  fs.mkdirSync(home);
  const claude = path.join(home, '.claude');
  const run = (tool, from = repo) => {
    const r = spawnSync(process.execPath, [path.join(from, 'tools', `${tool}.mjs`)], { encoding: 'utf8', env: { ...process.env, SIMPLE_HARNESS_HOME: home } });
    return { ok: r.status === 0, out: r.stdout + r.stderr };
  };
  const put = (rel, text) => { const f = path.join(home, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
  const edit = (rel, fn) => { const f = path.join(repo, 'harness', rel); fs.writeFileSync(f, fn(fs.readFileSync(f, 'utf8'))); };
  return { root, repo, home, claude, run, put, edit, md: path.join(claude, 'CLAUDE.md'), manifest: () => JSON.parse(fs.readFileSync(path.join(claude, 'simple-harness', 'manifest.json'), 'utf8')) };
}
// 폴더와 파일 전부: 상대 경로 → 내용(base64)
function snap(dir) {
  return Object.fromEntries(fs.readdirSync(dir, { recursive: true }).sort().map((r) => {
    const f = path.join(dir, r);
    return [r, fs.statSync(f).isDirectory() ? 'dir' : fs.readFileSync(f).toString('base64')];
  }));
}
const pass = (r) => assert.ok(r.ok, r.out);

test('빈 HOME: 설치 → 목록 대조 → 다시 설치해도 같음 → 삭제하면 빈 HOME', (t) => {
  const x = setup(t);
  pass(x.run('install'));
  const members = JSON.parse(fs.readFileSync(path.join(x.repo, 'harness/teams.json'), 'utf8')).teams.flatMap((c) => c.members);
  assert.deepEqual(fs.readdirSync(path.join(x.claude, 'agents')).sort(), members.map((m) => `${m.id}.md`).sort());
  assert.deepEqual(fs.readdirSync(path.join(x.claude, 'skills')).sort(), fs.readdirSync(path.join(SRC, 'skills')).filter((n) => n !== '.DS_Store').sort());
  const onDisk = Object.entries(snap(x.claude)).filter(([, v]) => v !== 'dir').map(([k]) => path.join(x.claude, k));
  assert.deepEqual(onDisk.filter((f) => f !== x.md && !f.startsWith(path.join(x.claude, 'simple-harness'))).sort(), x.manifest().files.sort());
  assert.equal(fs.readFileSync(x.md, 'utf8'), `@${x.repo.replaceAll('\\', '/').replaceAll(' ', '\\ ')}/harness/core.md\n`);
  assert.doesNotMatch(fs.readFileSync(path.join(x.claude, 'skills/team-builder/SKILL.md'), 'utf8'), /\{\{/);
  const first = snap(x.home);
  pass(x.run('install'));
  assert.deepEqual(snap(x.home), first);
  pass(x.run('uninstall'));
  assert.deepEqual(snap(x.home), {});
  assert.match(x.run('uninstall').out, /설치된 것이 없습니다/);
});

for (const [name, text] of [['LF', '# 내 규칙\n- 하나\n'], ['끝 줄바꿈 없음', '# 내 규칙'], ['CRLF', '# 내 규칙\r\n- 하나\r\n'], ['빈 파일', ''], ['UTF-8 아닌 바이트', Buffer.from([0xb0, 0xa1, 0x0a])]]) {
  test(`원래 쓰던 것이 있는 HOME(${name}): 삭제하면 바이트까지 같음`, (t) => {
    const x = setup(t);
    x.put('.claude/CLAUDE.md', text);
    x.put('.claude/agents/mine.md', 'mine');
    x.put('.claude/skills/mine/SKILL.md', 'mine');
    x.put('.claude/settings.json', '{}');
    const before = snap(x.home);
    pass(x.run('install'));
    const now = fs.readFileSync(x.md);
    assert.ok(now.subarray(0, Buffer.byteLength(text)).equals(Buffer.from(text)));
    pass(x.run('install'));
    pass(x.run('build'));
    pass(x.run('uninstall'));
    assert.deepEqual(snap(x.home), before);
  });
}

test('설치 뒤 고친 CLAUDE.md 는 고친 내용을 남기고 한 줄만 뺀다', (t) => {
  const x = setup(t);
  x.put('.claude/CLAUDE.md', 'a\n');
  pass(x.run('install'));
  fs.appendFileSync(x.md, 'b\n');
  pass(x.run('uninstall'));
  assert.equal(fs.readFileSync(x.md, 'utf8'), 'a\nb\n');
});

test('원래 import 줄을 직접 써 둔 CLAUDE.md 는 삭제해도 그대로', (t) => {
  const x = setup(t, 'repo');
  const line = `@${x.repo.replaceAll('\\', '/')}/harness/core.md\n`;
  x.put('.claude/CLAUDE.md', line);
  pass(x.run('install'));
  pass(x.run('uninstall'));
  assert.equal(fs.readFileSync(x.md, 'utf8'), line);
});

for (const rel of ['agents/qa-1.md', 'skills/team-builder/SKILL.md', 'skills/harness-view/other.txt']) {
  test(`같은 이름이 이미 있으면 아무것도 바꾸지 않고 멈춤: ${rel}`, (t) => {
    const x = setup(t);
    x.put(`.claude/${rel}`, 'mine');
    const before = snap(x.root);
    const r = x.run('install');
    assert.equal(r.ok, false);
    assert.match(r.out, /같은 이름이 이미 있어/);
    assert.deepEqual(snap(x.root), before);
  });
}

test('설치 뒤 더한 팀원의 이름이 사용자 파일과 겹치면 build 가 멈추고 그 파일은 그대로', (t) => {
  const x = setup(t);
  pass(x.run('install'));
  x.put('.claude/agents/qa-2.md', 'mine');
  x.edit('teams.json', (s) => s.replace('"qa-1"', '"qa-2"'));
  const before = snap(x.home);
  assert.equal(x.run('build').ok, false);
  assert.deepEqual(snap(x.home), before);
});

// 끊긴 자리마다: 파일 쓰기를 n 번째에서 죽인 뒤 다시 설치하고 삭제한다.
test('설치 도중 어느 쓰기에서 끊겨도 다시 설치하면 끝나고, 삭제하면 원래와 같음', (t) => {
  const x = setup(t);
  x.put('.claude/CLAUDE.md', '# 내 규칙');
  x.put('.claude/agents/mine.md', 'mine');
  pass(x.run('build'));
  const before = snap(x.home);
  const kill = path.join(x.root, 'kill.mjs');
  fs.writeFileSync(kill, `import fs from 'node:fs'; import { syncBuiltinESMExports } from 'node:module';
let n = Number(process.env.KILL_AT);
for (const f of ['writeFileSync','renameSync','copyFileSync','rmSync']) { const o = fs[f]; fs[f] = (...a) => { if (--n === 0) { if (f === 'writeFileSync') o(a[0], String(a[1]).slice(0, 5)); process.exit(9); } return o(...a); }; }
syncBuiltinESMExports();`);
  const dying = (tool, at) => spawnSync(process.execPath, ['--import', `file://${encodeURI(kill)}`, path.join(x.repo, 'tools', `${tool}.mjs`)], { env: { ...process.env, SIMPLE_HARNESS_HOME: x.home, KILL_AT: String(at) } }).status;
  let full, cuts = 0;
  for (let at = 1; at < 100; at++) {
    const status = dying('install', at);
    if (status === 0) break;
    assert.equal(status, 9);
    cuts++;
    if (at % 2) { // 끊긴 채로 바로 지워도 원래와 같아야 한다
      pass(x.run('uninstall'));
      assert.deepEqual(snap(x.home), before, `설치 ${at}번째에서 끊긴 뒤 삭제`);
    }
    pass(x.run('install'));
    const now = snap(x.home);
    const m = path.join('.claude', 'simple-harness', 'manifest.json');
    now[m] = JSON.stringify({ ...JSON.parse(Buffer.from(now[m], 'base64')), installedAt: 0 });
    full ??= now;
    assert.deepEqual(now, full, `설치 ${at}번째에서 끊긴 뒤 다시 설치`);
    pass(x.run('uninstall'));
    assert.deepEqual(snap(x.home), before, `설치 ${at}번째에서 끊긴 뒤 다시 설치하고 삭제`);
  }
  assert.ok(cuts > 10, `끊은 자리 ${cuts}곳`);
  for (let at = 1; at < 100; at++) {
    pass(x.run('install'));
    const status = dying('uninstall', at);
    pass(x.run('uninstall'));
    assert.deepEqual(snap(x.home), before, `삭제 ${at}번째에서 끊긴 뒤 다시 삭제`);
    if (status === 0) break;
  }
});

test('레포를 옮기고 다시 설치하면 새 경로 한 줄만 남는다', (t) => {
  const x = setup(t);
  x.put('.claude/CLAUDE.md', 'a\n');
  const before = snap(x.home);
  pass(x.run('install'));
  const moved = path.join(x.root, 'moved');
  fs.renameSync(x.repo, moved);
  pass(x.run('install', moved));
  assert.equal(fs.readFileSync(x.md, 'utf8'), `a\n@${moved.replaceAll('\\', '/')}/harness/core.md\n`);
  pass(x.run('uninstall', moved));
  assert.deepEqual(snap(x.home), before);
});

test('링크로 둔 CLAUDE.md 는 링크가 그대로 남는다', { skip: process.platform === 'win32' }, (t) => {
  const x = setup(t);
  const real = x.put('dotfiles/CLAUDE.md', 'a\n');
  fs.mkdirSync(x.claude);
  fs.symlinkSync(real, x.md);
  pass(x.run('install'));
  assert.ok(fs.lstatSync(x.md).isSymbolicLink());
  pass(x.run('uninstall'));
  assert.ok(fs.lstatSync(x.md).isSymbolicLink());
  assert.equal(fs.readFileSync(real, 'utf8'), 'a\n');
});

test('build: 팀원 · 스킬을 빼고 더한 것이 설치에 반영되고, 설치 전이면 .claude 를 만들지 않음', (t) => {
  const x = setup(t);
  assert.match(x.run('build').out, /아직 설치 전/);
  assert.deepEqual(snap(x.home), {});
  pass(x.run('install'));
  x.edit('teams.json', () => JSON.stringify({ teams: [{ id: 'dev', name: '개발', members: [{ id: 'dev-9', name: '가', job: 'developer' }] }] }));
  x.edit('jobs/developer.md', (s) => s.replace(/^mcp:.*$/m, 'mcp: [playwright, notion]').replace(/^skills:.*$/m, 'skills: [my-skill, nope]'));
  fs.mkdirSync(path.join(x.repo, 'skills/my-skill'));
  fs.writeFileSync(path.join(x.repo, 'skills/my-skill/SKILL.md'), 's');
  const r = x.run('build');
  pass(r);
  assert.match(r.out, /스킬 nope/);
  assert.doesNotMatch(r.out, /스킬 my-skill/);
  assert.deepEqual(fs.readdirSync(path.join(x.claude, 'agents')), ['dev-9.md']);
  assert.ok(fs.existsSync(path.join(x.claude, 'skills/my-skill/SKILL.md')));
  const text = fs.readFileSync(path.join(x.claude, 'agents/dev-9.md'), 'utf8');
  const servers = JSON.parse(/^mcpServers: (.*)$/m.exec(text)[1]);
  assert.deepEqual(servers.map((s) => Object.keys(s)[0]), ['playwright', 'notion']);
  assert.deepEqual(servers[1].notion, { type: 'http', url: 'https://mcp.notion.com/mcp' });
  assert.doesNotMatch(text, /^model:/m);
  assert.match(text, /^description: "가\(개발자, 개발\)\. /m);
  pass(x.run('uninstall'));
  assert.deepEqual(snap(x.home), {});
});

test('키가 필요한 MCP: env 는 에이전트 파일에서 빼고(환경 변수 상속) headers 는 이름으로 남김', (t) => {
  const x = setup(t);
  x.edit('mcp-catalog.json', () => JSON.stringify({ servers: {
    playwright: { config: { type: 'stdio', command: 'npx', args: ['a'], env: { API_KEY: '${API_KEY}' } } },
    context7: { config: { type: 'http', url: 'https://example.com', headers: { Authorization: 'Bearer ${API_KEY}' } } },
  } }));
  pass(x.run('install'));
  const servers = (id) => JSON.parse(/^mcpServers: (.*)$/m.exec(fs.readFileSync(path.join(x.claude, `agents/${id}.md`), 'utf8'))[1]);
  assert.deepEqual(servers('qa-1'), [{ playwright: { type: 'stdio', command: 'npx', args: ['a'] } }]);
  assert.deepEqual(servers('developer-1')[0].context7.headers, { Authorization: 'Bearer ${API_KEY}' });
});

test('core.md 의 표: 자동은 (자동), 권하기는 id 만, 팀이 없어도 됨, 표 밖은 그대로', (t) => {
  const x = setup(t);
  const core = () => fs.readFileSync(path.join(x.repo, 'harness/core.md'), 'utf8');
  const outside = (s) => s.replace(/<!-- routes:start -->[\s\S]*<!-- routes:end -->/, '');
  const before = outside(core());
  pass(x.run('build'));
  assert.match(core(), /\| developer-1\(한별\) \| qa-1 \(자동\) \|/);
  assert.match(core(), /\| curator-1\(새롬\) \| community-1 \|/);
  assert.equal(outside(core()), before);
  assert.ok(coreLineCount(core()) <= 40);
  x.edit('teams.json', () => '{ "teams": [] }');
  pass(x.run('install'));
  assert.match(core(), /아직 팀원이 없습니다/);
  assert.equal(outside(core()), before);
});

test('잘못 적은 구성은 어디인지 알리고 아무것도 바꾸지 않음', (t) => {
  const cases = [
    ['teams.json', (s) => s.replace('"qa-1"', '"../../evil"'), /영문 소문자/],
    ['teams.json', (s) => s.replace('"qa-1"', '"cs-1"'), /겹칩니다: cs-1/],
    ['teams.json', (s) => s.replace('"job": "qa"', '"job": "none"'), /직업 파일이 없습니다: none/],
    ['teams.json', (s) => s.slice(1), /teams\.json/],
    ['jobs/qa.md', (s) => s.replace(/^mcp:.*$/m, 'mcp: [ghost]'), /qa\.md: .*ghost/],
    ['jobs/qa.md', (s) => s.replace(/^model:.*$/m, 'model: gpt'), /qa\.md: model/],
    ['jobs/qa.md', (s) => s.replace(/^when:.*\n/m, ''), /qa\.md: label 과 when/],
    ['jobs/developer.md', (s) => s.replace(/^next:.*$/m, 'next: ghost'), /없는 다음 직업: ghost/],
    ['mcp-catalog.json', (s) => s.replace('"type": "http",', '"type": "http", "headers": { "Authorization": "Bearer abc" },'), /headers 의 Authorization 는 값을 직접/],
    ['mcp-catalog.json', (s) => s.replace('"command": "npx",', '"command": "npx", "env": { "KEY": "abc" },'), /env 는 값을 직접/],
    ['mcp-catalog.json', (s) => s.replace('"-y",', '"-y", "${KEY}",'), /args · url/],
  ];
  for (const [file, fn, expected] of cases) {
    const x = setup(t);
    pass(x.run('install'));
    x.edit(file, fn);
    const before = snap(x.root);
    const r = x.run('build');
    assert.equal(r.ok, false, `${file} ${expected}`);
    assert.match(r.out, expected);
    assert.deepEqual(snap(x.root), before);
  }
});

test('직업 설정 읽기: 뒤 설명은 떼고 해시태그와 콜론은 남김, CRLF 는 읽는 쪽에서 맞춤', () => {
  const job = parseJob('---\nwhen: 글과 #해시태그: 쓸 때   # 설명\nnext: 없음            # 다음 직업\nmcp: [a, b]  # 목록\nskills: []\n---\n## 담당 업무\n');
  assert.deepEqual(job, { when: '글과 #해시태그: 쓸 때', next: '없음', mcp: ['a', 'b'], skills: [], auto_next: false, body: '## 담당 업무' });
});

test('견본: 비운 뒤 teams.sample.json 을 그대로 옮기면 5개 팀 10명이 설치되고, auto_next 는 boolean', (t) => {
  const x = setup(t);
  x.edit('teams.json', () => '{ "teams": [] }');
  pass(x.run('install'));
  fs.copyFileSync(path.join(x.repo, 'harness/teams.sample.json'), path.join(x.repo, 'harness/teams.json'));
  pass(x.run('build'));
  assert.equal(fs.readdirSync(path.join(x.claude, 'agents')).length, 10);
  const h = readHarness(x.repo);
  assert.equal(h.teams.length, 5);
  assert.equal(h.jobs.developer.auto_next, true);
  assert.equal(h.jobs.curator.auto_next, false);
});

test('팀 규칙: 그 팀의 팀원에게만 직업 규칙서 뒤에 붙고, 지우면 붙기 전과 바이트까지 같음', (t) => {
  const x = setup(t);
  const agent = (id) => fs.readFileSync(path.join(x.claude, `agents/${id}.md`), 'utf8');
  const file = path.join(x.repo, 'harness/teams/development.md');
  fs.rmSync(path.join(x.repo, 'harness/teams'), { recursive: true });
  pass(x.run('install'));
  const { jobs, teams } = readHarness(x.repo);
  assert.ok(teams.every((team) => team.rules === null));
  assert.equal(agent('cs-1'), `---\nname: cs-1\ndescription: "보람(CS 담당, 운영). ${jobs.cs.when}"\nmodel: sonnet\n---\n<!-- simple-harness 가 만든 파일입니다. harness/jobs/cs.md 를 고치고 build 하세요 -->\n${jobs.cs.body}\n`);
  const before = snap(path.join(x.claude, 'agents'));
  fs.mkdirSync(path.dirname(file));
  for (const empty of ['', '\n \n']) {
    fs.writeFileSync(file, empty);
    pass(x.run('build'));
    assert.deepEqual(snap(path.join(x.claude, 'agents')), before);
  }
  fs.writeFileSync(file, '\uFEFF- 제목 없는 항목\r\n\r\n## 말투\r\n1. 존댓말\r\n   이어지는 줄\r\n- 짧게\r\n');
  pass(x.run('build'));
  const body = '- 제목 없는 항목\n\n## 말투\n1. 존댓말\n   이어지는 줄\n- 짧게';
  assert.deepEqual(readHarness(x.repo).teams.find((team) => team.id === 'development').rules, { lines: 6, body,
    sections: [{ title: '', items: ['제목 없는 항목'] }, { title: '말투', items: ['존댓말\n이어지는 줄', '짧게'] }] });
  for (const id of ['developer-1', 'qa-1']) assert.ok(agent(id).endsWith(`${jobs[id.slice(0, -2)].body}\n\n# 팀 규칙: 개발\n${body}\n`));
  assert.match(agent('qa-1'), /harness\/jobs\/qa\.md 나 harness\/teams\/development\.md 를 고치고/);
  const changed = snap(path.join(x.claude, 'agents'));
  assert.deepEqual(Object.keys(before).filter((f) => before[f] !== changed[f]), ['developer-1.md', 'qa-1.md']);
  fs.rmSync(file);
  pass(x.run('build'));
  assert.deepEqual(snap(path.join(x.claude, 'agents')), before);
});

test('줄 수 상한: 공통 40 · 직업 60 · 팀 30줄까지는 조용하고, 넘으면 알리되 설치는 됨', (t) => {
  const x = setup(t);
  const list = (n) => Array.from({ length: n }, (_, i) => `- ${i}\n`).join('');
  const team = (n) => fs.writeFileSync(path.join(x.repo, 'harness/teams/marketing.md'), list(n));
  const job = (n) => x.edit('jobs/qa.md', (s) => s.replace(/(\n---\n)[\s\S]*$/, `$1${list(n)}`));
  assert.deepEqual(readHarness(x.repo).limits, { core: 40, job: 60, team: 30 });
  team(30);
  job(60);
  const quiet = x.run('install');
  pass(quiet);
  assert.doesNotMatch(quiet.out, /알림: .*줄입니다/);
  team(31);
  job(61);
  x.edit('core.md', (s) => s + list(41 - coreLineCount(s)));
  const loud = x.run('build');
  pass(loud);
  for (const re of [/teams\/marketing\.md 가 31줄/, /jobs\/qa\.md 가 61줄/, /core\.md 가 41줄/]) assert.match(loud.out, re);
});

test('core.md 상한은 팀원 표를 빼고 셈: 직업 15개에 표 밖 40줄이면 조용하고 41줄이면 알림', (t) => {
  const x = setup(t);
  const core = () => fs.readFileSync(path.join(x.repo, 'harness/core.md'), 'utf8');
  const extra = [1, 2, 3, 4, 5].map((n) => `extra${n}`);
  for (const id of extra) fs.copyFileSync(path.join(x.repo, 'harness/jobs/qa.md'), path.join(x.repo, `harness/jobs/${id}.md`));
  x.edit('teams.json', (s) => {
    const d = JSON.parse(s);
    d.teams[0].members = [...d.teams[0].members, ...extra.map((job) => ({ id: `${job}-1`, name: job, job }))];
    return JSON.stringify(d);
  });
  const lines = coreLineCount(core());
  x.edit('core.md', (s) => `${s.trimEnd()}\n${'- 더함\n'.repeat(40 - lines)}`);
  const quiet = x.run('install');
  pass(quiet);
  assert.equal(core().match(/^\| .*-1\(/gm).length, 15);
  assert.ok(core().trimEnd().split('\n').length > 40);
  assert.doesNotMatch(quiet.out, /알림/);
  x.edit('core.md', (s) => `${s}- 한 줄 더\n`);
  const loud = x.run('build');
  pass(loud);
  assert.match(loud.out, /알림: core\.md 가 41줄입니다/);
});

test('core.md 줄 세기: 표시 두 줄은 세고 그 사이는 빼며, 표시가 없으면 전부 셈', () => {
  const table = (n) => `가\n<!-- routes:start -->\n${'| 줄 |\n'.repeat(n)}<!-- routes:end -->\n나\n`;
  for (const n of [0, 1, 15]) assert.equal(coreLineCount(table(n)), 4);
  assert.equal(coreLineCount('가\n나\n다\n'), 3);
});

test('설치 전 build: 레포 skills/ 에 있는 스킬은 알리지 않고, 어디에도 없는 것만 알림', (t) => {
  const x = setup(t);
  fs.mkdirSync(path.join(x.repo, 'skills/in-repo'));
  fs.writeFileSync(path.join(x.repo, 'skills/in-repo/SKILL.md'), '---\nname: in-repo\n---\n');
  x.put('.claude/skills/in-home/SKILL.md', 'mine');
  x.edit('jobs/qa.md', (s) => s.replace(/^skills:.*$/m, 'skills: [in-repo, in-home, nowhere]'));
  for (const tool of ['build', 'install', 'build']) {
    const r = x.run(tool);
    pass(r);
    assert.deepEqual(r.out.match(/스킬 \S+ 을\(를\)/g), ['스킬 nowhere 을(를)'], tool);
  }
});

test('견본 팀 규칙: 다섯 팀 모두 있고 10줄 안팎, 팀을 뺐다가 다시 넣으면 규칙도 돌아옴', (t) => {
  const x = setup(t);
  pass(x.run('install'));
  const first = snap(path.join(x.claude, 'agents'));
  for (const team of readHarness(x.repo).teams) assert.ok(team.rules.lines >= 5 && team.rules.lines <= 10, team.id);
  x.edit('teams.json', () => '{ "teams": [] }');
  pass(x.run('build'));
  assert.deepEqual(fs.readdirSync(path.join(x.repo, 'harness/teams')).length, 5);
  fs.copyFileSync(path.join(x.repo, 'harness/teams.sample.json'), path.join(x.repo, 'harness/teams.json'));
  pass(x.run('build'));
  assert.deepEqual(snap(path.join(x.claude, 'agents')), first);
});

test('CRLF 로 받은 레포에서도 같은 결과', (t) => {
  const x = setup(t);
  pass(x.run('install'));
  const agents = snap(path.join(x.claude, 'agents'));
  for (const f of ['core.md', 'teams.json', ...fs.readdirSync(path.join(x.repo, 'harness/jobs')).map((n) => `jobs/${n}`), ...fs.readdirSync(path.join(x.repo, 'harness/teams')).map((n) => `teams/${n}`)]) x.edit(f, (s) => s.replaceAll('\n', '\r\n'));
  pass(x.run('build'));
  assert.deepEqual(snap(path.join(x.claude, 'agents')), agents);
});
