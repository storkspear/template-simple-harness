// 어느 자리에서 끊겨도 다시 할 수 있는지. 자리마다 도므로 따로 둬 다른 파일과 나란히 돌게 한다. 실행: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fixture, pass, setup, snap } from './setup.mjs';
import { interrupted } from './interrupted.mjs';

test('상황 11: 첫 설치가 어느 자리에서 끊겨도 다시 하면 되고, 삭제하면 원래와 같음', (t) => { interrupted(t, ['none']); });

test('모델 저장이 어느 자리에서 끊겨도 build 한 번이면 직업과 팀원의 모델이 같고, 삭제하면 원래와 같음', (t) => {
  const x = setup(t);
  x.edit('teams.json', () => JSON.stringify({ teams: [{ id: 'qa', name: '검수', members: [{ id: 'qa-1', name: '가', job: 'qa' }, { id: 'qa-2', name: '나', job: 'qa' }] }] }));
  fs.writeFileSync(path.join(x.repo, 'tools/model.mjs'), `import { changeModel } from './lib/files.mjs'; changeModel('qa', process.argv[2]);`);
  const load = fixture(x, `wrap(['writeFileSync', 'renameSync', 'chmodSync'], (o, a, f) => {
    if (--n === 0) { if (f === 'writeFileSync') o(a[0], String(a[1]).slice(0, 5)); process.exit(9); }
    return o(...a);
  });`);
  const model = (rel) => /^model: *(\S+)/m.exec(fs.readFileSync(rel, 'utf8'))?.[1];
  let cuts = 0;
  for (let at = 1; ; at++) {
    assert.ok(at < 50);
    pass(x.run('install'));
    if (x.run('model', x.repo, { args: [at % 2 ? 'haiku' : 'opus'], load, env: { AT: String(at) } }).ok) break;
    cuts++;
    pass(x.run('build'));
    const job = model(path.join(x.repo, 'harness/jobs/qa.md'));
    for (const id of ['qa-1', 'qa-2']) assert.equal(model(path.join(x.claude, `agents/${id}.md`)) ?? 'inherit', job, `${at}번째`);
    pass(x.run('uninstall'));
    assert.deepEqual(snap(x.home), {}, `${at}번째`);
  }
  assert.equal(cuts, 9);
});
