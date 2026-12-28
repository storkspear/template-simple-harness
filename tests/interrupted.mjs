// 설치와 --move 를 한 자리씩 끊어 보는 본문. 자리가 많아 두 테스트 파일이 나눠 돈다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fixture, noSkills, pass, second, setup, snap, stops } from './setup.mjs';

export function interrupted(t, froms) {
  const x = setup(t);
  noSkills(x);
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
  for (const from of froms) {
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
  return { x, b, load, clean };
}
