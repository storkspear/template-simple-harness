// 구성 보기 화면의 서버. 이 컴퓨터(127.0.0.1)에서만 열린다. 쓰는 것은 직업의 model 한 줄뿐이다. 실행: node tools/serve.mjs
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { coreLineCount, lineCount, MODELS, REPO, readHarness } from './lib/harness.mjs';
import { readManifest, sync } from './lib/files.mjs';

const HOST = '127.0.0.1';
const FIRST_PORT = 4780;
const BODY_MAX = 1000;
const WEB = path.join(REPO, 'web');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };

const SKILLS = path.join(REPO, 'skills');
const HARNESS_SKILLS = ['team-builder', 'harness-view'];
// 밖의 글꼴 · 스크립트를 부르지 않는다. 배선도의 자리는 style 속성으로 정하므로 그것만 연다.
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:";

// 설치하면 보이는 글과 같게 {{HARNESS_REPO}} 를 채운다. 레포에 없는 스킬(~/.claude/skills 의 것)은 null.
function skill(name) {
  const file = path.join(SKILLS, name, 'SKILL.md');
  if (path.basename(name) !== name || !fs.existsSync(file)) return { name, description: '', body: null };
  const text = fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '').replace(/\r\n/g, '\n');
  const [head = ''] = /^---\n[\s\S]*?\n---\n/.exec(text) ?? [];
  // 한 줄 설명. 밖에서 받은 스킬은 여러 줄(> · |)로 적기도 한다.
  const [, first = '', more = ''] = /^description:[ \t]*(.*)\n((?:[ \t]+.*\n|\n)*)/m.exec(head) ?? [];
  const description = `${/^[>|][+-]?$/.test(first.trim()) ? '' : first} ${more}`.replace(/\s+/g, ' ').trim().replace(/^(["'])(.*)\1$/, '$2');
  return { name, description, body: text.slice(head.length).replaceAll('{{HARNESS_REPO}}', REPO.replaceAll('\\', '/')).trim() };
}

// 켜 둔 채로 하네스를 고쳐도 새로 고침이면 보이도록 요청마다 읽는다.
function view() {
  const { core, teams, jobs, servers, limits } = readHarness();
  const member = ({ id, name, job }) => {
    const j = jobs[job];
    const mcp = j.mcp.map((n) => ({ name: n, label: servers[n].label, use: servers[n].use }));
    return { id, name, job, label: j.label, when: j.when, next: j.next || '없음', auto_next: j.auto_next, model: j.model, mcp, skills: j.skills.map(skill), rules: j.body, rulesLines: lineCount(j.body) };
  };
  const members = teams.flatMap((c) => c.members ?? []);
  return {
    core,
    coreLines: coreLineCount(core),
    limits,
    teams: teams.map((c) => ({ id: c.id, name: c.name, rules: c.rules ?? null, members: (c.members ?? []).map(member) })),
    mcpCatalog: Object.entries(servers).map(([name, { label, use, auth, config }]) => ({
      name, label, use, auth, config, usedBy: members.filter((m) => jobs[m.job].mcp.includes(name)).map((m) => m.id),
    })),
    harnessSkills: HARNESS_SKILLS.map(skill).filter((s) => s.body !== null),
    installed: readManifest()?.repo === REPO, // 다른 폴더의 하네스가 설치된 것은 이 팀을 부를 수 있다는 뜻이 아니다
  };
}

class Refused extends Error {}

// 직업의 model 값만 바꾸고 나머지는 바이트까지 그대로 둔다(그래서 latin1). 설치되어 있으면 build 까지 하고, 그것이 실패하면 되돌린다.
function setModel({ job, model } = {}) {
  if (typeof model !== 'string' || !MODELS.includes(model)) throw new Refused(`모델은 ${MODELS.join(' · ')} 가운데 하나입니다`);
  if (typeof job !== 'string' || !Object.hasOwn(readHarness().jobs, job)) throw new Refused('없는 직업입니다');
  const file = path.join(REPO, 'harness', 'jobs', `${job}.md`);
  const old = fs.readFileSync(file, 'latin1');
  const [head] = /^(?:\xEF\xBB\xBF)?---\r?\n[\s\S]*?\r?\n---/.exec(old);
  const next = head.replace(/^(model:[ \t]*)("[^"\r\n]*"|'[^'\r\n]*'|[^\s#]+)/gm, `$1${model}`);
  const write = (text) => {
    const tmp = `${file}.simple-harness-tmp`; // 쓰다가 끊겨도 규칙서가 남게 옆에 다 쓴 뒤 바꾼다
    fs.writeFileSync(tmp, text, { encoding: 'latin1', mode: fs.statSync(file).mode });
    fs.renameSync(tmp, file);
  };
  write(next + old.slice(head.length));
  try { if (readManifest()?.repo === REPO) sync(); } catch (e) { write(old); throw e; }
}

function webFile(url) {
  try {
    const name = decodeURIComponent(url);
    const file = path.join(WEB, name === '/' ? 'index.html' : name);
    if (!file.startsWith(WEB + path.sep)) return null;
    return { type: TYPES[path.extname(file)] ?? 'application/octet-stream', data: fs.readFileSync(file) };
  } catch { return null; }
}

const server = http.createServer((req, res) => {
  const send = (status, type, data, headers = {}) => {
    res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': CSP, ...headers });
    res.end(req.method === 'HEAD' ? undefined : data);
  };
  // 바깥 웹 페이지가 자기 도메인을 127.0.0.1 로 돌려 이 내용을 읽어 가는 것을 막는다(DNS rebinding).
  const { port } = server.address();
  if (![`${HOST}:${port}`, `localhost:${port}`].includes(req.headers.host)) return send(403, 'text/plain', 'Forbidden');
  const url = req.url.split('?')[0];
  const json = (status, data) => send(status, 'application/json', JSON.stringify(data));
  if (url === '/api/model') {
    if (req.method !== 'POST') return send(405, 'text/plain', 'Method Not Allowed', { Allow: 'POST' });
    // 다른 웹 페이지가 이 주소로 보내는 요청을 막는다
    if (req.headers.origin !== `http://${req.headers.host}`) return send(403, 'text/plain', 'Forbidden');
    if (!/^application\/json\s*(;|$)/i.test(req.headers['content-type'] ?? '')) return send(415, 'text/plain', 'Unsupported Media Type');
    let body = '';
    req.setEncoding('utf8').on('data', (d) => { if (body.length <= BODY_MAX) body += d; }).on('end', () => {
      let data;
      try { data = body.length <= BODY_MAX && JSON.parse(body); } catch { data = null; }
      if (!data) return json(400, { error: '요청을 읽을 수 없습니다' });
      try { setModel(data); return json(200, view()); } catch (e) { return json(e instanceof Refused ? 400 : 500, { error: e.message }); }
    });
    return undefined;
  }
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'text/plain', 'Method Not Allowed', { Allow: 'GET, HEAD' });
  if (url === '/api/harness') {
    try { return json(200, view()); } catch (e) { return json(500, { error: e.message }); }
  }
  const file = webFile(url);
  return file ? send(200, file.type, file.data) : send(404, 'text/plain', 'Not Found');
});

let port = FIRST_PORT;
server.on('error', (e) => {
  // 윈도우는 예약된 포트에 EACCES 를 낸다.
  if (['EADDRINUSE', 'EACCES'].includes(e.code) && port < FIRST_PORT + 20) return server.listen(++port, HOST);
  console.error(`멈춤: ${e.message}`);
  process.exit(1);
});
server.on('listening', () => console.log(`하네스 화면: http://${HOST}:${port} (끄기: Ctrl+C)`));
server.listen(port, HOST);
