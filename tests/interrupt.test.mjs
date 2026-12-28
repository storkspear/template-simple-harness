// 어느 자리에서 끊겨도 다시 할 수 있는지. 자리마다 도므로 따로 둬 다른 파일과 나란히 돌게 한다. 실행: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fixture, pass, second, setup, snap, stops } from './setup.mjs';

test('상황 11: 첫 설치 · --move · 삭제가 어느 자리에서 끊겨도 다시 하면 되고, 삭제하면 원래와 같음', (t) => {
  const x = setup(t);
  x.put('.claude/CLAUDE.md', '# 내 규칙');
  x.put('.claude/agents/mine.md', '내 것');
  x.edit('teams.json', () => JSON.stringify({ teams: [{ id: 'dev', name: '개발', members: [{ id: 'dev-1', name: '가', job: 'developer' }, { id: 'qa-1', name: '다', job: 'qa' }] }] }));
  const clean = snap(x.home);
  const b = second(x);
  const load = fixture(x, `wrap(['writeFileSync', 'renameSync', 'rmSync', 'mkdirSync', 'rmdirSync', 'chmodSync'], (o, a, f) => {
    if (--n === 0) { if (f === 'writeFileSync') o(a[0], String(a[1]).slice(0, 5)); process.exit(9); }
    return o(...a);
  });`);
  const core = path.join(b, 'harness/core.md');
  const raw = fs.readFileSync(core);
  const move = { args: ['--move'] };
  let pended = 0;
  for (const from of ['none', 'A']) {
    for (let at = 1, done = false; !done; at++) {
      assert.ok(at < 300);
      fs.writeFileSync(core, raw); // 표를 다시 써야 하는 상태로
      if (from === 'A') pass(x.run('install'));
      done = x.run('install', b, { ...move, load, env: { AT: String(at) } }).ok;
      if (at % 2) {
        const left = x.run('uninstall', b);
        if (/끝나지 않은/.test(left.out)) { // 설치가 끝나지 않았으면 다른 명령은 멈추고, install 을 다시 하면 이어진다
          pended++;
          for (const tool of ['build', 'uninstall']) stops(x, () => x.run(tool, b), /끝나지 않은/);
          pass(x.run('install', b));
          pass(x.run('uninstall', b));
        } else if (!left.ok) { assert.match(left.out, /--move/); pass(x.run('uninstall')); } // 옮기기 전에 끊겼으면 아직 A 의 것이다
        assert.deepEqual(snap(x.home), clean, `${from} ${at}번째에서 끊긴 뒤 삭제`);
      }
      pass(x.run('install', b, move));
      assert.deepEqual(Object.keys(snap(x.root)).filter((k) => k.includes('simple-harness-tmp')), [], `${from} ${at}번째`);
      assert.equal(fs.readFileSync(x.md, 'utf8'), `# 내 규칙\n@${b.replaceAll('\\', '/')}/harness/core.md\n`);
      assert.deepEqual(fs.readdirSync(path.join(x.claude, 'agents')).sort(), ['mine.md', 'only-b.md']);
      pass(x.run('uninstall', b));
      assert.deepEqual(snap(x.home), clean, `${from} ${at}번째에서 끊긴 뒤 다시 설치하고 삭제`);
    }
  }
  assert.ok(pended > 10, `끝나지 않은 자리 ${pended}곳`);
  for (let at = 1, done = false; !done; at++) {
    pass(x.run('install', b));
    done = x.run('uninstall', b, { load, env: { AT: String(at) } }).ok;
    if (at % 2) pass(x.run('install', b));
    pass(x.run('uninstall', b));
    assert.deepEqual(snap(x.home), clean, `삭제 ${at}번째`);
  }
});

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
