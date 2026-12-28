// 사용자의 .claude 폴더에 쓰고 지우는 일. 누구의 설치인지 보고(own) → 무엇을 바꿀지 정한 뒤(plan) → 한 번에 바꾼다(apply).
// manifest.json 에 적힌 것만 만들고 지운다.
import { randomBytes } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { HARNESS_SKILLS, REPO, readHarness, readSkill, agentFile, coreLineCount, coreWithRoutes, jobOfAgent, lineCount, usedSkills, withAgentModel, withModel } from './harness.mjs';

// 임시 이름에는 난수를 넣는다. 정해진 이름이면 같은 이름의 사용자 파일을 덮을 수 있다.
const TMP = `.${randomBytes(6).toString('hex')}.simple-harness-tmp`;
const TMP_NAME = /^\.[0-9a-f]{12}\.simple-harness-tmp$/;
export function places() {
  const claude = path.resolve(process.env.SIMPLE_HARNESS_HOME || os.homedir(), '.claude');
  const state = path.join(claude, 'simple-harness');
  return { claude, state, stage: `${state}${TMP}`, agents: path.join(claude, 'agents'), skills: path.join(claude, 'skills'),
    claudeMd: path.join(claude, 'CLAUDE.md'), manifest: path.join(state, 'manifest.json'), backup: path.join(state, 'CLAUDE.md.backup') };
}

const exists = (p) => fs.lstatSync(p, { throwIfNoEntry: false }) !== undefined;
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.name !== '.DS_Store')
  .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

const isLink = (p) => fs.lstatSync(p, { throwIfNoEntry: false })?.isSymbolicLink() ?? false;
const rm = (file) => fs.rmSync(file, { force: true });

// 쓰다가 끊겨도 원래 파일이 남도록 옆에 다 쓴 뒤 이름을 바꾼다. 링크로 둔 CLAUDE.md 는 링크가 가리키는 파일을 고친다.
const realOf = (file) => (exists(file) ? fs.realpathSync(file) : file);
const tmpOf = (file) => `${realOf(file)}${TMP}`;
function writeTmp(file, data, mode = exists(file) ? fs.statSync(file).mode : undefined) {
  const tmp = tmpOf(file);
  fs.mkdirSync(path.dirname(tmp), { recursive: true });
  try {
    fs.writeFileSync(tmp, data, { flag: 'wx' });
    if (mode !== undefined) fs.chmodSync(tmp, mode);
  } catch (e) { if (e.code !== 'EEXIST') rm(tmp); throw e; } // 이미 있던 것이면 우리 것이 아니다
}
const swap = (file) => fs.renameSync(tmpOf(file), realOf(file));
function writeSafely(file, data, mode) {
  writeTmp(file, data, mode);
  try { swap(file); } catch (e) { rm(tmpOf(file)); throw e; }
}
// 앞서 끊긴 실행이 남긴 임시 파일. 이름이 실행마다 달라 꼴로 찾는다.
function leftovers(file) {
  const dir = path.dirname(file);
  const base = path.basename(file);
  return exists(dir) ? fs.readdirSync(dir).filter((n) => n.startsWith(base) && TMP_NAME.test(n.slice(base.length))).map((n) => path.join(dir, n)) : [];
}
const sweep = (files) => { for (const f of new Set(files)) leftovers(realOf(f)).forEach(rm); };

// ── 누구의 설치인가 ──
// manifest 의 경로를 그대로 믿고 지우면 남의 파일이 지워진다. 여기서 한 번 확인하고, 뒤에서는 다시 보지 않는다.
function sound(m, P) {
  const linked = (file, top) => { for (let d = file; d !== top; d = path.dirname(d)) if (isLink(d)) return true; return false; };
  const under = (dir, f) => typeof f === 'string' && path.resolve(f) === f && f.startsWith(dir + path.sep) && !linked(f, dir);
  const file = (f) => (under(P.agents, f) && path.dirname(f) === P.agents && f.endsWith('.md')) || (under(P.skills, f) && path.dirname(f) !== P.skills);
  const dir = (d) => [P.claude, P.state, P.agents, P.skills].includes(d) || under(P.skills, d);
  const line = (l) => l == null || (typeof l === 'string' && /^@[^\r\n]*\/harness\/core\.md$/.test(l));
  return typeof m?.repo === 'string' && Array.isArray(m.files) && m.files.every(file) && Array.isArray(m.createdDirs) && m.createdDirs.every(dir)
    && [null, P.backup].includes(m.claudeMdBackup) && [undefined, 'install', 'move'].includes(m.pending) && line(m.claudeMdLine) && line(m.oldLine) && ![P.state, P.manifest, P.backup].some(isLink);
}
export function own(P = places()) {
  if (!exists(P.manifest)) return { state: 'none', m: null };
  let m;
  try { m = JSON.parse(fs.readFileSync(P.manifest, 'utf8')); } catch (e) { if (!(e instanceof SyntaxError)) throw e; }
  if (!sound(m, P)) return { state: 'broken', m: null };
  if (m.repo !== REPO) return { state: 'other', m };
  return { state: m.pending ? 'pending' : 'mine', m };
}
// 모든 진입점의 첫 줄. 이 폴더의 끝난 설치이거나 설치 전일 때만 지나간다. 끝나지 않은 설치는 install 만 이어 간다.
function mine(P, { install = false, move = false } = {}) {
  const { state, m } = own(P);
  if (state === 'broken') throw new Error(`설치 기록이 손상됐습니다: ${P.manifest}\n이 하네스가 만들지 않은 것이 적혀 있거나 읽을 수 없습니다. 아무것도 바꾸지 않았습니다`);
  if (state === 'other' && !move) throw new Error(`다른 폴더(${m.repo})에서 설치한 하네스입니다. 아무것도 바꾸지 않았습니다. 그 폴더에서 실행하거나, 이 폴더로 옮기려면 node tools/install.mjs --move`);
  if (state === 'pending' && !install) throw new Error('끝나지 않은 설치나 옮기기가 있습니다. 아무것도 바꾸지 않았습니다. node tools/install.mjs 를 다시 실행하세요');
  return m;
}

// ── 무엇을 바꿀지: 여기서는 아무것도 쓰지 않는다 ──
// 설치되어야 할 파일 전부: 경로 → 내용
function wanted(P, h) {
  const out = new Map(h.teams.flatMap((team) => (team.members ?? []).map((m) => [path.join(P.agents, `${m.id}.md`), { data: agentFile(m, team, h) }])));
  const src = path.join(REPO, 'skills');
  const names = new Set([...HARNESS_SKILLS, ...usedSkills(h)]);
  const dirs = exists(src) ? fs.readdirSync(src, { withFileTypes: true }).filter((e) => e.isDirectory() && names.has(e.name)) : [];
  for (const file of dirs.flatMap((e) => walk(path.join(src, e.name)))) {
    let data = fs.readFileSync(file);
    if (file.endsWith('.md')) data = data.toString('utf8').replaceAll('{{HARNESS_REPO}}', REPO.replaceAll('\\', '/'));
    out.set(path.join(P.skills, path.relative(src, file)), { data, mode: fs.statSync(file).mode });
  }
  return out;
}

// 이미 있는데 우리가 만들지 않은 것. 하나라도 있으면 멈춘다.
function stopOnConflict(P, files, old, more = []) {
  const ours = new Set(old?.files);
  const found = new Set(more.filter(exists));
  for (const file of files) {
    // 스킬은 폴더 하나가 한 덩어리라, 남의 폴더에 섞어 넣지 않는다.
    const inSkill = file.startsWith(P.skills + path.sep);
    const unit = inSkill ? path.join(P.skills, path.relative(P.skills, file).split(path.sep)[0]) : file;
    if (exists(unit) && !(inSkill ? [...ours].some((f) => f.startsWith(unit + path.sep)) : ours.has(file))) found.add(unit);
    else if (!ours.has(file) && exists(file)) found.add(file);
  }
  if (found.size) throw new Error(`같은 이름이 이미 있어 멈췄습니다. 아무것도 바꾸지 않았습니다.\n${[...found].join('\n')}\n팀원이면 harness/teams.json 의 id 를, 스킬이면 있던 폴더의 이름을 바꾸고, 그 밖의 것이면 다른 곳으로 옮긴 뒤 다시 하세요`);
}

// CLAUDE.md 는 글자 인코딩을 건드리지 않으려고 latin1(바이트 그대로)로 다룬다.
const bytes = (s) => Buffer.from(s, 'utf8').toString('latin1');
const readRaw = (file) => (exists(file) ? fs.readFileSync(file, 'latin1') : '');
const importLine = () => `@${path.join(REPO, 'harness', 'core.md').replaceAll('\\', '/').replaceAll(' ', '\\ ')}`;
const hasLine = (text, line) => text.split(/\r?\n/).includes(bytes(line));
function addLine(text, line) {
  const eol = text.includes('\r\n') ? '\r\n' : '\n';
  return text + (text === '' || text.endsWith('\n') ? '' : eol) + bytes(line) + eol;
}
// 우리 줄을 뺀 CLAUDE.md. 파일이 없거나, 우리가 만든 파일이라 남길 것이 없으면 null.
function withoutOurs(P, m) {
  if (!exists(P.claudeMd)) return null;
  const now = readRaw(P.claudeMd);
  const lines = [m?.claudeMdLine, m?.oldLine].filter((l) => l && hasLine(now, l));
  if (!lines.length) return now;
  const before = m.claudeMdBackup ? readRaw(P.backup) : '';
  // 설치 뒤 손대지 않았으면 사본 그대로, 손댔으면 우리 한 줄만 뺀다.
  const rest = lines.some((l) => now === addLine(before, l)) ? before
    : now.split(/(?<=\n)/).filter((l) => !lines.some((o) => l.replace(/\r?\n$/, '') === bytes(o))).join('');
  return rest === '' && !m.claudeMdBackup ? null : rest;
}
// CLAUDE.md 에 우리 줄을 넣는 쓰기와, manifest 에 적을 것
function planClaudeMd(P, old, writes) {
  const line = importLine();
  const now = readRaw(P.claudeMd);
  const had = old?.claudeMdLine === line;
  // 옮긴 것이면 앞 폴더의 줄. 옮기다 끊겨도 어느 줄이든 뺄 수 있게 끝날 때까지 적어 둔다.
  const oldLine = [had ? null : old?.claudeMdLine, old?.oldLine].find((l) => l && hasLine(now, l));
  if (hasLine(now, line) && !oldLine) return { claudeMdLine: had ? line : null, claudeMdBackup: had ? old.claudeMdBackup : null }; // 원래 그 줄이 있었으면 사용자의 것
  const base = withoutOurs(P, old);
  if (base !== null && hasLine(base, line)) {
    writes.set(P.claudeMd, { data: Buffer.from(base, 'latin1') });
    return { claudeMdLine: null, claudeMdBackup: null, oldLine };
  }
  if (base !== null) writes.set(P.backup, { data: Buffer.from(base, 'latin1'), mode: fs.statSync(P.claudeMd).mode });
  writes.set(P.claudeMd, { data: Buffer.from(addLine(base ?? '', line), 'latin1') });
  return { claudeMdLine: line, claudeMdBackup: base === null ? null : P.backup, oldLine };
}

// 모델 바꾸기: 직업 파일과, 설치할 때 그 직업이었던 에이전트 파일의 model 한 줄. 명단은 build 전에 바뀌었을 수 있어 보지 않는다.
function planModel(P, old, job, model) {
  const edit = (f, fn) => [f, { data: Buffer.from(fn(readRaw(f), model), 'latin1') }];
  const installed = (old?.files ?? []).filter((f) => path.dirname(f) === P.agents && jobOfAgent(readRaw(f)) === job);
  return { writes: new Map([edit(path.join(REPO, 'harness', 'jobs', `${job}.md`), withModel), ...installed.map((f) => edit(f, withAgentModel))]), removes: [], manifest: null };
}

// writes: 경로 → 내용, removes: 지울 경로, manifest: 끝난 뒤의 설치 기록(바꾸지 않으면 null)
function plan(h, P, old, { install = false } = {}) {
  const core = coreWithRoutes(h);
  const notes = [];
  const tooLong = (file, lines, max, when) => { if (lines > max) notes.push(`${file} 가 ${lines}줄입니다. ${when} 실리니 ${max}줄 아래로 줄이면 토큰이 덜 듭니다`); };
  tooLong('core.md', coreLineCount(core), h.limits.core, '팀원 표를 빼고 센 값이고, 모든 대화에');
  for (const [id, job] of Object.entries(h.jobs)) tooLong(`jobs/${id}.md`, lineCount(job.body), h.limits.job, '부를 때마다');
  for (const t of h.teams) if (t.rules) tooLong(`teams/${t.id}.md`, t.rules.lines, h.limits.team, '팀원을 부를 때마다');
  for (const [id, job] of Object.entries(h.jobs)) for (const s of new Set([...job.preload, ...job.skills])) {
    // 설치 전에는 .claude 에 없으므로 레포의 skills/ 를 먼저 본다.
    const skill = readSkill(h.skillsDir, s) ?? readSkill(P.skills, s);
    const lines = skill && lineCount(skill.body);
    if (!skill) notes.push(`${id} 의 스킬 ${s} 을(를) 찾지 못했습니다`);
    else if (job.preload.includes(s) && (lines > h.limits.preload || skill.body.length > h.limits.preloadChars)) notes.push(`jobs/${id}.md 의 preload 에 적은 스킬 ${s} 의 본문이 ${lines}줄 ${skill.body.length}자입니다(상한 ${h.limits.preload}줄, ${h.limits.preloadChars}자). 부를 때마다 실리니 skills 로 옮기면 토큰이 덜 듭니다`);
  }

  const writes = new Map(core === h.core ? [] : [[path.join(REPO, 'harness', 'core.md'), { data: core }]]);
  if (!old && !install) return { writes, removes: [], manifest: null, notes };
  const files = wanted(P, h);
  const md = install ? planClaudeMd(P, old, writes) : { claudeMdLine: old.claudeMdLine, claudeMdBackup: old.claudeMdBackup };
  stopOnConflict(P, files.keys(), old, !old ? [P.state] : writes.has(P.backup) && !old.claudeMdBackup ? [P.backup] : []);
  for (const [f, w] of files) writes.set(f, w);
  const removes = (old?.files ?? []).filter((f) => !files.has(f));
  if (old?.claudeMdBackup && !md.claudeMdBackup) removes.push(P.backup);
  const createdDirs = [...new Set([...(old?.createdDirs ?? []), ...missingDirs(P, writes.keys())])].sort();
  const installedAt = old?.repo === REPO ? old.installedAt : new Date().toISOString();
  return { writes, removes, notes, manifest: { repo: REPO, installedAt, files: [...files.keys()], ...md, createdDirs } };
}
function missingDirs(P, files) {
  const out = new Set();
  for (const file of [...files, P.manifest]) for (let d = path.dirname(file); (d + path.sep).startsWith(P.claude + path.sep) && !exists(d); d = path.dirname(d)) out.add(d);
  return [...out];
}

// ── 한 번에 바꾸기: 다 되거나, 실패하면 모두 이전 상태 ──
function removeEmpty(dirs) {
  for (const dir of [...dirs].sort((a, b) => b.length - a.length)) if (exists(dir) && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
}
// 기록 폴더는 stage 이름으로 만들어 한 번에 바꾸고, 지울 때는 거꾸로 한다.
// 그래서 기록이 없는 simple-harness 폴더는 끊긴 자리가 아니라 늘 사용자의 것이다.
function saveManifest(P, m) {
  const text = `${JSON.stringify(m, null, 2)}\n`;
  if (exists(P.manifest)) return writeSafely(P.manifest, text);
  fs.mkdirSync(P.claude, { recursive: true });
  fs.mkdirSync(P.stage);
  fs.writeFileSync(path.join(P.stage, 'manifest.json'), text);
  return fs.renameSync(P.stage, P.state);
}
function clearStage(P) {
  for (const dir of leftovers(P.state)) {
    if (!fs.readdirSync(dir).every((f) => f === 'manifest.json')) continue;
    rm(path.join(dir, 'manifest.json'));
    fs.rmdirSync(dir);
  }
}
function dropState(P) {
  clearStage(P);
  if (!exists(P.manifest)) return;
  if (fs.readdirSync(P.state).length > 1) rm(P.manifest); // 사용자가 둔 파일이 있으면 폴더는 남긴다
  else { fs.renameSync(P.state, P.stage); clearStage(P); }
}

// 임시 파일이 남을 수 있는 자리
const spots = (P, files) => [...files, P.claudeMd, P.backup, P.manifest, path.join(REPO, 'harness', 'core.md')];

// pending: 하던 일(install · move). 끝나기 전에 끊기면 manifest 에 남아, 다른 명령이 반쯤 된 설치에 손대지 않게 한다.
function apply(P, { writes, removes, manifest }, pending) {
  const saved = new Map([...writes.keys(), ...removes, P.manifest].map((f) => [f, exists(f) ? { data: fs.readFileSync(f), mode: fs.statSync(f).mode } : null]));
  const made = missingDirs(P, writes.keys());
  const temps = [];
  const done = [];
  let noted = false;
  try {
    sweep(manifest ? spots(P, [...writes.keys(), ...removes]) : writes.keys());
    if (manifest) clearStage(P);
    // 이름 바꾸기는 읽기 전용 파일도 갈아 치우므로 먼저 본다.
    for (const f of writes.keys()) if (saved.get(f)) fs.accessSync(f, fs.constants.W_OK);
    if (manifest) { // 무엇을 만들고 지울지 먼저 적는다. 도중에 끊겨도 다시 설치하거나 지울 수 있다.
      saveManifest(P, { ...manifest, pending, files: [...new Set([...manifest.files, ...removes.filter((f) => f !== P.backup)])] });
      noted = true;
    }
    for (const [f, { data, mode }] of writes) { writeTmp(f, data, mode); temps.push(tmpOf(f)); }
    for (const f of writes.keys()) { swap(f); done.push(f); }
    for (const f of removes) { rm(f); done.push(f); }
    if (manifest) {
      removeEmpty(manifest.createdDirs);
      saveManifest(P, { ...manifest, oldLine: undefined, createdDirs: manifest.createdDirs.filter(exists) });
    }
  } catch (e) {
    const left = [];
    const undo = (what, fn) => { try { fn(); } catch { left.push(what); } };
    for (const f of temps) undo(f, () => rm(f));
    for (const f of done.reverse()) undo(f, () => (saved.get(f) ? writeSafely(f, saved.get(f).data, saved.get(f).mode) : rm(f)));
    if (manifest && !saved.get(P.manifest)) undo(P.state, () => dropState(P));
    else if (noted) undo(P.manifest, () => writeSafely(P.manifest, saved.get(P.manifest).data));
    undo(P.claude, () => removeEmpty(made));
    if (left.length) e.message += `\n되돌리지 못한 것이 있습니다. 까닭을 없앤 뒤 다시 하세요:\n${left.join('\n')}`;
    throw e;
  }
}

// ── 진입점 ──
// install 이면 처음 설치까지, 아니면 이미 설치된 것을 harness/ 에 맞춘다. move 면 다른 폴더의 설치를 이 폴더로 옮긴다.
export function sync({ install = false, move = false } = {}) {
  const P = places();
  const old = mine(P, { install, move: install && move });
  const h = readHarness();
  const todo = plan(h, P, old, { install });
  apply(P, todo, install ? (old && old.repo !== REPO ? 'move' : old?.pending ?? 'install') : undefined);
  return { installed: Boolean(todo.manifest), agents: h.teams.flatMap((t) => t.members ?? []).length, notes: todo.notes, claude: P.claude };
}

export function changeModel(job, model) {
  const P = places();
  apply(P, planModel(P, mine(P), job, model));
}

export function uninstall() {
  const P = places();
  const m = mine(P);
  if (!m) { // 첫 설치나 삭제가 기록만 남기고 끊긴 자리만 치운다
    clearStage(P);
    return null;
  }
  const rest = withoutOurs(P, m);
  if (rest !== null) { if (rest !== readRaw(P.claudeMd)) writeSafely(P.claudeMd, Buffer.from(rest, 'latin1')); } else rm(P.claudeMd);
  sweep(spots(P, m.files));
  for (const f of m.files) rm(f);
  if (m.claudeMdBackup) rm(P.backup);
  removeEmpty(m.createdDirs.filter((d) => ![P.claude, P.state].includes(d)));
  dropState(P);
  removeEmpty(m.createdDirs.filter((d) => d === P.claude));
  return { files: m.files.length, claude: P.claude };
}
