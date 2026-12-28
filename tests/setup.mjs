// 테스트가 함께 쓰는 것. 임시 HOME 과 레포 사본에서만 돈다.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

export const SRC = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function setup(t, folder = '레포 사본') {
  const root = fs.realpathSync(fs.mkdtempSync(path.join(os.tmpdir(), 'simple-harness-')));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const repo = path.join(root, folder);
  for (const d of ['harness', 'skills', 'tools']) fs.cpSync(path.join(SRC, d), path.join(repo, d), { recursive: true });
  const home = path.join(root, 'home');
  fs.mkdirSync(home);
  const claude = path.join(home, '.claude');
  const run = (tool, from = repo, { args = [], load, env } = {}) => {
    const r = spawnSync(process.execPath, [...(load ? ['--import', `file://${encodeURI(load)}`] : []), path.join(from, 'tools', `${tool}.mjs`), ...args], { encoding: 'utf8', env: { ...process.env, SIMPLE_HARNESS_HOME: home, ...env } });
    return { ok: r.status === 0, out: r.stdout + r.stderr };
  };
  const put = (rel, text) => { const f = path.join(home, rel); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, text); return f; };
  const edit = (rel, fn) => { const f = path.join(repo, 'harness', rel); fs.writeFileSync(f, fn(fs.readFileSync(f, 'utf8'))); };
  return { root, repo, home, claude, run, put, edit, md: path.join(claude, 'CLAUDE.md'), manifest: () => JSON.parse(fs.readFileSync(path.join(claude, 'simple-harness', 'manifest.json'), 'utf8')) };
}
// 폴더와 파일 전부: 상대 경로 → 내용(base64)
export function snap(dir) {
  return Object.fromEntries(fs.readdirSync(dir, { recursive: true }).sort().map((r) => {
    const f = path.join(dir, r);
    return [r, fs.statSync(f).isDirectory() ? 'dir' : fs.readFileSync(f).toString('base64')];
  }));
}
export const pass = (r) => assert.ok(r.ok, r.out);

export const STATE = '.claude/simple-harness';
export const stopped = (x, r, before, why) => { assert.equal(r.ok, false, r.out); assert.match(r.out, why); assert.deepEqual(snap(x.root), before); };
// 실행하기 전의 상태를 여기서 떠 둔다. 실행한 뒤에 뜨면 늘 같아서 아무것도 검사하지 않는다.
export const stops = (x, run, why) => { const before = snap(x.root); const r = run(); stopped(x, r, before, why); return r; };
// 레포 사본을 하나 더 둔다. 팀원은 한 명이라 A 의 것과 섞이면 드러난다.
export function second(x) {
  const b = path.join(x.root, 'B');
  fs.cpSync(x.repo, b, { recursive: true });
  fs.writeFileSync(path.join(b, 'harness/teams.json'), JSON.stringify({ teams: [{ id: 'dev', name: '개발', members: [{ id: 'only-b', name: '나', job: 'developer' }] }] }));
  return b;
}
// 직업에서 스킬을 뗀다. 쓰기를 한 자리씩 끊어 보는 테스트가 스킬 파일 수만큼 늘어나지 않게.
export function noSkills(x) {
  for (const f of fs.readdirSync(path.join(x.repo, 'harness/jobs'))) x.edit(`jobs/${f}`, (s) => s.replace(/^(skills|preload):.*$/gm, '$1: []'));
}
// 파일 함수를 바꿔 끼운다. body 는 wrap(이름, (원래 함수, 인자) => …) 을 쓴다.
export function fixture(x, body) {
  const f = path.join(x.root, 'fixture.mjs');
  fs.writeFileSync(f, `import fs from 'node:fs'; import { syncBuiltinESMExports } from 'node:module';
const wrap = (names, fn) => { for (const f of names) { const o = fs[f]; fs[f] = (...a) => fn(o, a, f); } };
let n = Number(process.env.AT);
${body}
syncBuiltinESMExports();`);
  return f;
}
