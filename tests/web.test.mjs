// 화면이 서버의 값으로 셈하는 것. 실행: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { build, overLimit, ruleCount } from '../web/model.js';

const member = (id, job, rulesLines, rules = '') => ({ id, name: id, job, label: `직업 ${job}`, next: '없음', mcp: [], skills: [], rules, rulesLines });
const data = (coreLines, ...members) => ({ core: '# 공통\n- 하나\n', coreLines, crews: [{ id: 'a', name: '가', members }], mcpCatalog: [], harnessSkills: [], installed: true });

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
