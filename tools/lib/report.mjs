// 보고서를 만들고(create), 다 썼는지 보고 파일 하나로 묶는다(finish). 뼈대와 모양은 tools/report/ 에 있다.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DOCS } from './docs.mjs';
import { readHarness, REPO } from './harness.mjs';
import { all, escape, parse, select, textOf } from './html.mjs';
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

function writer(id) {
  if (!id) return NOBODY;
  for (const t of readHarness().teams) for (const m of t.members ?? []) if (m.id === id) return { team: t.name, author: m.name };
  throw new Refused(`팀원 ${id} 이(가) harness/teams.json 에 없습니다`);
}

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
  const fill = (s, n, name, id) => s.replaceAll('{{n}}', n).replaceAll('{{name}}', () => escape(name)).replaceAll('{{id}}', id);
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
  const text = units(skeleton(kind), groups)
    .replace('<title>', `${DRAFT}<title>`).replaceAll('{{title}}', () => escape(name)).replaceAll('{{tools}}', '../../../tools/report')
    .replaceAll('{{team}}', () => escape(team)).replaceAll('{{author}}', () => escape(author)).replaceAll('{{at}}', `${now.getFullYear()}-${mo}-${d} ${h}:${mi}`);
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

const outside = (s) => /url\(\s*['"]?(?!data:|#)|@import/i.test(s);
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
    if (/^data:/i.test(ref) || (ref.startsWith('#') && ['use', 'image'].includes(n.tag))) return;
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
    if (attrs.style && outside(attrs.style)) say(n, 'style 에서 다른 파일을 부르지 않습니다');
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
    else if (tag === 'a' && attrs.href) {
      const ref = attrs.href.trim();
      if (/^#./.test(ref) ? !ids.has(ref.slice(1)) : ref !== '#' && !/^(https?:\/\/|mailto:|tel:)/i.test(ref)) say(n, `열리지 않는 링크입니다(${ref})`);
    } else {
      if (attrs.srcset) say(n, 'srcset 대신 src 에 그림 하나를 적습니다');
      for (const key of ['src', 'poster', ...(['image', 'use'].includes(tag) ? ['href', 'xlink:href'] : [])]) if (attrs[key] !== undefined) embed(n, key);
    }
  }
  for (const [a, b, s] of edits.sort((x, y) => y[0] - x[0])) text = text.slice(0, a) + s + text.slice(b);
  return { text, problems };
}

// 문제가 하나라도 있으면 파일을 그대로 두고 문제만 돌려준다.
export function finish(given) {
  const file = path.resolve(given ?? '');
  const inside = path.relative(DOCS, file).split(path.sep);
  if (!given || inside.length !== 3 || inside[0] === '..' || !file.endsWith('.html') || !fs.lstatSync(file, { throwIfNoEntry: false })?.isFile()) throw new Refused(`docs 안의 보고서가 아닙니다: ${given ?? ''}`);
  const text = fs.readFileSync(file, 'utf8');
  const root = parse(text);
  const kind = select(root, 'meta[name=doc-kind]')[0]?.attrs.content;
  if (!Object.hasOwn(KINDS, kind ?? '')) throw new Refused('<head> 의 doc-kind 가 바뀌었거나 없습니다. 보고서를 새로 만들어 옮깁니다');
  const problems = lacks(root, KINDS[kind].need).map((s) => `빠진 블록: ${s}`);
  const was = samples(parse(skeleton(kind)));
  const same = [...samples(root)].filter(([key]) => was.has(key)).map(([, shown]) => `견본이 남음: ${shown.length > 60 ? `${shown.slice(0, 60)}…` : shown}`);
  problems.push(...same.slice(0, 20), ...(same.length > 20 ? [`견본이 남음: 그 밖에 ${same.length - 20}곳`] : []));
  const left = text.match(/\{\{(title|team|author|at|n|name|id|tools)\}\}/);
  if (left) problems.push(`채우지 않은 자리: ${left[0]}`);
  const packed = pack(file, text, root);
  problems.push(...packed.problems);
  const title = select(root, 'h1')[0] && textOf(select(root, 'h1')[0]);
  const out = packed.text.replace(DRAFT, '').replace(/<title>[^<]*<\/title>/, () => `<title>${escape(title ?? '')}</title>`);
  const size = Buffer.byteLength(out);
  if (size > MAX) problems.push(`파일이 ${(size / 1024 / 1024).toFixed(1)}MB 입니다. 그림을 줄여 8MB 아래로 맞춥니다`);
  if (problems.length) return { file, problems };
  // 쓰다가 끊겨도 반쪽이 남지 않게 옆에 쓰고 바꾼다. 점으로 시작하는 파일은 목록에 나오지 않는다.
  const temp = path.join(path.dirname(file), `.${process.pid}.simple-harness-tmp`);
  try { fs.writeFileSync(temp, out); fs.renameSync(temp, file); } finally { fs.rmSync(temp, { force: true }); }
  return { file, title, size, problems };
}
