// 화면이 서버의 값으로 셈하는 것. 실행: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { build, overLimit, ruleCount } from '../web/model.js';
import { panel } from '../web/panel.js';
import { docsList, docsMenu, docsPanel } from '../web/docs.js';
import { icon } from '../web/text.js';
import { KINDS } from '../tools/lib/kinds.mjs';

const member = (id, job, rulesLines, rules = '') => ({ id, name: id, job, label: `직업 ${job}`, next: '없음', mcp: [], skills: [], preload: [], rules, rulesLines });
const data = (coreLines, ...members) => ({ core: '# 공통\n- 하나\n', coreLines, limits: { core: 40, job: 60, team: 30, preload: 150 }, teams: [{ id: 'a', name: '가', rules: null, members }], mcpCatalog: [], harnessSkills: [], installed: true });

test('상한을 넘는 규칙서: 60줄 · 40줄까지는 괜찮고, 같은 직업은 한 번만', () => {
  assert.deepEqual(overLimit(build(data(40, member('a-1', 'a', 60)))), []);
  assert.deepEqual(overLimit(build(data(41, member('a-1', 'a', 61), member('a-2', 'a', 61), member('b-1', 'b', 10)))), [
    { go: '@core', label: '공통 규칙', file: 'harness/core.md', lines: 41, max: 40 },
    { go: 'a-1', label: '직업 a', file: 'harness/jobs/a.md', lines: 61, max: 60 },
  ]);
});

test('규칙 수: 절마다의 항목을 더하고, 이어지는 줄과 코드는 세지 않음', () => {
  const [m] = build(data(1, member('a-1', 'a', 1, '## 순서\n1. 하나\n2. 둘\n   - 둘에 딸린 것\n\n## 금지\n- 셋\n  이어지는 줄\n\n글만 있는 문단'))).all;
  assert.equal(ruleCount(m.sections), 3);
});

test('팀 규칙: 규칙이 있는 팀만 고를 수 있고, 30줄을 넘으면 점검에 걸림', () => {
  const d = data(1, member('a-1', 'a', 1));
  const rules = (lines) => ({ lines, sections: [], body: '## 말투\n- 짧게\n- 쉽게' });
  d.teams.push({ id: 'b', name: '나', rules: rules(30), members: [] }, { id: 'c', name: '다', rules: rules(31), members: [] });
  const model = build(d);
  assert.equal(model.teamOf('@team-a'), null);
  assert.equal(ruleCount(model.teamOf('@team-b').sections), 2);
  assert.deepEqual(overLimit(model), [{ go: '@team-c', label: '다 팀 규칙', file: 'harness/teams/c.md', lines: 31, max: 30 }]);
});

const skill = (name, lines = 1) => ({ name, description: '', body: lines === null ? null : `${Array(lines).fill('- 줄').join('\n')}\n` });

test('스킬 두 종류: 하나의 목록으로 합쳐 세고, 미리 싣는 것에만 표시가 붙음', () => {
  const d = data(1, { ...member('a-1', 'a', 1), skills: [skill('later'), skill('both')], preload: [skill('early'), skill('both')] });
  d.harnessSkills = [skill('harness'), skill('later')];
  const model = build(d);
  assert.deepEqual(model.all[0].skills.map((s) => [s.name, s.preload ?? false]), [['early', true], ['both', true], ['later', false]]);
  assert.equal(model.skillCount, 4);
});

test('미리 싣는 스킬의 상한: 150줄까지는 괜찮고, 필요할 때 읽는 것과 하네스 밖의 것은 보지 않으며, 직업마다 한 번', () => {
  const job = (id, name, preload, skills = []) => ({ ...member(id, name, 1), preload, skills });
  assert.deepEqual(overLimit(build(data(1, job('a-1', 'a', [skill('edge', 150), skill('outside', null)], [skill('long', 900)])))), []);
  const long = [skill('long', 151)];
  const over = { file: 'skills/long/SKILL.md', lines: 151, max: 150 };
  assert.deepEqual(overLimit(build(data(1, job('a-1', 'a', long), job('a-2', 'a', long), job('b-1', 'b', long)))), [
    { go: 'a-1/skill:long', label: '직업 a · 미리 실음', ...over },
    { go: 'b-1/skill:long', label: '직업 b · 미리 실음', ...over },
  ]);
});

test('스킬의 표시 이름: 있으면 크게 보이고 실제 이름과 영어 설명은 작게, 없으면 실제 이름과 설명으로 대신', () => {
  const named = { ...skill('create-prd'), label: '기획서 쓰기', use: '기획서를 쓸 때', description: 'Create a PRD' };
  const bare = { ...skill('mine'), label: '', use: '', description: 'My own' };
  const model = build(data(1, { ...member('a-1', 'a', 1), preload: [named], skills: [bare, { ...skill('outside', null), label: '', use: '' }] }));
  const show = (name) => panel(model, 'a-1', `skill:${name}`).html;
  assert.match(show('create-prd'), /<h3>기획서 쓰기<span class="early".*?<\/h3><p>create-prd<\/p>/);
  assert.match(show('create-prd'), /<h3>사용 시점<\/h3><p>기획서를 쓸 때<\/p><p class="origin">Create a PRD<\/p>/);
  assert.match(show('mine'), /<h3>mine<\/h3><p>skills\/mine\/SKILL\.md<\/p>/);
  assert.match(show('mine'), /<h3>사용 시점<\/h3><p>My own<\/p>/);
  assert.doesNotMatch(show('outside'), /사용 시점/);
  assert.match(show('outside'), /<h3>outside<\/h3><p>이 하네스 밖에 있는 스킬<\/p>/);
});

test('스킬의 긴 목록: 줄마다 표시 이름과 실제 이름이 함께 있어 둘 다로 찾을 수 있음', () => {
  const skills = Array.from({ length: 7 }, (_, i) => ({ ...skill(`real-${i}`), label: i ? `표시 ${i}` : '', use: i ? `쓸 때 ${i}` : '' }));
  const { html } = panel(build(data(1, { ...member('a-1', 'a', 1), skills })), 'a-1', 'skill');
  assert.match(html, /<span class="row-name">표시 1<i>real-1<\/i><\/span><span class="row-about">쓸 때 1<\/span>/);
  assert.match(html, /<span class="row-name">real-0<\/span><\/button>/);
});

// 보고서 목록. 시각은 이 컴퓨터의 것을 쓰므로 지금을 정해서 본다.
const NOW = new Date(2026, 11, 31, 18, 0);
const report = (at, over = {}) => ({ at, team: '개발', kind: 'qa', label: '보고서 · QA', title: `제목 ${at}`, author: '아름', url: `/reports/${at}`, ...over });
const docs = (reports, over = {}) => ({ reports, broken: [], trouble: '', ready: true, ...over });
const many = (n) => Array.from({ length: n }, (_, i) => report(`2026-12-31 10:${10 + i}`));
const strip = (html) => html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();

test('보고서 목록: 날짜로 묶고 오늘 · 어제 · 요일, 다른 해는 해를 적음', () => {
  const html = docsList(docs(['2026-12-31 15:42', '2026-12-31 09:05', '2026-12-30 17:31', '2026-12-29 16:48', '2025-12-30 14:00'].map((at) => report(at))), NOW);
  assert.deepEqual([...html.matchAll(/<h3>(.*?)<\/h3>/g)].map((m) => strip(m[1])), ['12.31 오늘', '12.30 어제', '12.29 화요일', '12.30 2025년']);
  assert.equal(html.match(/<li /g).length, 5);
  assert.match(html, /<time datetime="2026-12-31T09:05">09:05<\/time>/);
});

test('보고서 한 줄: 새 창 링크, 짧은 종류 이름과 온전한 이름, 팀과 만든 팀원', () => {
  const html = docsList(docs([report('2026-12-31 15:42', { kind: 'market-stock', label: '보고서 · 시장 분석 · 주가', url: '/reports/261231-1542/%EA%B0%9C/a%20b.html' })]), NOW);
  assert.match(html, /<a class="doc" href="\/reports\/261231-1542\/%EA%B0%9C\/a%20b\.html" target="_blank" rel="noopener"/);
  assert.match(html, /<li data-team="개발" data-kind="시장 분석">/);
  assert.match(html, /<span class="k" title="보고서 · 시장 분석 · 주가"><svg.*?<\/svg>시장 분석<\/span><span>개발 · 아름<\/span>/);
  assert.match(docsList(docs([report('2026-12-31 15:42', { author: '' })]), NOW), /<span>개발<\/span>/);
});

test('보고서의 제목 · 팀 · 이름은 글자로만 들어감', () => {
  const bad = '"><img src=x onerror=alert(1)>';
  const d = docs([report('2026-12-31 15:42', { title: bad, team: bad, author: bad, label: `보고서 · ${bad}`, kind: '__proto__', url: `/reports/${bad}` })], { broken: [{ path: bad, error: bad }] });
  for (const html of [docsList(d, NOW), docsMenu(d.reports, 'team', ''), docsMenu(d.reports, 'kind', ''), docsList(docs([], { trouble: bad }), NOW)]) {
    assert.doesNotMatch(html, /<img/);
    assert.match(html, /&lt;img/);
  }
});

test('보고서 찾기와 거르기는 일곱 개부터', () => {
  assert.doesNotMatch(docsPanel(docs(many(6)), NOW).html, /id="find"|data-pick/);
  assert.match(docsPanel(docs(many(7)), NOW).html, /id="find".*data-pick="team".*data-pick="kind"/s);
});

test('보고서의 상태: 읽는 중 · 없음 · 읽기 실패 · 읽지 못한 파일', () => {
  assert.equal(docsList(docs([], { ready: false }), NOW), '');
  assert.match(docsList(docs([]), NOW), /아직 보고서가 없습니다\..*data-copy="/);
  const failed = docsList(docs([], { trouble: '꺼져 있음' }), NOW);
  assert.match(failed, /role="alert".*보고서 목록을 읽지 못했습니다\..*꺼져 있음/s);
  assert.doesNotMatch(failed, /아직/);
  const broken = [{ path: '261231-1000/개발/가.html', error: '종류 없음' }];
  assert.match(docsList(docs(many(1), { broken }), NOW), /title="261231-1000\/개발\/가\.html: 종류 없음">읽지 못한 파일 1개<\/p>$/);
  const only = docsList(docs([], { broken }), NOW);
  assert.match(only, /<div class="empty" role="alert"><p>보고서 파일 1개를 읽지 못했습니다\.<\/p><p class="why"[^>]*>261231-1000\/개발\/가\.html: 종류 없음<\/p><\/div>$/);
  assert.doesNotMatch(only, /아직|class="lost"/);
  const five = docsList(docs([], { broken: Array.from({ length: 5 }, (_, i) => ({ path: `p${i}`, error: '왜' })) }), NOW);
  assert.match(five, /파일 5개를.*>p0: 왜\np1: 왜\np2: 왜\n그 밖에 2개<\/p>/s);
  assert.doesNotMatch(docsList(docs(many(1)), NOW), /읽지 못한/);
});

test('보고서 거르는 목록: 있는 것만 수와 함께, 종류는 보고서 · 기획서로 나눠 정해 둔 차례로', () => {
  const list = [report('4', { kind: 'plan', label: '기획서 · 기획', team: '마케팅' }), report('3', { kind: 'market-stock', label: '보고서 · 시장 분석 · 주가' }), report('2', { kind: 'market-macro', label: '보고서 · 시장 분석 · 거시경제' }), report('1')];
  assert.equal(strip(docsMenu(list, 'kind', '시장 분석')), '모든 종류 4 보고서 QA 1 시장 분석 2 기획서 기획 1');
  assert.match(docsMenu(list, 'kind', '시장 분석'), /aria-checked="true" data-value="시장 분석"/);
  assert.equal(strip(docsMenu(list, 'team', '')), '모든 팀 4 마케팅 1 개발 3');
  assert.match(docsMenu(list, 'team', ''), /aria-checked="true" data-value=""/);
  assert.match(docsMenu(list, 'team', ''), /data-value="마케팅" title="마케팅"/);
});

test('보고서의 종류 그림: 서버의 종류마다 하나씩 있음', () => {
  for (const [kind, { group, label }] of Object.entries(KINDS)) {
    const html = docsList(docs([report('2026-12-31 15:42', { kind, label: `${group} · ${label}` })]), NOW);
    assert.ok(!html.includes(icon('doc').slice(icon('doc').indexOf('<path'))), kind);
  }
});
