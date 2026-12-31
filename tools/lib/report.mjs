// 보고서를 만들고(create), 다 썼는지 보고 파일 하나로 묶는다(finish). 뼈대와 모양은 tools/report/ 에 있다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOCS, files, metaOf, readFile } from './docs.mjs';
import { readHarness, REPO } from './harness.mjs';
import { all, escape, parse, select, textOf, unknownNames } from './html.mjs';
import { KINDS, kindName, lacks, needText } from './kinds.mjs';

export const PARTS = path.join(REPO, 'tools', 'report');
export const SCRIPT = fs.readFileSync(path.join(PARTS, 'flow.js'), 'utf8').replaceAll('\r\n', '\n').trim();
const NOBODY = { team: '직접 처리', author: 'Claude' }; // core.md 가 팀원 없이 하는 일을 부르는 이름
const DRAFT = '<meta name="doc-draft" content="1">\n';
const MAX = 8 * 1024 * 1024;
const MEDIA = { png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp', avif: 'image/avif', svg: 'image/svg+xml', mp4: 'video/mp4', webm: 'video/webm', mp3: 'audio/mpeg', m4a: 'audio/mp4', wav: 'audio/wav' };

export class Refused extends Error {}
const part = (name) => fs.readFileSync(path.join(PARTS, name), 'utf8').replaceAll('\r\n', '\n');
const skeleton = (kind) => part(`skeleton-${kind}.html`);
// 윈도우와 맥에서 모두 쓸 수 있는 폴더 · 파일 이름
const safe = (s) => s.normalize('NFC').replace(/[\\/:*?"<>|\x00-\x1f\x7f]/g, '-').replace(/\s+/g, ' ').replace(/^[. ]+|[. ]+$/g, '').slice(0, 60).trim();

// 팀을 알리지 않으면 멈춘다. 빼도 되게 두면 작은 모델의 팀원이 빼먹어 엉뚱한 팀에 쌓인다.
function writer(id) {
  const members = readHarness().teams.flatMap((t) => (t.members ?? []).map((m) => ({ id: m.id, team: t.name, author: m.name })));
  // claude --agent 로 켠 세션에는 Claude Code 가 팀원 id 를 넣어 준다(2.1.358 에서 확인. 맡겨서 부른 팀원에게는 없다)
  const found = members.find((m) => m.id === id) ?? ((!id || id === 'direct') && members.find((m) => m.id === process.env.CLAUDE_CODE_AGENT));
  if (found) return { team: found.team, author: found.author };
  if (id === 'direct') return NOBODY;
  const who = members.map((m) => `${m.id}(${m.author})`).join(', ') || '없음';
  throw new Refused(`${id ? `팀원 ${id} 이(가) harness/teams.json 에 없습니다` : '누가 만드는지 적지 않아 만들지 않았습니다'}. 둘 가운데 하나를 붙여 다시 실행합니다.
- 팀원으로 불려 일하는 중: --by <내 id>. 내 id 는 받은 지침의 「내 id」 줄에 있습니다. 팀원: ${who}
- 팀원이 아닌 Claude 가 대화하며 직접 만듦: --by direct`);
}

// 한 번에 채운다. 차례로 바꾸면 이름에 적은 {{id}} 같은 글까지 채워진다
const slots = (text, values) => text.replace(/\{\{(\w+)\}\}/g, (whole, key) => (Object.hasOwn(values, key) ? values[key] : whole));

// 화면이나 엔드포인트의 수만큼 되풀이되는 블록을 채운다. groups 가 하나이고 이름이 없으면 도메인 없이 놓는다.
function units(text, groups) {
  const found = [];
  const root = parse(text);
  for (const n of select(root, 'template')) if (n.attrs['data-unit']) found.push({ slot: n.attrs['data-unit'], start: n.start, end: n.end, inner: text.slice(n.inner, n.end - '</template>'.length) });
  if (!found.length) {
    if (groups.length) throw new Refused('이 종류는 --item 과 --domain 을 쓰지 않습니다');
    return text;
  }
  if (!groups.length || groups.some((g) => !g.items.length)) throw new Refused('--item 으로 화면이나 엔드포인트의 이름을 하나 이상 적습니다(--domain 을 쓰면 도메인마다)');
  const split = Boolean(groups[0].name);
  if (split && !found.some((f) => f.slot === 'domain')) throw new Refused('--domain 은 API 명세에만 씁니다');
  const inner = Object.fromEntries(found.map((f) => [f.slot, f.inner]));
  const fill = (s, n, name, id) => slots(s, { n, name: escape(name), id });
  let n = 0;
  const numbered = groups.map((g) => g.items.map((name) => ({ name, n: ++n })));
  const items = (slot, list) => list.map((i) => fill(inner[slot], i.n, i.name, `item-${i.n}`)).join('\n');
  const domains = (slot) => groups.map((g, i) => fill(inner[slot], i + 1, g.name, `domain-${i + 1}`).replace(/<!-- units:(\w+) -->/g, (_, s) => items(s, numbered[i]))).join('\n');
  const all1 = numbered.flat();
  for (const f of found.reverse()) {
    const whole = f.slot === 'domain' || f.slot === 'dnav';
    text = text.slice(0, f.start) + (whole ? (split ? domains(f.slot) : '') : items(f.slot, all1)) + text.slice(f.end);
  }
  const drop = split ? 'plain' : 'domains';
  return text.replace(new RegExp(`[ \\t]*<!-- ${drop} -->[\\s\\S]*?<!-- /${drop} -->\\n?`), '').replace(/[ \t]*<!-- \/?(plain|domains) -->\n?/g, '');
}

export function create({ kind, name, by, groups = [], now = new Date() }) {
  if (!Object.hasOwn(KINDS, kind ?? '')) throw new Refused(`종류는 이 가운데 하나입니다: ${Object.keys(KINDS).join(', ')}`);
  const base = safe((name ?? '').replace(/\.html$/i, ''));
  if (!base) throw new Refused('보고서의 이름을 적습니다');
  const { team, author } = writer(by);
  const two = (n) => String(n).padStart(2, '0');
  const [mo, d, h, mi] = [now.getMonth() + 1, now.getDate(), now.getHours(), now.getMinutes()].map(two);
  const own = { title: escape(name), tools: '../../../tools/report', team: escape(team), author: escape(author), at: `${now.getFullYear()}-${mo}-${d} ${h}:${mi}` };
  const text = units(slots(skeleton(kind).replace('<title>', `${DRAFT}<title>`), own), groups);
  const dir = path.join(DOCS, `${two(now.getFullYear() % 100)}${mo}${d}-${h}${mi}`, safe(team) || NOBODY.team);
  fs.mkdirSync(dir, { recursive: true });
  // 목록은 링크를 따라가지 않으므로, 링크를 지나 다른 곳에 쓰면 보이지 않는 보고서가 된다
  if (fs.realpathSync(dir) !== path.join(fs.realpathSync(REPO), path.relative(REPO, dir))) throw new Refused(`docs 안에 링크가 있어 쓰지 않았습니다: ${dir}`);
  for (let i = 1; ; i += 1) {
    const file = path.join(dir, `${base}${i > 1 ? `-${i}` : ''}.html`);
    try { fs.writeFileSync(file, text, { flag: 'wx' }); } catch (e) { if (e.code === 'EEXIST') continue; throw e; }
    return { file, team, author, line: text.slice(0, text.indexOf('<body')).split('\n').length, label: kindName(kind), need: needText(kind), guide: guide(kind) };
  }
}
export function guide(kind) {
  const own = [kind, kind.split('-')[0]].map((n) => path.join(PARTS, 'guides', `${n}.md`)).find((f) => fs.existsSync(f));
  return `${part('guides/common.md').trim().replace('{{TOOLS}}', PARTS.replaceAll('\\', '/'))}\n\n${fs.readFileSync(own, 'utf8').trim()}`;
}

// 뼈대의 글을 고치지 않은 곳. 짧은 이름과 표의 머리는 그대로 쓸 수 있으므로 보지 않는다.
const BLOCKS = 'h1, p, li, tr, dd, pre, figcaption, .scope > span, .k-nums > div, .k-bnums > div, .k-card, .k-vers > div, .rp-gbars .g, .k-chart svg, svg.k-svg';
function samples(root) {
  const out = new Map();
  for (const n of select(root, BLOCKS)) {
    if ('data-fixed' in n.attrs || n.up.tag === 'thead') continue;
    const text = textOf(n, ' ');
    if (text.replace(/\s/g, '').length >= 8 && !text.includes('{{')) out.set(text, text);
  }
  // 글은 바꾸고 선은 견본 그대로 둔 차트
  for (const n of all(root)) if (n.tag === 'polyline' && n.attrs.points) out.set(n.attrs.points, '차트의 선(polyline 의 points)');
  return out;
}

// CSS 가 다른 파일을 부르는가. u\\72l( 처럼 적은 글자도 풀어서 본다
const plainCss = (css) => css.replace(/\\([0-9a-f]{1,6})\s?|\\(.)/gi, (_, x, c) => c ?? String.fromCodePoint(Math.min(parseInt(x, 16), 0x10FFFF)));
const outside = (css) => /url\((?!\s*['"]?(data:|#))|@import|image-set\(|\bsrc\(/i.test(plainCss(css));
const PAINT = ['style', 'fill', 'stroke', 'filter', 'mask', 'clip-path', 'cursor', 'marker', 'marker-start', 'marker-mid', 'marker-end']; // CSS 값을 적는 속성
const LINKS = ['href', 'xlink:href'];
const DRAWN = ['image', 'use', 'feimage']; // href 의 파일을 그리는 svg 태그
// 옆 파일을 안에 넣는다. 돌려주는 것: { text, problems }
function pack(file, text, root) {
  const problems = [];
  const edits = [];
  const ids = new Set(all(root).map((n) => n.attrs.id).filter(Boolean));
  const say = (n, why) => problems.push(`${text.slice(0, n.start).split('\n').length}번째 줄 <${n.tag}>: ${why}`);
  // 「100%.png」 같은 이름은 있는 그대로, %20 으로 적은 것은 풀어서 찾는다
  const local = (ref) => {
    if (/^file:/i.test(ref)) return fileURLToPath(ref);
    const asIs = path.resolve(path.dirname(file), ref);
    if (fs.existsSync(asIs)) return asIs;
    try { return path.resolve(path.dirname(file), decodeURI(ref)); } catch { return asIs; }
  };
  const embed = (n, key) => {
    const ref = n.attrs[key].trim();
    if (/^data:/i.test(ref) || (ref.startsWith('#') && DRAWN.includes(n.tag))) return;
    if (/^([a-z][a-z0-9+.-]+:)?\/\//i.test(ref) && !/^file:/i.test(ref)) { say(n, `밖의 주소는 넣지 않습니다. 내려받은 파일의 경로를 적습니다(${ref})`); return; }
    const type = MEDIA[path.extname(ref).slice(1).toLowerCase()];
    if (!type) { say(n, `그림 · 영상 · 소리 파일이 아닙니다(${ref})`); return; }
    if (path.basename(ref).startsWith('mood-') && path.dirname(local(ref)) === path.join(PARTS, 'img')) { say(n, '견본 그림이 남음'); return; }
    let data;
    try { data = fs.readFileSync(local(ref)); } catch { say(n, `파일이 없습니다(${ref})`); return; }
    const tag = text.slice(n.start, n.inner);
    edits.push([n.start, n.inner, tag.replace(new RegExp(`(\\s${key}\\s*=\\s*)("[^"]*"|'[^']*'|[^\\s>]+)`, 'i'), (_, a) => `${a}"data:${type};base64,${data.toString('base64')}"`)]);
  };
  for (const n of all(root)) {
    const { tag, attrs } = n;
    if (Object.keys(attrs).some((k) => k.startsWith('on'))) say(n, '스크립트를 넣지 않습니다(on… 속성)');
    for (const key of PAINT) if (attrs[key] && outside(attrs[key])) say(n, `${key} 에서 다른 파일을 부르지 않습니다`);
    if (attrs.background !== undefined) say(n, 'background 속성으로 다른 파일을 부르지 않습니다');
    if (['animate', 'set'].includes(tag) && /href|src/i.test(attrs.attributename ?? '')) say(n, '주소를 바꾸는 움직임을 넣지 않습니다');
    if (tag === 'link') {
      const name = path.basename(attrs.href ?? '');
      // 닫는 태그가 CSS 안에 없고 주석도 없어 한 줄로 이어도 뜻이 같다. 고칠 때 이 줄을 읽어도 잘려서 토큰이 덜 든다.
      if (['report.css', 'flow.css'].includes(name)) edits.push([n.start, n.end, `<style>${part(name).replace(/\/\*[\s\S]*?\*\//g, '').replace(/\n\s*/g, ' ').trim()}</style>`]);
      else say(n, '다른 스타일이나 글꼴을 부르지 않습니다');
    } else if (tag === 'script') {
      if (path.basename(attrs.src ?? '') === 'flow.js') edits.push([n.start, n.end, `<script>${SCRIPT}</script>`]);
      else if (attrs.src || text.slice(n.inner, n.end).replace(/<\/script\s*>$/i, '') !== SCRIPT) say(n, '스크립트를 넣지 않습니다');
    } else if (tag === 'style') {
      if (outside(text.slice(n.inner, n.end))) say(n, '다른 파일을 부르지 않습니다');
    } else if (['iframe', 'object', 'embed', 'base', 'form', 'frame'].includes(tag) || (tag === 'meta' && attrs['http-equiv'])) say(n, '보고서에 쓰지 않는 태그입니다');
    else if (tag === 'a' || tag === 'area') {
      for (const ref of LINKS.map((k) => attrs[k]?.trim()).filter(Boolean)) if (/^#./.test(ref) ? !ids.has(ref.slice(1)) : ref !== '#' && !/^(https?:\/\/|mailto:|tel:)/i.test(ref)) say(n, `열리지 않는 링크입니다(${ref})`);
    } else {
      if (attrs.srcset) say(n, 'srcset 대신 src 에 그림 하나를 적습니다');
      const loads = DRAWN.includes(tag);
      for (const key of ['src', 'poster', ...(loads ? LINKS : [])]) if (attrs[key] !== undefined) embed(n, key);
      if (!loads) for (const key of LINKS) if (attrs[key] && !attrs[key].trim().startsWith('#')) say(n, `${key} 에서 다른 파일을 부르지 않습니다`);
    }
  }
  for (const [a, b, s] of edits.sort((x, y) => y[0] - x[0])) text = text.slice(0, a) + s + text.slice(b);
  return { text, problems };
}

// 묶은 글을 목록이 읽는 대로 읽어 본다. 목록에 제대로 나오지 않을 것이면 고치는 법을 돌려준다.
function unlisted(rel, out, root, title) {
  const kind = select(root, 'meta[name=doc-kind]')[0].attrs.content;
  try {
    const { draft, report } = metaOf(rel, Buffer.from(out));
    if (!draft && report.kind === kind && report.author && report.title === title) return [];
  } catch { /* 종류를 읽지 못함. 아래와 고치는 법이 같다 */ }
  const own = (name) => escape(select(root, `meta[name=doc-${name}]`)[0]?.attrs.content || '확인 필요');
  return [`목록이 머리를 읽지 못합니다. <head> 의 같은 줄을 지우고 <meta charset="utf-8"> 바로 뒤에 아래 다섯 줄을 글자 그대로 넣습니다. 줄 끝에 빈칸을 두지 않고, 줄바꿈은 LF 로 저장합니다
${DRAFT}<meta name="doc-kind" content="${escape(kind)}">
<meta name="doc-team" content="${own('team')}">
<meta name="doc-author" content="${own('author')}">
<title>${escape(title)}</title>
`];
}

// 문제가 하나라도 있으면 파일을 그대로 두고 문제만 돌려준다.
export function finish(given) {
  // 맥은 한글을 자모로 나눠 적은 경로(NFD)도 같은 파일로 연다. 고치는 것은 목록에 있는 이름의 파일이다
  const want = path.resolve(given ?? '').normalize('NFC');
  const rel = files().find((f) => path.join(DOCS, f).normalize('NFC') === want);
  // 화면의 목록과 같은 기준이다. 링크를 지나 docs 밖을 고치거나, 다 됐다고 하고 목록에 없는 일이 없다
  if (!rel) throw new Refused(`docs 안의 보고서가 아닙니다: ${given ?? ''}\n「만들었습니다」에 나온 경로를 그대로 적습니다(docs/<날짜-시각>/<팀>/<이름>.html, 링크는 안 됨)`);
  const file = path.join(DOCS, rel);
  // 윈도우의 편집기가 CRLF 로 저장해도 쓰는 중 표시와 스크립트를 같은 글로 본다
  const text = readFile(file).toString('utf8').replaceAll('\r\n', '\n');
  const root = parse(text);
  const kind = select(root, 'meta[name=doc-kind]')[0]?.attrs.content;
  if (!Object.hasOwn(KINDS, kind ?? '')) throw new Refused('<head> 의 doc-kind 가 바뀌었거나 없습니다. 보고서를 새로 만들어 옮깁니다');
  const problems = lacks(root, KINDS[kind].need).map((s) => `빠진 블록: ${s}`);
  const was = samples(parse(skeleton(kind)));
  const same = [...samples(root)].filter(([key]) => was.has(key)).map(([, shown]) => `견본이 남음: ${shown.length > 60 ? `${shown.slice(0, 60)}…` : shown}`);
  problems.push(...same.slice(0, 20), ...(same.length > 20 ? [`견본이 남음: 그 밖에 ${same.length - 20}곳`] : []));
  const packed = pack(file, text, root);
  problems.push(...packed.problems);
  const h1 = select(root, 'h1')[0];
  const title = h1 && textOf(h1);
  if (h1 && !title) problems.push('제목(h1)이 비었습니다');
  // 목록과 탭의 제목은 h1 의 글을 풀어 쓴다. 풀지 못하면 그 글자가 그대로 보인다
  for (const name of h1 ? unknownNames(h1) : []) problems.push(`제목(h1)의 ${name}: 이름 대신 글자를 그대로 적습니다(· → … 처럼). ${name} 라는 글을 보이려면 &amp;${name.slice(1)} 로 적습니다`);
  const out = packed.text.replace(DRAFT, '').replace(/<title>[^<]*<\/title>/, () => `<title>${escape(title ?? '')}</title>`);
  problems.push(...(title ? unlisted(rel, out, root, title) : []));
  const size = Buffer.byteLength(out);
  if (size > MAX) problems.push(`파일이 ${(size / 1024 / 1024).toFixed(1)}MB 입니다. 그림을 줄여 8MB 아래로 맞춥니다`);
  if (problems.length) return { file, problems };
  // 쓰다가 끊겨도 반쪽이 남지 않게 옆에 쓰고 바꾼다. 점으로 시작하는 파일은 목록에 나오지 않는다.
  const temp = path.join(path.dirname(file), `.${process.pid}.simple-harness-tmp`);
  try { fs.writeFileSync(temp, out); fs.renameSync(temp, file); } finally { fs.rmSync(temp, { force: true }); }
  return { file, title, size, problems };
}
