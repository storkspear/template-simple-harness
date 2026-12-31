// 직업의 스킬: 고르기(필요한 것만 설치), 두 칸(skills · preload)의 build 결과, 내리기, 점검, 가져온 스킬의 라이선스. 실행: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { SRC, pass, setup, snap } from './setup.mjs';
import { HARNESS_SKILLS, readHarness, readSkill } from '../tools/lib/harness.mjs';

const only = (x, ...ids) => x.edit('teams.json', () => {
  const { teams } = JSON.parse(fs.readFileSync(path.join(x.repo, 'harness/teams.sample.json'), 'utf8'));
  return JSON.stringify({ teams: teams.filter((v) => ids.includes(v.id)) });
});
const installed = (x) => fs.readdirSync(path.join(x.claude, 'skills')).sort();
const agent = (x, id) => fs.readFileSync(path.join(x.claude, `agents/${id}.md`), 'utf8');
const fields = (x, job, skills, preload) => x.edit(`jobs/${job}.md`, (s) => s.replace(/^skills:.*$/m, `skills: [${skills}]`).replace(/^preload:.*\n/m, preload === null ? '' : `preload: [${preload}]\n`));
const mine = (x, name, body, description = '') => {
  fs.mkdirSync(path.join(x.repo, 'skills', name), { recursive: true });
  fs.writeFileSync(path.join(x.repo, 'skills', name, 'SKILL.md'), `---\nname: ${name}\n${description && `description: ${description}\n`}---\n${body}`);
};

test('고르기: 지금 팀의 직업이 쓰는 스킬과 하네스 스킬 셋만 설치하고, 팀이 없으면 셋만', (t) => {
  for (const [teams, want] of [[[], []], [['community'], []], [['marketing'], ['humanizer', 'hyperframes']], [['channel', 'operations'], ['analyze', 'draft-response', 'process-doc']], [['development'], ['create-prd', 'frontend-design', 'systematic-debugging', 'ui-ux-pro-max']]]) {
    const x = setup(t);
    only(x, ...teams);
    mine(x, 'not-used', '쓰지 않음');
    pass(x.run('install'));
    assert.deepEqual(installed(x), [...HARNESS_SKILLS, ...want].sort(), teams.join());
    pass(x.run('uninstall'));
    assert.deepEqual(snap(x.home), {});
  }
});

test('내리기: 쓰는 직업이 없어진 스킬은 다음 build 에서 하위 폴더까지 내려가고, 사용자의 스킬과 레포는 그대로', (t) => {
  const x = setup(t);
  x.put('.claude/skills/my-own/SKILL.md', 'mine');
  const before = snap(x.home);
  const repo = snap(path.join(x.repo, 'skills'));
  only(x, 'marketing', 'development');
  pass(x.run('install'));
  assert.ok(fs.existsSync(path.join(x.claude, 'skills/ui-ux-pro-max/data/stacks/react.csv')));
  only(x, 'marketing');
  pass(x.run('build'));
  assert.deepEqual(installed(x), ['harness-report', 'harness-view', 'humanizer', 'hyperframes', 'my-own', 'team-builder']);
  assert.ok(x.manifest().files.every((f) => fs.existsSync(f)));
  assert.ok(!JSON.stringify(x.manifest()).includes('ui-ux-pro-max'));
  // 팀은 그대로 두고 직업에서 빼도 내려가고, 다른 직업이 아직 쓰면 남는다
  fields(x, 'ad-video', 'humanizer', '');
  fields(x, 'sns-writer', '', '');
  pass(x.run('build'));
  assert.ok(installed(x).includes('humanizer'));
  fields(x, 'ad-video', '', '');
  pass(x.run('build'));
  assert.deepEqual(installed(x), ['harness-report', 'harness-view', 'my-own', 'team-builder']);
  only(x, 'development');
  pass(x.run('build'));
  assert.ok(installed(x).includes('ui-ux-pro-max'));
  assert.deepEqual(snap(path.join(x.repo, 'skills')), repo);
  pass(x.run('uninstall'));
  assert.deepEqual(snap(x.home), before);
});

test('하네스 스킬의 이름이 바뀌면 다음 build 에서 옛 폴더가 내려가고 새 폴더가 올라감', (t) => {
  const x = setup(t);
  const lib = path.join(x.repo, 'tools/lib/harness.mjs');
  const now = fs.readFileSync(lib, 'utf8');
  const [to, from] = ['harness-report', 'old-name'].map((n) => path.join(x.repo, 'skills', n));
  fs.renameSync(to, from);
  fs.writeFileSync(lib, now.replace("'harness-report'", "'old-name'"));
  pass(x.run('install'));
  assert.ok(installed(x).includes('old-name') && !installed(x).includes('harness-report'));
  fs.renameSync(from, to);
  fs.writeFileSync(lib, now);
  pass(x.run('build'));
  assert.ok(!installed(x).includes('old-name'));
  // 설치본은 {{HARNESS_REPO}} 자리에 레포 경로가 들어간 것만 다르다
  assert.deepEqual(fs.readdirSync(path.join(x.claude, 'skills/harness-report')), fs.readdirSync(to));
  assert.equal(fs.readFileSync(path.join(x.claude, 'skills/harness-report/SKILL.md'), 'utf8'), fs.readFileSync(path.join(to, 'SKILL.md'), 'utf8').replaceAll('{{HARNESS_REPO}}', x.repo.replaceAll('\\', '/')));
  pass(x.run('uninstall'));
  assert.deepEqual(snap(x.home), {});
});

test('같은 이름의 스킬 폴더를 사용자가 갖고 있으면 멈추되, 그 스킬을 쓰는 팀이 없으면 설치됨', (t) => {
  const x = setup(t);
  x.put('.claude/skills/humanizer/SKILL.md', 'mine');
  const before = snap(x.home);
  const r = x.run('install');
  assert.equal(r.ok, false);
  assert.match(r.out, /같은 이름이 이미 있어[\s\S]*skills\/humanizer/);
  assert.deepEqual(snap(x.home), before);
  only(x, 'development');
  pass(x.run('install'));
  pass(x.run('uninstall'));
  assert.deepEqual(snap(x.home), before);
  // INSTALL.md 의 안내: 사용자의 것을 쓰려면 이 레포의 같은 폴더를 지운다
  only(x, 'marketing');
  fs.rmSync(path.join(x.repo, 'skills/humanizer'), { recursive: true });
  const again = x.run('install');
  pass(again);
  assert.doesNotMatch(again.out, /찾지 못했습니다/);
  pass(x.run('uninstall'));
  assert.deepEqual(snap(x.home), before);
});

test('두 칸의 build 결과: preload 는 frontmatter 의 skills, skills 는 본문 끝 한 줄씩, 둘 다 비면 흔적이 없음', (t) => {
  const x = setup(t);
  mine(x, 'weekly', '순서', '주간 보고를 쓸 때');
  mine(x, 'plain', '설명 없음');
  fields(x, 'qa', 'weekly, plain, systematic-debugging', 'analyze, weekly');
  pass(x.run('install'));
  const { jobs, catalog, teams } = readHarness(x.repo);
  const rules = teams.find((v) => v.id === 'development').rules.body;
  const qa = agent(x, 'qa-1');
  const [, head] = /^---\n([\s\S]*?)\n---\n/.exec(qa);
  assert.deepEqual(head.split('\n').filter((l) => /^skills:/.test(l)), ['skills: ["analyze","weekly"]']);
  // 둘 다에 적은 weekly 는 미리 실리므로 다시 적지 않는다. 자리는 직업 규칙서 뒤, 팀 규칙 앞
  assert.ok(qa.endsWith(`${jobs.qa.body}\n\n필요할 때 쓸 스킬: plain\n필요할 때 쓸 스킬: systematic-debugging - ${catalog['systematic-debugging'].use}\n\n# 팀 규칙: 개발\n${rules}\n`), qa);
  assert.ok(['analyze', 'weekly', 'plain'].every((s) => installed(x).includes(s)));
  // 필요할 때 읽는 스킬은 frontmatter 에 없어야 본문이 실리지 않는다
  for (const id of ['ad-video-1', 'designer-1', 'cs-1', 'sns-writer-1', 'developer-1', 'planner-1', 'analyst-1']) {
    assert.doesNotMatch(agent(x, id), /^skills:/m, id);
    assert.match(agent(x, id), /^필요할 때 쓸 스킬: \S+ - .+때$/m, id);
  }
  assert.match(agent(x, 'ops-sales-1'), /^skills: \["process-doc"\]$/m);
  assert.doesNotMatch(agent(x, 'ops-sales-1'), /필요할 때 쓸 스킬/);
  assert.doesNotMatch(agent(x, 'comments-1'), /^skills:|필요할 때 쓸 스킬/m);
  // 목록에 없는 스킬은 SKILL.md 의 설명을 쓴다
  fields(x, 'qa', 'weekly', '');
  pass(x.run('build'));
  assert.match(agent(x, 'qa-1'), /^필요할 때 쓸 스킬: weekly - 주간 보고를 쓸 때$/m);
});

test('preload 칸이 없는 직업 파일도 그대로 되고, 목록이 아니면 어디인지 알리고 멈춤', (t) => {
  const x = setup(t);
  pass(x.run('install'));
  const was = agent(x, 'qa-1');
  fields(x, 'qa', '', null);
  assert.doesNotMatch(fs.readFileSync(path.join(x.repo, 'harness/jobs/qa.md'), 'utf8'), /^preload/m);
  pass(x.run('build'));
  assert.equal(agent(x, 'qa-1'), was);
  x.edit('jobs/qa.md', (s) => s.replace(/^skills:.*\n/m, '$&preload: analyze\n'));
  const before = snap(x.root);
  const r = x.run('build');
  assert.equal(r.ok, false);
  assert.match(r.out, /qa\.md: preload 는 \[a, b\] 꼴입니다/);
  assert.deepEqual(snap(x.root), before);
});

test('점검: 미리 싣는 스킬의 본문이 150줄이나 3,000자를 넘으면 알리고, 필요할 때 읽는 스킬은 길어도 조용함', (t) => {
  const x = setup(t);
  const quiet = x.run('install');
  pass(quiet);
  assert.doesNotMatch(quiet.out, /알림/); // 처음 들어 있는 직업은 모두 상한 안
  mine(x, 'long', '- 줄\n'.repeat(150));
  fields(x, 'qa', '', 'long');
  assert.doesNotMatch(x.run('build').out, /알림/);
  mine(x, 'long', '- 줄\n'.repeat(151));
  const loud = x.run('build');
  pass(loud);
  assert.match(loud.out, /알림: jobs\/qa\.md 의 preload 에 적은 스킬 long 의 본문이 151줄 603자입니다\(상한 150줄, 3000자\)\. 부를 때마다 실리니 skills 로 옮기면 토큰이 덜 듭니다/);
  // 줄은 적고 한 줄이 긴 스킬
  mine(x, 'long', '가'.repeat(3000));
  assert.doesNotMatch(x.run('build').out, /알림/);
  mine(x, 'long', '가'.repeat(3001));
  assert.match(x.run('build').out, /스킬 long 의 본문이 1줄 3001자입니다\(상한 150줄, 3000자\)/);
  fields(x, 'qa', 'long', '');
  assert.doesNotMatch(x.run('build').out, /알림/);
  // 레포에 없고 사용자의 .claude 에만 있는 스킬도 센다
  x.put('.claude/skills/home-long/SKILL.md', '- 줄\n'.repeat(151));
  fields(x, 'qa', '', 'home-long, nowhere');
  assert.deepEqual(x.run('build').out.match(/스킬 \S+ (의 본문이 151줄|을\(를\) 찾지 못)/g), ['스킬 home-long 의 본문이 151줄', '스킬 nowhere 을(를) 찾지 못']);
});

const files = (dir) => fs.readdirSync(dir, { recursive: true, withFileTypes: true }).filter((e) => e.isFile() && e.name !== '.DS_Store').map((e) => path.join(e.parentPath, e.name));

test('표시 이름: 레포에 든 스킬 12개 모두 12자 이하의 한국어 label 과 「…때」로 끝나는 use 가 있음', () => {
  const { catalog } = readHarness(SRC);
  const names = fs.readdirSync(path.join(SRC, 'skills')).filter((n) => n !== '.DS_Store');
  assert.equal(names.length, 12);
  for (const name of names) {
    const { label, use, included } = catalog[name] ?? {};
    assert.match(label ?? '', /^(?=.*[가-힣]).{1,12}$/, name);
    assert.match(use ?? '', /^[^\n]+때$/, name);
    assert.equal(included, true, name);
  }
  assert.equal(new Set(names.map((n) => catalog[n].label)).size, names.length);
});

test('가져온 스킬: 라이선스 전문과 출처가 있고, 폴더 밖을 가리키지 않고, 목록과 맞음', () => {
  const { catalog, jobs, servers } = readHarness(SRC);
  const dir = path.join(SRC, 'skills');
  const included = Object.keys(catalog).filter((n) => catalog[n].included && !HARNESS_SKILLS.includes(n)).sort();
  assert.deepEqual(fs.readdirSync(dir).filter((n) => n !== '.DS_Store').sort(), [...HARNESS_SKILLS, ...included].sort());
  for (const [name, s] of Object.entries(catalog)) {
    if (HARNESS_SKILLS.includes(name)) continue; // 밖에서 가져온 것이 아니라 출처도 맞는 직업도 없다
    assert.ok(s.use.endsWith('때') && s.license && s.jobs.length && typeof s.included === 'boolean', name);
    assert.match(s.source, /^https:\/\/github\.com\/[^/]+\/[^/]+\/tree\/main\/\S+$/, name);
    for (const job of s.jobs) assert.ok(jobs[job], `${name}: ${job}`);
    if (s.included) assert.ok(s.jobs.some((job) => [...jobs[job].skills, ...jobs[job].preload].includes(name)), name);
  }
  for (const name of included) {
    const at = path.join(dir, name);
    const license = fs.readFileSync(path.join(at, 'LICENSE'), 'utf8');
    assert.match(license, catalog[name].license === 'MIT' ? /MIT License[\s\S]*Copyright \(c\)[\s\S]*WITHOUT WARRANTY OF ANY KIND/ : /Apache License[\s\S]*Version 2\.0[\s\S]*END OF TERMS AND CONDITIONS/);
    const notice = fs.readFileSync(path.join(at, 'NOTICE'), 'utf8');
    const [repo, sub] = catalog[name].source.split('/tree/main/');
    const [, commit] = /^commit: ([0-9a-f]{40})$/m.exec(notice);
    assert.ok(notice.includes(`출처: ${repo}/tree/${commit}/${sub}\n`), name);
    const { description } = readSkill(dir, name);
    assert.ok(description && description.length <= 300, `${name}: ${description.length}자`); // 모든 대화에 실린다
    for (const f of files(at)) {
      assert.doesNotMatch(path.relative(at, f), /(^|[\\/])(tests?|__pycache__)[\\/]|\.test\./, f);
      if (!f.endsWith('.md')) continue;
      const text = fs.readFileSync(f, 'utf8');
      assert.doesNotMatch(text, /CONNECTORS\.md|superpowers:|~~[a-z]/i, f);
      for (const [, link] of text.replace(/```[\s\S]*?```/g, '').matchAll(/\]\((?!https?:|#|mailto:)([^)\s#]+)/g)) {
        const to = path.resolve(path.dirname(f), decodeURI(link));
        assert.ok(to.startsWith(at + path.sep) && fs.existsSync(to), `${f}: ${link}`);
      }
    }
  }
  // 기본으로 붙는 MCP 는 로그인도 키도 필요 없다
  for (const job of Object.values(jobs)) for (const n of job.mcp) assert.equal(servers[n].auth, 'none', n);
  assert.deepEqual(servers.context7.config, { type: 'http', url: 'https://mcp.context7.com/mcp' });
});

const python = ['python3', 'python'].find((c) => /^Python 3/.test(spawnSync(c, ['--version'], { encoding: 'utf8' }).stdout ?? ''));
test('ui-ux-pro-max: 설치한 자리에서 검색해도 파일이 생기지 않아, 삭제하면 원래와 같음', { skip: !python && 'Python 3 이 없는 컴퓨터' }, (t) => {
  const x = setup(t);
  only(x, 'development');
  pass(x.run('install'));
  const before = snap(x.claude);
  const { PYTHONDONTWRITEBYTECODE, ...env } = process.env;
  const at = path.join(x.claude, 'skills/ui-ux-pro-max');
  for (const args of [['error summary validation', '--domain', 'ux'], ['internal tool dashboard', '--design-system']]) {
    const r = spawnSync(python, ['scripts/search.py', ...args], { cwd: at, env, encoding: 'utf8' });
    assert.equal(r.status, 0, r.stderr);
    assert.ok(r.stdout.length > 500);
  }
  assert.deepEqual(snap(x.claude), before);
  pass(x.run('uninstall'));
  assert.deepEqual(snap(x.home), {});
});
