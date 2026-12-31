// docs/<YYMMDD-HHMM>/<팀>/<이름>.html 에 모인 보고서의 목록. 서버와 보고서 도구가 같은 것을 쓴다.
import fs from 'node:fs';
import path from 'node:path';
import { REPO } from './harness.mjs';
import { unescape } from './html.mjs';
import { KINDS, kindName } from './kinds.mjs';

export const DOCS = path.join(REPO, 'docs');
const STAMP = /^(\d\d)(0[1-9]|1[0-2])(0[1-9]|[12]\d|3[01])-([01]\d|2[0-3])([0-5]\d)$/;
const HEAD_MAX = 16 * 1024; // 종류 · 팀 · 제목은 스타일보다 앞에 있다. 큰 보고서를 다 읽지 않는다

export function readFile(file, max) {
  // 훑은 뒤에 링크로 바뀌었어도 따라가지 않는다(윈도우에는 이 표시가 없다)
  const fd = fs.openSync(file, fs.constants.O_RDONLY | (fs.constants.O_NOFOLLOW ?? 0));
  try {
    if (!max) return fs.readFileSync(fd);
    const buf = Buffer.alloc(max);
    return buf.subarray(0, fs.readSync(fd, buf, 0, max, 0));
  } finally { fs.closeSync(fd); }
}

// 링크는 폴더든 파일이든 빼므로 docs/ 밖의 것은 나오지 않는다. 읽지 못한 폴더는 broken 에 적고 나머지를 계속 본다.
export function files(broken = []) {
  const inside = (rel, want) => {
    try {
      return fs.readdirSync(path.join(DOCS, rel), { withFileTypes: true }).filter((e) => !e.name.startsWith('.') && want(e)).map((e) => (rel ? `${rel}/${e.name}` : e.name));
    } catch (e) { broken.push({ path: rel, error: e.message }); return []; }
  };
  if (!fs.lstatSync(DOCS, { throwIfNoEntry: false })?.isDirectory()) return [];
  return inside('', (e) => e.isDirectory() && STAMP.test(e.name))
    .flatMap((day) => inside(day, (e) => e.isDirectory()))
    .flatMap((team) => inside(team, (e) => e.isFile() && e.name.endsWith('.html')));
}

// data: 파일의 앞부분. 검사도 저장하기 직전의 글을 이것으로 읽어, 다 됐다고 한 보고서가 목록에서 빠지지 않는다.
export function metaOf(rel, data) {
  const head = data.subarray(0, HEAD_MAX).toString('utf8');
  const meta = (name) => { const m = new RegExp(`<meta name="doc-${name}" content="([^"]*)">`).exec(head); return m && unescape(m[1]); };
  const kind = meta('kind');
  if (!kind || !Object.hasOwn(KINDS, kind)) throw new Error('보고서의 종류를 읽을 수 없습니다');
  const [day, team, name] = rel.split('/');
  const [, y, mo, d, h, mi] = STAMP.exec(day);
  return {
    draft: /<meta\s[^>]*\bname\s*=\s*["']?doc-draft/i.test(head.split('<body')[0]), // 표시를 다른 꼴로 다시 썼어도 쓰는 중이다
    report: {
      at: `20${y}-${mo}-${d} ${h}:${mi}`, team: meta('team') || team, kind, label: kindName(kind),
      title: unescape(/<title>([^<]*)<\/title>/.exec(head)?.[1] ?? '').trim() || name.slice(0, -5), author: meta('author') ?? '',
      url: `/reports/${rel.split('/').map(encodeURIComponent).join('/')}`,
    },
  };
}

// 최신순. 쓰는 중인 것은 수만 세고, 망가진 것은 까닭과 함께 따로 낸다.
export function list() {
  const broken = [];
  const found = [];
  let drafts = 0;
  for (const rel of files(broken)) {
    try {
      const { draft, report } = metaOf(rel, readFile(path.join(DOCS, rel), HEAD_MAX));
      if (draft) drafts += 1;
      else found.push({ report, time: fs.lstatSync(path.join(DOCS, rel)).mtimeMs });
    } catch (e) { broken.push({ path: rel, error: e.message }); }
  }
  found.sort((a, b) => (a.report.at === b.report.at ? b.time - a.time : a.report.at < b.report.at ? 1 : -1));
  return { reports: found.map((f) => f.report), drafts, broken };
}

// 주소로 파일 경로를 만들지 않는다. 목록에 똑같은 것이 있을 때만 그 파일을 연다.
export function open(url) {
  try {
    const want = decodeURIComponent(url.slice('/reports/'.length));
    const rel = files().find((f) => f === want);
    return rel ? readFile(path.join(DOCS, rel)) : null;
  } catch { return null; }
}
