// 구성 보기 화면과 보고서의 서버. 이 컴퓨터(127.0.0.1)에서만 열린다. 쓰는 것은 직업의 model 한 줄뿐이다. 실행: node tools/serve.mjs
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { coreLineCount, HARNESS_SKILLS, lineCount, MODELS, REPO, readHarness, readSkill } from './lib/harness.mjs';
import { changeModel, own } from './lib/files.mjs';
import { list, open } from './lib/docs.mjs';
import { SCRIPT } from './lib/report.mjs';

const HOST = '127.0.0.1';
const FIRST_PORT = 4780;
const BODY_MAX = 1000;
const WEB = path.join(REPO, 'web');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };

const SKILLS = path.join(REPO, 'skills');
// 밖의 글꼴 · 스크립트를 부르지 않는다. 배선도의 자리는 style 속성으로 정하므로 그것만 연다.
const CSP = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:";
// 보고서는 남이 준 글과 그림이 들어가는 파일이다. sandbox 로 이 화면과 다른 출처가 되고, 어디로도 요청하지 못한다.
// 스크립트는 시스템 설계의 도해를 넘기는 것 하나만 돈다. 새 창으로 여는 링크는 평소처럼 열린다.
const REPORT_CSP = [
  'sandbox allow-scripts allow-popups allow-popups-to-escape-sandbox', "default-src 'none'", `script-src 'sha256-${createHash('sha256').update(SCRIPT).digest('base64')}'`,
  "style-src 'unsafe-inline'", 'img-src data:', 'media-src data:', "connect-src 'none'", "form-action 'none'", "base-uri 'none'", "frame-ancestors 'self'",
].join('; ');

// 설치하면 보이는 글과 같게 {{HARNESS_REPO}} 를 채운다. 레포에 없는 스킬(~/.claude/skills 의 것)은 null.
function skill(name, catalog) {
  const s = readSkill(SKILLS, name);
  const { label = '', use = '' } = catalog[name] ?? {};
  return { name, label, use, description: s?.description ?? '', body: s?.body.replaceAll('{{HARNESS_REPO}}', REPO.replaceAll('\\', '/')) ?? null };
}

// 켜 둔 채로 하네스를 고쳐도 새로 고침이면 보이도록 요청마다 읽는다.
function view() {
  const { core, teams, jobs, servers, catalog, limits } = readHarness();
  const skills = (names) => names.map((n) => skill(n, catalog));
  const member = ({ id, name, job }) => {
    const j = jobs[job];
    const mcp = j.mcp.map((n) => ({ name: n, label: servers[n].label, use: servers[n].use }));
    return { id, name, job, label: j.label, when: j.when, next: j.next || '없음', auto_next: j.auto_next, model: j.model, mcp, skills: skills(j.skills), preload: skills(j.preload), rules: j.body, rulesLines: lineCount(j.body) };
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
    harnessSkills: skills(HARNESS_SKILLS).filter((s) => s.body !== null),
    installed: own().state === 'mine', // 다른 폴더의 하네스가 설치된 것은 이 팀을 부를 수 있다는 뜻이 아니다
  };
}

class Refused extends Error {}

// 바꾸는 것은 그 직업의 model 한 줄과 이미 설치된 그 직업의 에이전트 파일뿐이다. 하나라도 실패하면 모두 이전 값이다.
function setModel({ job, model } = {}) {
  if (typeof model !== 'string' || !MODELS.includes(model)) throw new Refused(`모델은 ${MODELS.join(' · ')} 가운데 하나입니다`);
  if (typeof job !== 'string' || !Object.hasOwn(readHarness().jobs, job)) throw new Refused('없는 직업입니다');
  changeModel(job, model);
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
  if (url === '/api/reports') {
    try { return json(200, list()); } catch (e) { return json(500, { error: e.message }); }
  }
  if (url.startsWith('/reports/')) {
    const report = open(url);
    return report ? send(200, 'text/html', report, { 'Content-Security-Policy': REPORT_CSP, 'Referrer-Policy': 'no-referrer' }) : send(404, 'text/plain', 'Not Found');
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
