// harness-report 스킬: 늘 설치됨, core.md 의 한 줄, 템플릿이 파일 하나로 열리고 스타일이 서로 같은지. 실행: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { SRC, pass, setup, snap } from './setup.mjs';
import { LIMITS, coreLineCount, readHarness, readSkill } from '../tools/lib/harness.mjs';

const at = path.join(SRC, 'skills/harness-report/templates');
const names = ['compare.html', 'components.html', 'plan.html', 'research.html'];
const html = Object.fromEntries(names.map((n) => [n, fs.readFileSync(path.join(at, n), 'utf8')]));
const styleOf = (text) => /<style>\n([\s\S]*?)\n<\/style>/.exec(text)[1];
const skill = readSkill(path.join(SRC, 'skills'), 'harness-report');

test('팀이 하나도 없어도 템플릿까지 설치되고, 팀을 바꿔도 남고, 삭제하면 원래와 같음', (t) => {
  const x = setup(t);
  x.edit('teams.json', () => '{ "teams": [] }');
  pass(x.run('install'));
  const want = snap(path.join(SRC, 'skills/harness-report'));
  const there = path.join(x.claude, 'skills/harness-report');
  assert.deepEqual(snap(there), want);
  fs.copyFileSync(path.join(x.repo, 'harness/teams.sample.json'), path.join(x.repo, 'harness/teams.json'));
  pass(x.run('build'));
  assert.deepEqual(snap(there), want);
  pass(x.run('uninstall'));
  assert.deepEqual(snap(x.home), {});
});

test('core.md 에 harness-report 한 줄이 있고 상한 안이며, 기획자의 파일 형식도 같음', () => {
  const { core, jobs } = readHarness(SRC);
  assert.equal(core.split('\n').filter((l) => /^- .*harness-report 스킬.*HTML 파일 하나.*경로/.test(l)).length, 1);
  assert.ok(coreLineCount(core) <= LIMITS.core);
  assert.match(jobs.planner.body, /PRD-<이름>\.html/);
  assert.doesNotMatch(jobs.planner.body + readSkill(path.join(SRC, 'skills'), 'create-prd').body, /PRD-\S+\.md|markdown document/);
});

test('템플릿: 밖이나 옆의 파일을 부르지 않고, 밝은 · 어두운 스타일이 안에 있고, 넷의 스타일이 같음', () => {
  assert.deepEqual(fs.readdirSync(at).filter((n) => n !== '.DS_Store').sort(), names);
  for (const [n, text] of Object.entries(html)) {
    assert.doesNotMatch(text, /<(script|link|iframe|base)\b|\b(src|srcset|href|poster|data)=|url\(|@import|@font-face|https?:|\{\{/i, n);
    assert.match(styleOf(text), /^:root\{--bg:#fff[\s\S]*prefers-color-scheme:dark\)\{:root\{--bg:#111317/, n);
    assert.equal(styleOf(text), styleOf(html['plan.html']), n);
    // 스타일을 읽지 않고 본문부터 읽게 SKILL.md 에 적은 줄 번호
    const line = text.split('\n').indexOf('<body>') + 1;
    assert.deepEqual(new Set(skill.body.match(/\d+(?=번째 줄)/g)), new Set([String(line)]), n);
    // 좁은 화면에서 표만 옆으로 밀리게
    assert.equal(text.match(/<table>/g).length, text.match(/<div class="table"><table>/g).length, n);
  }
});

test('스타일: 템플릿이 쓰는 이름은 모두 있고, 아무도 쓰지 않는 이름은 없음', () => {
  const used = new Set(Object.values(html).flatMap((s) => [...s.matchAll(/class="([^"]+)"/g)]).flatMap(([, c]) => c.split(' ')));
  const styled = new Set([...styleOf(html['plan.html']).matchAll(/\.([a-z][a-z0-9]*)/g)].map(([, c]) => c));
  const plain = ['plan', 'one']; // 기본 모양 그대로인 이름
  assert.deepEqual([...used].filter((c) => !styled.has(c)).sort(), [...plain].sort());
  assert.deepEqual([...styled].filter((c) => !used.has(c)), []);
  // SKILL.md 의 표에 적은 이름은 컴포넌트 견본에 있다
  for (const [, c] of skill.body.matchAll(/`(?:[a-z]+)?\.(?!html)([a-z]+)`/g)) assert.match(html['components.html'], new RegExp(`class="(?:[a-z]+ )*${c}[ "]`), c);
});
