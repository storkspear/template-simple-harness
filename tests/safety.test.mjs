// 설치 · 삭제 · build 가 남의 것을 건드리지 않는지. 실행: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { noSkills, STATE, fixture, pass, second, setup, snap, stopped, stops } from './setup.mjs';

for (const [no, rel] of [[1, 'CLAUDE.md.backup'], [2, 'note.txt'], [2, 'manifest.json.simple-harness-tmp']]) {
  test(`상황 ${no}: 설치 전부터 있던 simple-harness/${rel} 는 설치가 멈추고, 삭제해도 남음`, (t) => {
    const x = setup(t);
    x.put('.claude/CLAUDE.md', '# 내 규칙\n');
    x.put(`${STATE}/${rel}`, '내 것');
    const before = snap(x.root);
    stops(x, () => x.run('install'), /simple-harness/);
    pass(x.run('uninstall'));
    assert.deepEqual(snap(x.root), before);
  });
}

test('상황 2: 설치 전부터 있던 빈 simple-harness/ 도 그대로', (t) => {
  const x = setup(t);
  fs.mkdirSync(path.join(x.home, STATE), { recursive: true });
  const before = snap(x.root);
  stops(x, () => x.run('install'), /simple-harness/);
  pass(x.run('uninstall'));
  assert.deepEqual(snap(x.root), before);
});

for (const rel of ['harness/core.md', '.claude/CLAUDE.md', '.claude/agents/qa-1.md', '.claude/simple-harness']) {
  test(`사용자의 ${rel}.simple-harness-tmp 는 설치 · build · 삭제 뒤에도 그대로`, (t) => {
    const x = setup(t);
    x.put('.claude/CLAUDE.md', '# 내 규칙\n');
    const file = path.join(rel.startsWith('.claude') ? x.home : x.repo, `${rel}.simple-harness-tmp`);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, '내 것');
    x.edit('teams.json', () => '{ "teams": [{ "id": "a", "name": "가", "members": [{ "id": "qa-1", "name": "나", "job": "qa" }] }] }'); // core.md 의 표를 다시 쓰게 한다
    const clean = snap(x.home);
    for (const tool of ['install', 'build', 'install', 'uninstall']) { pass(x.run(tool)); assert.equal(fs.readFileSync(file, 'utf8'), '내 것', tool); }
    assert.deepEqual(snap(x.home), clean);
  });
}

test('임시 이름이 이미 있으면 덮지도 지우지도 않고 멈춤', (t) => {
  const x = setup(t);
  pass(x.run('install'));
  x.edit('teams.json', () => '{ "teams": [] }');
  // 쓰기 직전에 같은 이름의 파일이 생긴 것처럼 한다
  const load = fixture(x, `const write = fs.writeFileSync;
  wrap(['writeFileSync'], (o, a) => { if (/core\\.md\\..*tmp$/.test(a[0])) write(a[0], '내 것'); return o(...a); });`);
  const before = snap(x.root);
  const r = x.run('build', x.repo, { load });
  assert.equal(r.ok, false, r.out);
  assert.match(r.out, /EEXIST/);
  const after = snap(x.root);
  const added = Object.keys(after).filter((k) => !(k in before));
  assert.equal(added.length, 1);
  assert.equal(fs.readFileSync(path.join(x.root, added[0]), 'utf8'), '내 것');
  delete after[added[0]];
  assert.deepEqual(after, before);
});

test('옮기다 끊긴 뒤의 build · uninstall 은 멈추고, install 을 다시 하면 이어짐', (t) => {
  const x = setup(t);
  x.put('.claude/CLAUDE.md', 'a');
  const clean = snap(x.home);
  pass(x.run('install'));
  const b = second(x);
  // 설치 기록만 B 로 바뀌고 CLAUDE.md 는 아직 A 인 자리
  const load = fixture(x, `wrap(['renameSync'], (o, a) => { o(...a); if (String(a[1]).endsWith('manifest.json')) process.exit(9); });`);
  assert.equal(x.run('install', b, { args: ['--move'], load }).ok, false);
  assert.equal(x.manifest().repo, b);
  assert.ok(fs.readFileSync(x.md, 'utf8').includes('/harness/core.md') && !fs.readFileSync(x.md, 'utf8').includes(b));
  for (const tool of ['build', 'uninstall']) stops(x, () => x.run(tool, b), /끝나지 않은 설치나 옮기기.*install\.mjs 를 다시 실행/);
  pass(x.run('install', b));
  assert.equal(x.manifest().pending, undefined);
  assert.equal(fs.readFileSync(x.md, 'utf8'), `a\n@${b.replaceAll('\\', '/')}/harness/core.md\n`);
  pass(x.run('build', b));
  pass(x.run('uninstall', b));
  assert.deepEqual(snap(x.home), clean);
});

test('삭제가 권한 오류로 멈추면 다시 실행할 명령을 알리고, 다시 하면 원래와 같음', (t) => {
  const x = setup(t);
  x.put('.claude/CLAUDE.md', 'a');
  const clean = snap(x.home);
  pass(x.run('install'));
  const load = fixture(x, `wrap(['rmSync'], (o, a) => { if (String(a[0]).endsWith('qa-1.md')) throw Object.assign(new Error('EPERM: fixture'), { code: 'EPERM' }); return o(...a); });`);
  assert.match(x.run('uninstall', x.repo, { load }).out, /EPERM[\s\S]*uninstall\.mjs 를 다시 실행/);
  pass(x.run('uninstall'));
  assert.deepEqual(snap(x.home), clean);
});

test('상황 2: 설치한 뒤 simple-harness/ 에 사용자가 둔 파일은 삭제해도 남음', (t) => {
  const x = setup(t);
  pass(x.run('install'));
  x.put(`${STATE}/note.txt`, '내 것');
  pass(x.run('build'));
  pass(x.run('uninstall'));
  assert.deepEqual(Object.keys(snap(x.home)).map((k) => k.replaceAll('\\', '/')), ['.claude', STATE, `${STATE}/note.txt`]);
});

test('상황 3: 쓰는 도중 디스크 가득이면 core.md 도 설치도 이전 그대로, 임시 파일 없음, 다시 설치하면 됨', (t) => {
  const x = setup(t);
  x.put('.claude/CLAUDE.md', '# 내 규칙\n');
  // 이름에 FULL 이 든 파일을 쓰면 8바이트만 쓰고 오류를 낸다. 실제 디스크는 채우지 않는다.
  const load = fixture(x, `wrap(['writeFileSync'], (o, [file, data, ...a]) => {
    if (!new RegExp(process.env.FULL).test(file)) return o(file, data, ...a);
    o(file, Buffer.from(data).subarray(0, 8), ...a);
    throw Object.assign(new Error('ENOSPC: fixture'), { code: 'ENOSPC' });
  });`);
  const full = (tool, FULL) => stops(x, () => x.run(tool, x.repo, { load, env: { FULL } }), /ENOSPC/);
  x.edit('teams.json', () => '{ "teams": [] }');
  const clean = snap(x.home);
  full('build', 'core.md');
  for (const name of ['core.md', 'manifest.json', 'team-builder', 'CLAUDE.md.backup', 'CLAUDE.md.*harness-tmp$']) full('install', name);
  pass(x.run('install'));
  // 설치된 뒤의 build 도 같다: 뺄 팀원과 더할 팀원이 함께 있을 때
  x.edit('teams.json', () => JSON.stringify({ teams: [{ id: 'qa', name: '검수', members: [{ id: 'qa-9', name: '가', job: 'qa' }] }] }));
  pass(x.run('build'));
  x.edit('teams.json', (s) => s.replace('qa-9', 'qa-8'));
  for (const name of ['core.md', 'qa-8', 'manifest.json', 'harness-view']) full('build', name);
  pass(x.run('build'));
  pass(x.run('uninstall'));
  assert.deepEqual(snap(x.home), clean);
});

test('상황 4: 다른 폴더에서 설치한 것은 build · uninstall · install 이 멈추고 그대로', (t) => {
  const x = setup(t);
  x.put('.claude/CLAUDE.md', 'a\n');
  const clean = snap(x.home);
  pass(x.run('install'));
  const b = second(x);
  for (const tool of ['build', 'uninstall', 'install']) {
    const r = stops(x, () => x.run(tool, b), /install\.mjs --move/);
    assert.ok(r.out.includes(x.repo), r.out);
  }
  pass(x.run('uninstall'));
  assert.deepEqual(snap(x.home), clean);
});

test('상황 5: install --move 는 A 의 것을 기록대로 지우고 B 로 설치하며, import 한 줄이 B', (t) => {
  const x = setup(t);
  x.put('.claude/CLAUDE.md', 'a');
  x.put('.claude/agents/mine.md', '내 것');
  const clean = snap(x.home);
  pass(x.run('install'));
  const b = second(x);
  stops(x, () => x.run('install', b), /--move/);
  // 옮길 수 없으면 A 의 것도 그대로
  x.put('.claude/agents/only-b.md', '내 것');
  stops(x, () => x.run('install', b, { args: ['--move'] }), /only-b\.md/);
  fs.rmSync(path.join(x.claude, 'agents/only-b.md'));
  fs.appendFileSync(x.md, 'b\n');
  const a = snap(x.repo);
  pass(x.run('install', b, { args: ['--move'] }));
  assert.deepEqual(fs.readdirSync(path.join(x.claude, 'agents')).sort(), ['mine.md', 'only-b.md']);
  assert.equal(fs.readFileSync(x.md, 'utf8'), `a\nb\n@${b.replaceAll('\\', '/')}/harness/core.md\n`);
  assert.equal(x.manifest().repo, b);
  assert.deepEqual(snap(x.repo), a);
  assert.match(x.run('uninstall').out, /--move/);
  pass(x.run('uninstall', b));
  assert.equal(fs.readFileSync(x.md, 'utf8'), 'a\nb\n');
  fs.writeFileSync(x.md, 'a');
  assert.deepEqual(snap(x.home), clean);
});

test('이름 바꾸기 · 지우기가 어느 자리에서 실패해도 --move 와 첫 설치 전으로 돌아감', (t) => {
  for (const from of ['none', 'A']) {
    const x = setup(t);
    noSkills(x);
    x.put('.claude/CLAUDE.md', '# 내 규칙\n');
    if (from === 'A') pass(x.run('install'));
    const b = second(x);
    // 한 번만 실패한다. 되돌리기까지 실패하는 것은 허용 리스크 6
    const load = fixture(x, `wrap(['renameSync', 'rmSync'], (o, a, f) => {
      if ((f === 'renameSync' || !String(a[0]).endsWith('-tmp')) && --n === 0) throw Object.assign(new Error('EPERM: fixture'), { code: 'EPERM' });
      return o(...a);
    });`);
    const before = snap(x.root);
    let failed = 0;
    for (let at = 1; ; at++) {
      assert.ok(at < 100);
      const r = x.run('install', b, { args: ['--move'], load, env: { AT: String(at) } });
      if (r.ok) break;
      failed++;
      stopped(x, r, before, /EPERM/);
    }
    assert.ok(failed > 6, `실패한 자리 ${failed}곳`);
    assert.equal(x.manifest().repo, b);
  }
});

test('상황 8 · 9: 설치 기록에 우리 것이 아닌 것이 있으면 build · uninstall · install 이 모두 멈춤', (t) => {
  const x = setup(t);
  x.put('.claude/CLAUDE.md', '내 규칙\n');
  x.put('.claude/agents/mine.txt', '내 것');
  const out = x.put('밖/남의것.md', '남의 것');
  fs.mkdirSync(path.join(x.home, '빈 폴더'));
  fs.mkdirSync(path.join(x.claude, 'projects'));
  pass(x.run('install'));
  const good = x.manifest();
  const file = path.join(x.home, STATE, 'manifest.json');
  const add = (key, v) => ({ ...good, [key]: [...good[key], v] });
  const cases = {
    '.claude 밖 파일': add('files', out),
    '..': add('files', `${x.claude}/agents/../../밖/남의것.md`),
    '.claude 안의 다른 파일': add('files', x.md),
    '에이전트가 아닌 파일': add('files', path.join(x.claude, 'agents/mine.txt')),
    'skills 바로 아래': add('files', path.join(x.claude, 'skills/one')),
    '상대 경로': add('files', 'agents/qa-1.md'),
    '글자가 아님': add('files', null),
    '밖의 폴더': add('createdDirs', path.join(x.home, '빈 폴더')),
    '우리가 만들지 않는 폴더': add('createdDirs', path.join(x.claude, 'projects')),
    '밖의 백업': { ...good, claudeMdBackup: out },
    '우리 줄이 아님': { ...good, claudeMdLine: '내 규칙' },
    '모르는 pending': { ...good, pending: 'x' },
    'files 없음': { ...good, files: undefined },
    'null': null,
    '깨진 JSON': undefined,
  };
  for (const [name, m] of Object.entries(cases)) {
    fs.writeFileSync(file, m === undefined ? '{ "repo"' : JSON.stringify(m));
    for (const tool of ['build', 'uninstall', 'install']) {
      const before = snap(x.root);
      const r = x.run(tool, x.repo, { args: ['--move'] });
      assert.match(r.out, /설치 기록이 손상됐습니다/, `${name} ${tool}`);
      stopped(x, r, before, /손상/);
    }
  }
});

test('상황 8: 설치 뒤 링크로 바뀐 파일 · 폴더는 따라가지 않고 멈춤', { skip: process.platform === 'win32' }, (t) => {
  for (const rel of ['agents/qa-1.md', 'skills/team-builder', 'simple-harness']) {
    const x = setup(t);
    pass(x.run('install'));
    const file = path.join(x.claude, rel);
    const away = path.join(x.root, 'away');
    fs.renameSync(file, away);
    fs.symlinkSync(away, file);
    for (const tool of ['build', 'uninstall']) stops(x, () => x.run(tool), /손상/);
    assert.ok(fs.lstatSync(file).isSymbolicLink());
  }
});

test('agents 폴더 자체를 링크로 둔 사용자는 설치 · build · 삭제가 됨', { skip: process.platform === 'win32' }, (t) => {
  const x = setup(t);
  x.put('dotfiles/agents/mine.md', '내 것');
  fs.mkdirSync(x.claude);
  fs.symlinkSync(path.join(x.home, 'dotfiles/agents'), path.join(x.claude, 'agents'));
  const before = snap(x.home);
  for (const tool of ['install', 'build', 'uninstall']) pass(x.run(tool));
  assert.deepEqual(snap(x.home), before);
});
