// 사용자의 .claude 폴더에 쓰고 지우는 일. manifest.json 에 적힌 파일만 만들고 지운다.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { REPO, readHarness, agentFile, coreLineCount, coreWithRoutes, lineCount } from './harness.mjs';

export function places() {
  const claude = path.resolve(process.env.SIMPLE_HARNESS_HOME || os.homedir(), '.claude');
  const state = path.join(claude, 'simple-harness');
  return { claude, state, agents: path.join(claude, 'agents'), skills: path.join(claude, 'skills'),
    claudeMd: path.join(claude, 'CLAUDE.md'), manifest: path.join(state, 'manifest.json'), backup: path.join(state, 'CLAUDE.md.backup') };
}

const exists = (p) => fs.lstatSync(p, { throwIfNoEntry: false }) !== undefined;
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true }).filter((e) => e.name !== '.DS_Store')
  .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));

// 쓰다가 끊겨도 원래 파일이 남도록 옆에 다 쓴 뒤 이름을 바꾼다. 링크로 둔 CLAUDE.md 는 링크가 가리키는 파일을 고친다.
const realOf = (file) => (exists(file) ? fs.realpathSync(file) : file);
const tmpOf = (file) => `${realOf(file)}.simple-harness-tmp`;
function writeSafely(file, data) {
  const real = realOf(file);
  const tmp = tmpOf(file);
  fs.writeFileSync(tmp, data);
  if (exists(real)) fs.chmodSync(tmp, fs.statSync(real).mode);
  fs.renameSync(tmp, real);
}

export function readManifest(P = places()) {
  return exists(P.manifest) ? JSON.parse(fs.readFileSync(P.manifest, 'utf8')) : null;
}

// 설치되어야 할 파일 전부: 경로 → 내용
function wanted(P, h) {
  const out = new Map();
  for (const team of h.teams) for (const m of team.members ?? []) out.set(path.join(P.agents, `${m.id}.md`), { data: agentFile(m, team, h) });
  const src = path.join(REPO, 'skills');
  for (const file of exists(src) ? walk(src) : []) {
    let data = fs.readFileSync(file);
    if (file.endsWith('.md')) data = data.toString('utf8').replaceAll('{{HARNESS_REPO}}', REPO.replaceAll('\\', '/'));
    out.set(path.join(P.skills, path.relative(src, file)), { data, mode: fs.statSync(file).mode });
  }
  return out;
}

function conflicts(P, files, mine) {
  const found = new Set();
  for (const file of files) {
    // 스킬은 폴더 하나가 한 덩어리라, 남의 폴더에 섞어 넣지 않는다.
    const inSkill = file.startsWith(P.skills + path.sep);
    const unit = inSkill ? path.join(P.skills, path.relative(P.skills, file).split(path.sep)[0]) : file;
    const ours = inSkill ? [...mine].some((f) => f.startsWith(unit + path.sep)) : mine.has(file);
    if (exists(unit) && !ours) found.add(unit);
    else if (exists(file) && !mine.has(file)) found.add(file);
  }
  return [...found];
}

function remove(files, createdDirs) {
  for (const file of files) fs.rmSync(file, { force: true });
  for (const dir of [...createdDirs].sort((a, b) => b.length - a.length)) {
    if (exists(dir) && fs.readdirSync(dir).length === 0) fs.rmdirSync(dir);
  }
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
function dropLine(P, m) {
  if (!m?.claudeMdLine || !exists(P.claudeMd)) return;
  const now = readRaw(P.claudeMd);
  if (!hasLine(now, m.claudeMdLine)) return;
  const before = m.claudeMdBackup ? readRaw(m.claudeMdBackup) : '';
  // 설치 뒤 손대지 않았으면 사본 그대로, 손댔으면 우리 한 줄만 뺀다.
  const next = now === addLine(before, m.claudeMdLine) ? before
    : now.split(/(?<=\n)/).filter((l) => l.replace(/\r?\n$/, '') !== bytes(m.claudeMdLine)).join('');
  if (next === '' && !m.claudeMdBackup) fs.rmSync(P.claudeMd);
  else writeSafely(P.claudeMd, Buffer.from(next, 'latin1'));
}

// install 이면 처음 설치까지, 아니면 이미 설치된 것을 harness/ 에 맞춘다.
export function sync({ install = false } = {}) {
  const P = places();
  const h = readHarness();
  const old = readManifest(P);
  const core = coreWithRoutes(h);
  const notes = [];
  const tooLong = (file, lines, max, when) => { if (lines > max) notes.push(`${file} 가 ${lines}줄입니다. ${when} 실리니 ${max}줄 아래로 줄이면 토큰이 덜 듭니다`); };
  tooLong('core.md', coreLineCount(core), h.limits.core, '팀원 표를 빼고 센 값이고, 모든 대화에');
  for (const [id, job] of Object.entries(h.jobs)) tooLong(`jobs/${id}.md`, lineCount(job.body), h.limits.job, '부를 때마다');
  for (const t of h.teams) if (t.rules) tooLong(`teams/${t.id}.md`, t.rules.lines, h.limits.team, '팀원을 부를 때마다');

  const files = old || install ? wanted(P, h) : new Map();
  const clash = conflicts(P, files.keys(), new Set(old?.files));
  if (clash.length) throw new Error(`같은 이름이 이미 있어 멈췄습니다. 아무것도 바꾸지 않았습니다.\n${clash.join('\n')}\n팀원이면 harness/teams.json 의 id 를, 스킬이면 있던 폴더의 이름을 바꾼 뒤 다시 하세요`);
  for (const [id, job] of Object.entries(h.jobs)) for (const s of job.skills) {
    // 설치 전에는 files 가 비어 있으므로 레포의 skills/ 를 직접 본다.
    if (![path.join(REPO, 'skills'), P.skills].some((d) => exists(path.join(d, s, 'SKILL.md')))) notes.push(`${id} 의 스킬 ${s} 을(를) 찾지 못했습니다`);
  }
  if (core !== h.core) fs.writeFileSync(path.join(REPO, 'harness', 'core.md'), core);
  if (!old && !install) return { installed: false, agents: 0, notes };

  // 무엇을 만들지 manifest 에 먼저 적는다. 도중에 끊겨도 다시 설치하거나 지울 수 있다.
  const createdDirs = new Set([...(old?.createdDirs ?? []), P.state]);
  for (const file of [...files.keys(), P.manifest]) {
    for (let d = path.dirname(file); d.startsWith(P.claude) && !exists(d); d = path.dirname(d)) createdDirs.add(d);
  }
  const m = { repo: REPO, installedAt: old?.installedAt ?? new Date().toISOString(), files: [...files.keys()],
    claudeMdLine: old?.claudeMdLine ?? null, claudeMdBackup: old?.claudeMdBackup ?? null, createdDirs: [...createdDirs].sort() };
  fs.mkdirSync(P.state, { recursive: true });
  const line = importLine();
  if (install && m.claudeMdLine && m.claudeMdLine !== line) { // 레포를 옮긴 뒤 다시 설치한 경우
    dropLine(P, old);
    Object.assign(m, { claudeMdLine: null, claudeMdBackup: null });
  }
  const gone = (old?.files ?? []).filter((f) => !files.has(f));
  const save = (list) => writeSafely(P.manifest, `${JSON.stringify({ ...m, files: list }, null, 2)}\n`);
  save([...m.files, ...gone]);
  for (const [file, { data, mode }] of files) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, data);
    if (mode) fs.chmodSync(file, mode);
  }
  remove(gone, createdDirs);
  save(m.files);
  // 원래 그 줄이 있었으면 사용자의 것이라 manifest 에 적지 않는다.
  if (install && !hasLine(readRaw(P.claudeMd), line)) {
    const had = exists(P.claudeMd);
    if (had) fs.copyFileSync(P.claudeMd, P.backup);
    Object.assign(m, { claudeMdLine: line, claudeMdBackup: had ? P.backup : null });
    save(m.files);
    writeSafely(P.claudeMd, Buffer.from(addLine(readRaw(P.claudeMd), line), 'latin1'));
  }
  return { installed: true, agents: h.teams.flatMap((t) => t.members ?? []).length, notes, claude: P.claude };
}

export function uninstall() {
  const P = places();
  const m = readManifest(P);
  if (!m) { // manifest 를 쓰다가 끊긴 자리만 치운다
    remove([tmpOf(P.manifest)], [P.state]);
    return null;
  }
  dropLine(P, m);
  // manifest 가 손상돼도 .claude 의 agents · skills 밖은 지우지 않는다.
  const files = m.files.filter((f) => [P.agents, P.skills].some((d) => path.resolve(f).startsWith(d + path.sep)));
  remove(files, []);
  remove([P.backup, tmpOf(P.claudeMd), tmpOf(P.manifest), P.manifest], [...(m.createdDirs ?? []), P.state]);
  return { files: files.length, claude: P.claude };
}
