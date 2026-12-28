// 구성 보기 화면의 서버. 이 컴퓨터(127.0.0.1)에서만 열리고, 파일을 읽기만 한다. 실행: node tools/serve.mjs
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { REPO, readHarness } from './lib/harness.mjs';
import { readManifest } from './lib/files.mjs';

const HOST = '127.0.0.1';
const FIRST_PORT = 4780;
const WEB = path.join(REPO, 'web');
const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml' };

// 켜 둔 채로 하네스를 고쳐도 새로 고침이면 보이도록 요청마다 읽는다.
function view() {
  const { core, crews, jobs, servers } = readHarness();
  const member = ({ id, name, job }) => {
    const j = jobs[job];
    const mcp = j.mcp.map((n) => ({ name: n, label: servers[n].label, use: servers[n].use }));
    return { id, name, job, label: j.label, when: j.when, next: j.next || '없음', auto_next: j.auto_next, model: j.model, mcp, skills: j.skills, rules: j.body };
  };
  return {
    core,
    crews: crews.map((c) => ({ id: c.id, name: c.name, members: (c.members ?? []).map(member) })),
    installed: readManifest()?.repo === REPO, // 다른 폴더의 하네스가 설치된 것은 이 크루를 부를 수 있다는 뜻이 아니다
  };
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
    res.writeHead(status, { 'Content-Type': `${type}; charset=utf-8`, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
    res.end(req.method === 'HEAD' ? undefined : data);
  };
  // 바깥 웹 페이지가 자기 도메인을 127.0.0.1 로 돌려 이 내용을 읽어 가는 것을 막는다(DNS rebinding).
  const { port } = server.address();
  if (![`${HOST}:${port}`, `localhost:${port}`].includes(req.headers.host)) return send(403, 'text/plain', 'Forbidden');
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(405, 'text/plain', 'Method Not Allowed', { Allow: 'GET, HEAD' });
  const url = req.url.split('?')[0];
  if (url === '/api/harness') {
    try { return send(200, 'application/json', JSON.stringify(view())); } catch (e) { return send(500, 'application/json', JSON.stringify({ error: e.message })); }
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
