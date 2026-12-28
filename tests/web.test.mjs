// 화면이 서버의 값으로 셈하는 것. 실행: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { build, overLimit, ruleCount } from '../web/model.js';
import { panel } from '../web/panel.js';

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
