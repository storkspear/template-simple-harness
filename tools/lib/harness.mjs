// harness/ 의 글을 읽어 검사하고, 에이전트 파일과 core.md 의 표를 글로 만든다. 여기서는 아무것도 쓰지 않는다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

export const REPO = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ID = /^[a-z0-9]+(-[a-z0-9]+)*$/;
export const MODELS = ['sonnet', 'haiku', 'opus', 'inherit'];
export const LIMITS = { core: 40, job: 60, team: 30, preload: 150, preloadChars: 3000 }; // 줄 수. 부를 때마다 읽히는 글이라 줄 수가 곧 토큰이다. 밖에서 받은 스킬은 한 줄이 길기도 해 글자 수도 본다
export const HARNESS_SKILLS = ['team-builder', 'harness-view', 'harness-report']; // 팀과 상관없이 늘 설치한다
const START = '<!-- routes:start -->';
const END = '<!-- routes:end -->';

const read = (file) => fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');

export const lineCount = (text) => text.trimEnd().split('\n').length;
// 팀원 표는 직업마다 한 줄이라 쓰는 사람이 줄일 수 없다. 그래서 core.md 의 상한은 표시 두 줄 사이를 빼고 센다.
export function coreLineCount(core) {
  const a = core.indexOf(START);
  const b = core.indexOf(END);
  return lineCount(a < 0 || b < a ? core : `${core.slice(0, a)}${START}\n${core.slice(b)}`);
}

// 「키: 값」 한 줄과 [a, b] 목록만 읽는다. 뒤에 붙은 설명은 「 # 」 처럼 # 다음이 빈칸일 때만 뗀다(#해시태그 를 지우지 않으려고).
export function parseJob(text) {
  const m = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(text);
  if (!m) throw new Error('맨 위에 --- 로 감싼 설정이 없습니다');
  const meta = {};
  for (const line of m[1].split('\n')) {
    if (!line.trim() || line.startsWith('#')) continue;
    const kv = /^([a-z_]+):(.*)$/.exec(line);
    if (!kv) throw new Error(`설정 줄을 읽을 수 없습니다: ${line}`);
    const value = kv[2].replace(/\s#\s.*$/, '').trim();
    const list = /^\[(.*)\]$/.exec(value);
    meta[kv[1]] = list ? list[1].split(',').map((s) => s.trim()).filter(Boolean) : value.replace(/^(["'])(.*)\1$/, '$2');
  }
  return { ...meta, auto_next: meta.auto_next === 'true', body: m[2].trim() };
}

// 직업 파일의 model 값만 바꾼다. 나머지는 바이트까지 그대로 두려고 latin1 로 읽은 글을 받는다.
export function withModel(raw, model) {
  const [head] = /^(?:\xEF\xBB\xBF)?---\r?\n[\s\S]*?\r?\n---/.exec(raw);
  return head.replace(/^(model:[ \t]*)("[^"\r\n]*"|'[^'\r\n]*'|[^\s#]+)/gm, `$1${model}`) + raw.slice(head.length);
}

// 설치된 에이전트 파일(agentFile 이 만든 글)이 어느 직업으로 만들어졌는지와, 그 model 한 줄 바꾸기. 둘 다 latin1 로 읽은 글을 받는다.
const AGENT_HEAD = /^---\r?\n[\s\S]*?\r?\n---\r?\n/;
export const jobOfAgent = (raw) => /^<!-- simple-harness [^\r\n]*?harness\/jobs\/([a-z0-9-]+)\.md/.exec(raw.slice(AGENT_HEAD.exec(raw)?.[0].length))?.[1];
export function withAgentModel(raw, model) {
  const [head] = AGENT_HEAD.exec(raw) ?? [''];
  const rest = head.replace(/^model:.*\r?\n/m, '');
  const add = (top, eol) => `${top}model: ${model}${eol}`; // 자리는 agentFile 과 같다
  return (model === 'inherit' ? rest : rest.replace(/^---(\r?\n)(?:name:.*\r?\n)?(?:description:.*\r?\n)?/, add)) + raw.slice(head.length);
}

// 스킬 하나의 한 줄 설명과 본문(앞 설정을 뗀 것). dir 에 없으면 null
export function readSkill(dir, name) {
  const file = path.join(dir, name, 'SKILL.md');
  if (path.basename(name) !== name || !fs.existsSync(file)) return null;
  const text = read(file);
  const [head = ''] = /^---\n[\s\S]*?\n---\n/.exec(text) ?? [];
  // 밖에서 받은 스킬은 설명을 여러 줄(> · |)로 적기도 한다.
  const [, first = '', more = ''] = /^description:[ \t]*(.*)\n((?:[ \t]+.*\n|\n)*)/m.exec(head) ?? [];
  const description = `${/^[>|][+-]?$/.test(first.trim()) ? '' : first} ${more}`.replace(/\s+/g, ' ').trim().replace(/^(["'])(.*)\1$/, '$2');
  return { description, body: text.slice(head.length).trim() };
}
// 지금 팀의 직업이 쓰는 스킬. 설치는 이것과 HARNESS_SKILLS 만 한다(설치한 스킬의 설명은 모든 대화에 실린다).
export const usedSkills = (h) => new Set(h.teams.flatMap((t) => t.members ?? []).flatMap((m) => [...h.jobs[m.job].skills, ...h.jobs[m.job].preload]));

// 팀 규칙은 없어도 된다. 「## 제목」 마다 나누고, 항목 아래 들여 쓴 줄은 그 항목에 잇는다.
function readTeamRules(file) {
  const body = fs.existsSync(file) ? read(file).trim() : '';
  if (!body) return null;
  const sections = [];
  for (const line of body.split('\n')) {
    const title = /^## (.*)/.exec(line);
    const item = /^(?:-|\d+\.) (.*)/.exec(line);
    if (title) sections.push({ title: title[1].trim(), items: [] });
    else if (item) {
      if (!sections.length) sections.push({ title: '', items: [] });
      sections.at(-1).items.push(item[1]);
    } else if (/^\s+\S/.test(line) && sections.at(-1)?.items.length) sections.at(-1).items.push(`${sections.at(-1).items.pop()}\n${line.trim()}`);
  }
  return { lines: lineCount(body), sections, body };
}

export function readHarness(repo = REPO) {
  const dir = path.join(repo, 'harness');
  const errors = [];
  const json = (name) => {
    try { return JSON.parse(read(path.join(dir, name))); } catch (e) { throw new Error(`harness/${name}: ${e.message}`); }
  };
  const teams = json('teams.json').teams;
  const servers = json('mcp-catalog.json').servers;
  const catalog = json('skills-catalog.json').skills;
  if (!Array.isArray(teams) || !servers || !catalog) throw new Error('teams.json 의 teams, mcp-catalog.json 의 servers, skills-catalog.json 의 skills 가운데 없는 것이 있습니다');

  const jobs = {};
  for (const file of fs.readdirSync(path.join(dir, 'jobs')).filter((f) => f.endsWith('.md')).sort()) {
    const id = file.slice(0, -3);
    const bad = (msg) => errors.push(`harness/jobs/${file}: ${msg}`);
    try {
      const job = parseJob(read(path.join(dir, 'jobs', file)));
      job.preload ??= []; // 이 칸이 생기기 전에 만든 직업 파일
      jobs[id] = job;
      if (!ID.test(id)) bad('파일 이름은 영문 소문자 · 숫자 · - 만 씁니다');
      if (!job.label || !job.when) bad('label 과 when 이 필요합니다');
      if (!MODELS.includes(job.model)) bad(`model 은 ${MODELS.join(' · ')} 가운데 하나입니다`);
      for (const key of ['mcp', 'skills', 'preload']) if (!Array.isArray(job[key])) bad(`${key} 는 [a, b] 꼴입니다`);
      for (const name of [].concat(job.mcp ?? [])) if (!Object.hasOwn(servers, name)) bad(`mcp-catalog.json 에 없는 MCP: ${name}`);
    } catch (e) { bad(e.message); }
  }
  for (const [id, job] of Object.entries(jobs)) {
    if (job.next && job.next !== '없음' && !jobs[job.next]) errors.push(`harness/jobs/${id}.md: 없는 다음 직업: ${job.next}`);
  }
  for (const [name, { config = {} }] of Object.entries(servers)) {
    const bad = (msg) => errors.push(`mcp-catalog.json ${name}: ${msg}`);
    for (const [key, value] of Object.entries(config.env ?? {})) if (value !== `\${${key}}`) bad(`env 는 값을 직접 쓰지 말고 "${key}": "\${${key}}" 처럼 같은 이름으로 적습니다`);
    for (const [key, value] of Object.entries(config.headers ?? {})) if (!/\$\{\w+/.test(value)) bad(`headers 의 ${key} 는 값을 직접 쓰지 말고 \${환경변수} 로 적습니다`);
    if (/\$\{/.test(JSON.stringify([config.command, config.args, config.url]))) bad('command · args · url 의 ${…} 는 바뀌지 않습니다. env 나 headers 로 적습니다');
  }
  const seen = new Set();
  for (const item of teams.flatMap((t) => [t, ...(t.members ?? [])])) {
    if (!ID.test(item.id ?? '')) errors.push(`teams.json: id 는 영문 소문자 · 숫자 · - 만 씁니다: ${item.id}`);
    if (!item.name) errors.push(`teams.json: ${item.id} 의 name 이 없습니다`);
  }
  for (const m of teams.flatMap((t) => t.members ?? [])) {
    if (seen.has(m.id)) errors.push(`teams.json: 팀원 id 가 겹칩니다: ${m.id}`);
    seen.add(m.id);
    if (!Object.hasOwn(jobs, m.job)) errors.push(`teams.json: ${m.id} 의 직업 파일이 없습니다: ${m.job}`);
  }
  if (errors.length) throw new Error(errors.join('\n'));
  // teams.json 에 없는 팀의 파일은 읽지 않는다. 뺀 팀을 다시 넣을 때 쓰려고 남겨 둔 것일 수 있다.
  const withRules = teams.map((t) => ({ ...t, rules: readTeamRules(path.join(dir, 'teams', `${t.id}.md`)) }));
  return { core: read(path.join(dir, 'core.md')), teams: withRules, jobs, servers, catalog, skillsDir: path.join(repo, 'skills'), limits: LIMITS };
}

// 에이전트 파일 안에서는 Claude Code 가 env 의 ${KEY} 를 바꿔 주지 않아 글자 그대로 전달된다(2.1.358 에서 확인).
// 사용자의 환경 변수는 서버가 물려받으므로 env 를 빼면 진짜 값이 간다. headers 의 ${KEY} 는 바뀐다.
const inlineConfig = ({ env, ...config }) => config;

// JSON 은 YAML 로도 읽히므로 한 줄 JSON 으로 적는다(YAML 라이브러리를 쓰지 않으려고).
export function agentFile(member, team, h) {
  const job = h.jobs[member.job];
  const head = [`name: ${member.id}`, `description: ${JSON.stringify(`${member.name}(${job.label}, ${team.name}). ${job.when}`)}`];
  if (job.model !== 'inherit') head.push(`model: ${job.model}`);
  if (job.mcp.length) head.push(`mcpServers: ${JSON.stringify(job.mcp.map((n) => ({ [n]: inlineConfig(h.servers[n].config) })))}`);
  if (job.preload.length) head.push(`skills: ${JSON.stringify(job.preload)}`); // Claude Code 는 여기 적힌 스킬의 본문을 부를 때마다 싣는다
  const later = job.skills.filter((s) => !job.preload.includes(s)).map((s) => {
    const when = h.catalog[s]?.use || readSkill(h.skillsDir, s)?.description;
    return `필요할 때 쓸 스킬: ${s}${when ? ` - ${when}` : ''}\n`;
  }).join('');
  const source = `harness/jobs/${member.job}.md${team.rules ? ` 나 harness/teams/${team.id}.md` : ''}`;
  const rules = team.rules ? `\n# 팀 규칙: ${team.name}\n${team.rules.body}\n` : '';
  return `---\n${head.join('\n')}\n---\n<!-- simple-harness 가 만든 파일입니다. ${source} 를 고치고 build 하세요 -->\n내 id: ${member.id} (보고서를 만들 때 \`--by ${member.id}\`)\n\n${job.body}\n${later && `\n${later}`}${rules}`;
}

export function coreWithRoutes(h) {
  const a = h.core.indexOf(START);
  const b = h.core.indexOf(END);
  if (a < 0 || b < a) throw new Error(`harness/core.md 에 ${START} 와 ${END} 가 있어야 합니다`);
  const members = h.teams.flatMap((t) => t.members ?? []);
  const cell = (s) => s.replaceAll('|', '\\|');
  // 같은 직업은 한 줄로 묶는다. 이 표는 모든 대화에 실리므로 줄 수가 곧 토큰이다.
  const rows = [...new Set(members.map((m) => m.job))].map((id) => {
    const job = h.jobs[id];
    const who = members.filter((m) => m.job === id).map((m) => `${m.id}(${m.name})`).join(', ');
    const next = members.find((m) => m.job === job.next)?.id;
    return `| ${cell(job.when)} | ${cell(who)} | ${next ? next + (job.auto_next ? ' (자동)' : '') : '없음'} |`;
  });
  if (!rows.length) rows.push('| 아직 팀원이 없습니다. 모두 직접 합니다 | 없음 | 없음 |');
  const table = ['| 이런 일 | 누구(에이전트) | 다음 |', '|---|---|---|', ...rows].join('\n');
  return `${h.core.slice(0, a)}${START}\n${table}\n${h.core.slice(b)}`;
}
