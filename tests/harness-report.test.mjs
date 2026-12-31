// 보고서: 저장 자리, 종류마다 만들기 · 검사 · 파일 하나로 묶기, 목록 API, docs 밖 거절, 지우기 · 다시 설치. 실행: node --test
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { SRC, pass, setup, snap } from './setup.mjs';
import { LIMITS, coreLineCount, readHarness, readSkill } from '../tools/lib/harness.mjs';
import { all, parse, select, textOf } from '../tools/lib/html.mjs';
import { KINDS } from '../tools/lib/kinds.mjs';

const PARTS = path.join(SRC, 'tools/report');
const IDS = ['qa', 'analysis', 'market-stock', 'market-macro', 'market-company', 'research', 'research-topics', 'research-factcheck', 'general-narrative', 'general-data', 'general-list', 'general-compare', 'general-timeline', 'plan', 'idea', 'moodboard', 'uiux', 'api', 'guide', 'system'];
const UNITS = { uiux: ['--item', '목록', '--item', '상세'], api: ['--item', 'GET /a', '--item', 'POST /b'] };
const DOMAINS = ['--domain', '회원', '--item', 'GET /a', '--item', 'POST /b', '--domain', '예약', '--item', 'GET /c'];
const read = (f) => fs.readFileSync(f, 'utf8');

const make = (x, kind, name = '이름', args = UNITS[kind] ?? []) => {
  const r = x.run('report', x.repo, { args: ['new', kind, name, ...args, ...(args.includes('--by') ? [] : ['--by', 'direct'])], env: { CLAUDE_CODE_AGENT: '' } });
  return { ...r, file: /^만들었습니다: (.*)$/m.exec(r.out)?.[1] };
};
const check = (x, file) => x.run('report', x.repo, { args: ['check', file] });
// 견본 글을 모두 다른 글로 바꾼다. 태그와 이름표(종류 · 팀 · 작성자), 수를 세는 진행 표시는 그대로 둔다.
function write(x, file) {
  let text = read(file);
  const edits = [];
  for (const n of all(parse(text))) {
    const near = `${n.up.attrs.class} ${n.up.up?.attrs.class}`;
    if (n.tag === '#text' && n.text.trim() && !['title', 'style', 'script'].includes(n.up.tag) && !/k-kind|k-who|k-meta/.test(near) && n.up.attrs.id !== 'k-prog-t') edits.push([n.end, n.end, '′']);
    if (n.tag === 'polyline') edits.push([n.start, n.inner, text.slice(n.start, n.inner).replace(/points="[^"]*"/, 'points="1,1 2,2"')]);
    if (n.tag === 'img' && n.attrs.src.includes('/mood-')) edits.push([n.start, n.inner, `<img class="img" src="${x.png}" alt="그림">`]);
  }
  for (const [a, b, s] of edits.sort((p, q) => q[0] - p[0])) text = text.slice(0, a) + s + text.slice(b);
  // 도메인 요약 표는 도메인 수만큼 줄을 둔다
  if (text.includes('id="domain-2"')) text = text.replace(/(<table class="k-comp k-doms">[\s\S]*?<tbody>)(<tr>[\s\S]*?<\/tr>)/, '$1$2$2');
  fs.writeFileSync(file, text);
}
const ready = (t) => {
  const x = setup(t);
  x.png = path.join(x.root, '그림 100%.png');
  fs.writeFileSync(x.png, Buffer.from('iVBORw0KGgo=', 'base64'));
  return x;
};
function done(x, kind, name, args) {
  const r = make(x, kind, name, args);
  pass(r);
  write(x, r.file);
  pass(check(x, r.file));
  return r.file;
}

test('종류: 뼈대 20개가 종류 표와 하나씩 맞고, 종류마다 쓰는 규칙이 있음', () => {
  assert.deepEqual(Object.keys(KINDS), IDS);
  assert.deepEqual(fs.readdirSync(PARTS).filter((f) => f.startsWith('skeleton-')).sort(), IDS.map((k) => `skeleton-${k}.html`).sort());
  for (const id of IDS) assert.ok([id, id.split('-')[0]].some((n) => fs.existsSync(path.join(PARTS, 'guides', `${n}.md`))), id);
  const skill = read(path.join(SRC, 'skills/harness-report/SKILL.md'));
  for (const id of IDS) assert.ok(skill.includes(`\`${id}\``), id);
});

for (const [kind, args, label] of [...IDS.map((k) => [k, UNITS[k] ?? [], k]), ['api', DOMAINS, 'api(도메인)']]) {
  test(`만들기 · 검사 · 파일 하나: ${label}`, (t) => {
    const x = ready(t);
    const r = make(x, kind, '봄 <행사> 정리', [...args, '--by', 'planner-1']);
    pass(r);
    const [day, team, name] = path.relative(path.join(x.repo, 'docs'), r.file).split(path.sep);
    assert.match(day, /^\d{6}-\d{4}$/);
    assert.deepEqual([team, name], ['개발', '봄 -행사- 정리.html']);
    const text = read(r.file);
    assert.doesNotMatch(text, /\{\{|data-unit|<!-- \/?(plain|domains|units)/);
    assert.ok(text.includes(`<meta name="doc-kind" content="${kind}">`) && text.includes('content="개발"') && text.includes('content="은별"'));
    assert.match(textOf(select(parse(text), '.k-meta')[0]), /^개발·은별·\d{4}-\d\d-\d\d \d\d:\d\d$/);
    assert.equal(text.split('\n')[Number(/^(\d+)번째 줄/m.exec(r.out)[1]) - 1].slice(0, 5), '<body');
    // 부르는 CSS 는 정말 있는 파일이라, 쓰는 동안 열어도 모양이 보인다
    for (const n of select(parse(text), 'link')) assert.ok(fs.existsSync(path.join(path.dirname(r.file), n.attrs.href)), n.attrs.href);

    // 견본 그대로는 통과하지 못하고, 파일은 그대로다
    const no = check(x, r.file);
    assert.equal(no.ok, false);
    assert.match(no.out, /견본이 남음/);
    assert.doesNotMatch(no.out, args === DOMAINS ? /빠진 블록: (?!도메인의 수)/ : /빠진 블록/);
    assert.equal(read(r.file), text);

    write(x, r.file);
    pass(check(x, r.file));
    const out = read(r.file);
    const root = parse(out);
    for (const n of all(root)) {
      assert.notEqual(n.tag, 'link');
      for (const key of ['src', 'poster', 'xlink:href']) if (n.attrs[key] !== undefined) assert.match(n.attrs[key], /^(data:|#)/, `${n.tag} ${key}`);
    }
    assert.doesNotMatch(out, /url\((?!["']?(data:|#))|@import|doc-draft|tools\/report/);
    assert.equal(textOf(select(root, 'title')[0]), textOf(select(root, 'h1')[0]));
    assert.ok(out.indexOf('</title>') < 4000 && out.indexOf('</title>') < out.indexOf('<style>')); // 목록은 앞부분만 읽는다
    // 다시 검사해도 같다
    pass(check(x, r.file));
    assert.equal(read(r.file), out);
    assert.deepEqual(fs.readdirSync(path.dirname(r.file)), [name]);
  });
}

test('빼면 안 되는 블록: 종류마다 하나씩 지우면 무엇이 빠졌는지 알리고 파일은 그대로', (t) => {
  const x = ready(t);
  for (const kind of IDS) {
    const { file } = make(x, kind, kind);
    write(x, file);
    const text = read(file);
    for (const rule of KINDS[kind].need) {
      if (typeof rule === 'function') continue;
      const [what, selector] = rule;
      let cut = text;
      // 겹쳐 있으면 바깥 것만 지운다
      const hits = select(parse(text), selector);
      for (const n of hits.filter((h) => !hits.some((o) => o !== h && o.start <= h.start && o.end >= h.end)).reverse()) cut = cut.slice(0, n.start) + cut.slice(n.end);
      fs.writeFileSync(file, cut);
      const r = check(x, file);
      assert.ok(!r.ok && r.out.includes(`빠진 블록: ${what}`), `${kind} ${what}: ${r.out}`);
      assert.equal(read(file), cut);
    }
  }
});

test('묶음 안의 블록과 수: 문구 표, 탭과 화면의 수, 권한, 사실 확인 표의 열, 진행 표시, 그림의 출처', (t) => {
  const x = ready(t);
  for (const [kind, from, to, why] of [
    ['uiux', '<table class="k-comp k-copy">', '<table class="k-comp">', /화면 1: 문구 표/],
    ['uiux', '<a href="#item-2" data-s="item-2">', '<a href="#item-1">가</a><a href="#item-2">', /화면의 수가 다름/],
    ['api', 'class="k-auth"', '', /엔드포인트 1: 권한/],
    ['research-factcheck', '<th>판정 근거′</th>', '', /여섯 열 \(지금 5열\)/],
    ['guide', '0 / 5', '0 / 4', /「0 \/ 5」/],
    ['moodboard', '<em class="k-src">', '<em>', /그림 칸\(\.k-pin\) 1: 출처/],
  ]) {
    const { file } = make(x, kind, `${kind} 고침`);
    write(x, file);
    assert.ok(read(file).includes(from), `${kind} ${from}`);
    fs.writeFileSync(file, read(file).replace(from, to));
    const r = check(x, file);
    assert.equal(r.ok, false, kind);
    assert.match(r.out, why);
  }
});

test('밖의 것과 스크립트: 넣지 못하는 것은 까닭을 알리고 파일을 그대로 둠', (t) => {
  const x = ready(t);
  const file = done(x, 'general-data', '밖');
  const good = read(file);
  const add = (s) => good.replace('</main>', () => `${s}</main>`);
  for (const [bad, why] of [
    ['<img src="https://example.com/a.png" alt="">', /밖의 주소/], ['<img src="//example.com/a.png" alt="">', /밖의 주소/], ['<img src="none.png" alt="">', /파일이 없습니다/],
    ['<img src="/etc/hosts" alt="">', /그림 · 영상 · 소리 파일이 아닙니다/], ['<script>fetch("/api/model")</script>', /스크립트/], ['<script src="https://example.com/a.js"></script>', /스크립트/],
    ['<p onclick="a()">가</p>', /스크립트/], ['<iframe src="https://example.com"></iframe>', /쓰지 않는 태그/], ['<link rel="stylesheet" href="https://example.com/a.css">', /스타일이나 글꼴/],
    ['<style>p{background:url(a.png)}</style>', /다른 파일/], ['<p style="background:url(a.png)">가</p>', /다른 파일/], ['<p style="background:url( a.png )">가</p>', /다른 파일/], [`<p style="background:url( 'https://example.com/a.png' )">가</p>`, /다른 파일/], ['<a href="other.html">가</a>', /열리지 않는 링크/], ['<a href="#none">가</a>', /열리지 않는 링크/],
    ['<a href="javascript:alert(1)">가</a>', /열리지 않는 링크/], [`<img src="${x.png}" srcset="b.png 2x" alt="">`, /srcset/],
    ['<svg><a xlink:href="javascript:alert(1)"><text>가</text></a></svg>', /열리지 않는 링크/], ['<map><area href="javascript:alert(1)"></map>', /열리지 않는 링크/], ['<a href="https://example.com" xlink:href="javascript:alert(1)">가</a>', /열리지 않는 링크/],
    ['<svg><a href="#"><animate attributeName="href" values="javascript:alert(1)"/></a></svg>', /주소를 바꾸는/], ['<svg><set attributeName="xlink:href" to="javascript:alert(1)"/></svg>', /주소를 바꾸는/],
    [`<p style="background:image-set('a.png' 1x)">가</p>`, /다른 파일/], [`<style>p{background:-webkit-image-set("https://example.com/a.png" 1x)}</style>`, /다른 파일/], ['<p style="background:u\\72l(a.png)">가</p>', /다른 파일/],
    ['<table background="https://example.com/a.png"></table>', /다른 파일/], ['<svg><rect fill="url(https://example.com/a.svg#b)"/></svg>', /다른 파일/], ['<svg><feImage href="https://example.com/a.png"/></svg>', /밖의 주소/], ['<svg><linearGradient href="https://example.com/a.svg#b"/></svg>', /다른 파일/],
  ]) {
    fs.writeFileSync(file, add(bad));
    const r = check(x, file);
    assert.equal(r.ok, false, bad);
    assert.match(r.out, why, bad);
    assert.equal(read(file), add(bad));
  }
  fs.writeFileSync(file, add(`<img src="${path.relative(path.dirname(file), x.png).replaceAll('\\', '/')}" alt=""><a href="https://example.com">출처</a>`));
  pass(check(x, file));
  assert.ok(read(file).includes('src="data:image/png;base64,iVBORw0KGgo="'));
  // 문서 안의 것을 가리키는 것과 글로 적은 주소는 막지 않는다
  fs.writeFileSync(file, add('<svg><defs><linearGradient id="g"/><linearGradient id="h" href="#g"/></defs><rect fill="url( #g )"/><a href="https://example.com"><text>가</text></a></svg><p title="url(a.png)">url(a.png) 와 image-set() 은 CSS 입니다</p><p style="background:url( data:image/png;base64,AA== )">가</p><p style="background:url( \'data:image/png;base64,AA==\' )">가</p>'));
  pass(check(x, file));
  const big = path.join(x.root, 'big.png');
  fs.writeFileSync(big, Buffer.alloc(7 * 1024 * 1024));
  fs.writeFileSync(file, add(`<img src="${big}" alt="">`));
  assert.match(check(x, file).out, /8MB 아래로/);
});

test('저장 자리: 어디서 일하든 하네스의 docs, 같은 이름은 덮어쓰지 않고, 팀원이 아니면 「직접 처리」', (t) => {
  const x = ready(t);
  const away = path.join(x.root, '다른 폴더');
  fs.mkdirSync(away);
  const run = (...args) => spawnSync(process.execPath, [path.join(x.repo, 'tools/report.mjs'), ...args], { cwd: away, encoding: 'utf8', env: { ...process.env, CLAUDE_CODE_AGENT: '' } });
  const files = [1, 2, 3].map(() => /^만들었습니다: (.*)$/m.exec(run('new', 'qa', '같은 이름', '--by', 'direct').stdout)[1]);
  assert.equal(new Set(files).size, 3);
  assert.deepEqual(fs.readdirSync(away), []);
  for (const f of files) assert.equal(path.relative(path.join(x.repo, 'docs'), f).split(path.sep)[1], '직접 처리');
  assert.ok(read(files[0]).includes('content="Claude"'));
  // 이름과 팀 이름이 폴더를 벗어나지 못한다
  x.edit('teams.json', () => JSON.stringify({ teams: [{ id: 'a', name: '../../밖/팀', members: [{ id: 'one', name: '가 & 나', job: 'qa' }] }] }));
  const r = make(x, 'qa', '../../../탈출', ['--by', 'one']);
  pass(r);
  assert.deepEqual(path.relative(path.join(x.repo, 'docs'), r.file).split(path.sep).slice(1), ['-..-밖-팀', '-..-..-탈출.html']);
  assert.ok(read(r.file).includes('<meta name="doc-author" content="가 &amp; 나">'));
  const before = snap(x.root);
  for (const [args, why] of [
    [['new', 'qa', '이름', '--by', 'nobody'], /nobody 이\(가\)[\s\S]*one\(가 & 나\)/], [['new', 'qa', '이름'], /--by <내 id>[\s\S]*one\(가 & 나\)[\s\S]*--by direct/], [['new', 'none', '이름'], /종류는 이 가운데/], [['new', 'constructor', '이름'], /종류는 이 가운데/], [['new', 'qa', '..'], /이름을 적습니다/],
    [['new', 'qa'], /쓰는 법/], [['new', 'uiux', '이름', '--by', 'one'], /--item/], [['new', 'qa', '이름', '--by', 'one', '--item', '가'], /쓰지 않습니다/], [['new', 'uiux', '이름', '--by', 'one', '--domain', '가', '--item', '나'], /API 명세에만/],
    [['new', 'api', '이름', '--by', 'one', '--domain', '가'], /하나 이상/], [['new', 'api', '이름', '--item', '가', '--domain', '나', '--item', '다'], /앞에 적습니다/], [['new', 'qa', '이름', '--by'], /쓰는 법/],
    [['check', x.png], /docs 안의 보고서가 아닙니다/], [['check'], /쓰는 법/],
  ]) {
    const bad = run(...args);
    assert.equal(bad.status, 1, args.join(' '));
    assert.match(bad.stderr, why, args.join(' '));
  }
  assert.deepEqual(snap(x.root), before);
});

test('팀원의 세션: --by 를 빼거나 direct 로 적어도 그 팀에 저장되고, 적은 팀원 id 가 먼저', (t) => {
  const x = ready(t);
  const team = (args, agent) => {
    const r = x.run('report', x.repo, { args: ['new', 'qa', '이름', ...args], env: { CLAUDE_CODE_AGENT: agent } });
    return /^보고서 · QA · (.*)$/m.exec(r.out)?.[1] ?? r.out;
  };
  assert.equal(team([], 'comments-1'), '채널 관리 · 소라');
  assert.equal(team(['--by', 'direct'], 'comments-1'), '채널 관리 · 소라');
  assert.equal(team(['--by', 'planner-1'], 'comments-1'), '개발 · 은별');
  assert.equal(team(['--by', 'direct'], 'general-purpose'), '직접 처리 · Claude');
  assert.match(team([], 'general-purpose'), /--by direct/);
});

test('글에 적은 {{name}}: 이름, 엔드포인트, 본문에 있어도 그대로 남음', (t) => {
  const x = ready(t);
  const { file } = make(x, 'api', '{{team}} 과 {{n}} 쓰는 법', ['--item', 'GET /a/{{id}}', '--item', 'GET /b/{{name}}/{{team}}']);
  const text = read(file);
  assert.equal(textOf(select(parse(text), 'title')[0]), '{{team}} 과 {{n}} 쓰는 법');
  for (const s of ['GET /a/{{id}}', 'GET /b/{{name}}/{{team}}']) assert.ok(text.includes(s), s);
  write(x, file);
  fs.writeFileSync(file, read(file).replace('</main>', '<p>템플릿의 {{name}} 자리와 {{title}}</p></main>'));
  pass(check(x, file));
  assert.ok(read(file).includes('템플릿의 {{name}} 자리와 {{title}}'));
});

test('줄바꿈이 CRLF 인 초안: 쓰는 중 표시가 떨어져 목록에 나오고, 다시 검사해도 통과', async (t) => {
  const x = ready(t);
  const call = await serve(t, x);
  const { file } = make(x, 'system', '윈도우에서 씀');
  write(x, file);
  fs.writeFileSync(file, read(file).replaceAll('\n', '\r\n'));
  pass(check(x, file));
  assert.ok(!read(file).includes('doc-draft'));
  const { reports, drafts } = JSON.parse((await call('/api/reports')).body);
  assert.deepEqual([reports.length, drafts], [1, 0]);
  fs.writeFileSync(file, read(file).replaceAll('\n', '\r\n'));
  pass(check(x, file));
});

test('다시 쓴 머리: 목록이 읽지 못하면 까닭과 고치는 법을 알리며 거절하고, 알려 준 줄로 되돌리면 목록에 나옴', async (t) => {
  const x = ready(t);
  const call = await serve(t, x);
  const { file } = make(x, 'qa', '머리', ['--by', 'planner-1']);
  write(x, file);
  const good = read(file);
  const draft = '<meta name="doc-draft" content="1">';
  const kind = '<meta name="doc-kind" content="qa">';
  const author = '<meta name="doc-author" content="은별">';
  for (const [name, from, to] of [
    ['표시: 닫는 빗금', draft, '<meta name="doc-draft" content="1" />'], ['표시: 작은따옴표', draft, "<meta name='doc-draft' content='1'>"], ['표시: 속성 순서', draft, '<meta content="1" name="doc-draft">'],
    ['표시: 줄 끝 빈칸', draft, `${draft} `], ['표시: 줄바꿈 없음', `${draft}\n`, draft], ['CR 만 쓴 줄바꿈', '\n', '\r'],
    ['종류: 닫는 빗금', kind, '<meta name="doc-kind" content="qa" />'], ['종류: 작은따옴표', kind, "<meta name='doc-kind' content='qa'>"], ['종류: 속성 순서', kind, '<meta content="qa" name="doc-kind">'],
    ['16KB 넘는 머리', '<meta charset', `<!--${'x'.repeat(17000)}--><meta charset`], ['작성자: 닫는 빗금', author, '<meta name="doc-author" content="은별" />'], ['제목이 16KB 뒤', '<title>', `<!--${'x'.repeat(17000)}--><title>`],
  ]) {
    assert.ok(good.includes(from), name);
    const text = good.replaceAll(from, () => to);
    fs.writeFileSync(file, text);
    const r = check(x, file);
    assert.equal(r.ok, false, name);
    assert.match(r.out, /목록이 머리를 읽지 못합니다/, name);
    for (const line of [draft, kind, author]) assert.ok(r.out.includes(`\n${line}\n`), `${name} ${line}`);
    assert.equal(read(file), text, name);
    assert.equal(JSON.parse((await call('/api/reports')).body).reports.filter((v) => v.author === '은별' && v.kind === 'qa').length, 0, name);
  }
  // 알려 준 줄을 그대로 머리에 넣으면 통과한다
  fs.writeFileSync(file, good.replace(kind, '<meta content="qa" name="doc-kind">').replace(draft, "<meta name='doc-draft' content='1'>"));
  const lines = check(x, file).out.split('\n').filter((l) => /^<(meta name="doc-|title>)/.test(l));
  fs.writeFileSync(file, read(file).replace(/<meta [^>]*doc-[^>]*>\n/g, '').replace(/<title>[^<]*<\/title>/, () => lines.join('\n')));
  pass(check(x, file));
  const { reports: [one], drafts, broken } = JSON.parse((await call('/api/reports')).body);
  assert.deepEqual([one.team, one.author, one.kind, one.title, drafts, broken], ['개발', '은별', 'qa', textOf(select(parse(good), 'h1')[0]), 0, []]);
});

const titled = (x, title) => {
  const { file } = make(x, 'qa', '제목', ['--by', 'planner-1']);
  write(x, file);
  fs.writeFileSync(file, read(file).replace(/<h1>[\s\S]*?<\/h1>/, () => `<h1>${title}</h1>`));
  return file;
};

test('제목의 이름 entity: 풀지 못하는 것은 거절하고, 풀 수 있는 것과 일부러 적은 글은 목록에 맞게 나옴', async (t) => {
  const x = ready(t);
  const call = await serve(t, x);
  for (const [title, name] of [['가&middot;나', '&middot;'], ['가 <em>&rarr;</em> 나', '&rarr;'], ['1&ndash;2월', '&ndash;'], ['가&hellip;', '&hellip;'], ['&constructor;', '&constructor;'], ['&amp;middot; 와 &frac12;', '&frac12;']]) {
    const file = titled(x, title);
    const text = read(file);
    const r = check(x, file);
    assert.equal(r.ok, false, title);
    assert.ok(r.out.includes(`제목(h1)의 ${name}`) && r.out.includes('글자를 그대로 적습니다'), r.out);
    assert.equal(read(file), text, title);
    fs.rmSync(file);
  }
  for (const [title, want] of [['&amp;middot; 쓰는 법', '&middot; 쓰는 법'], ['가·나 → 다…', '가·나 → 다…'], ['가&#183;나 &#x2192; 다', '가·나 → 다'], ['R&amp;D &lt;새 것&gt;&nbsp;정리', 'R&D <새 것> 정리'], ['R&D 정리', 'R&D 정리']]) {
    const file = titled(x, title);
    pass(check(x, file));
    assert.deepEqual(JSON.parse((await call('/api/reports')).body).reports.map((v) => v.title), [want]);
    fs.rmSync(file);
  }
});

test('빈 제목: 거절하고 파일은 그대로', (t) => {
  const x = ready(t);
  for (const title of ['', ' &nbsp; ', '<em></em>']) for (const kind of ['<meta name="doc-kind" content="qa">', '<meta content="qa" name="doc-kind">']) {
    const file = titled(x, title);
    fs.writeFileSync(file, read(file).replace('<meta name="doc-kind" content="qa">', kind));
    const text = read(file);
    const r = check(x, file);
    assert.equal(r.ok, false, title);
    assert.match(r.out, /제목\(h1\)이 비었습니다/);
    assert.equal(read(file), text);
  }
});

test('쓰는 중 표시: 제목이나 팀 이름에 doc-draft 라고 적은 것은 표시로 보지 않음', async (t) => {
  const x = ready(t);
  const call = await serve(t, x);
  x.edit('teams.json', () => JSON.stringify({ teams: [{ id: 'a', name: 'doc-draft 팀', members: [{ id: 'planner-1', name: 'doc-draft', job: 'planner' }] }] }));
  const file = titled(x, 'doc-draft 와 &lt;meta name="doc-draft"&gt; 표시 정리');
  const listed = async () => { const v = JSON.parse((await call('/api/reports')).body); return [v.reports.map((r) => r.title), v.drafts]; };
  assert.deepEqual(await listed(), [[], 1]);
  pass(check(x, file));
  assert.deepEqual(await listed(), [['doc-draft 와 <meta name="doc-draft"> 표시 정리'], 0]);
  // 다른 꼴로 다시 쓴 표시는 쓰는 중으로 본다
  const good = read(file);
  for (const mark of ['<meta name="doc-draft" content="1" />', "<meta name='doc-draft' content='1'>", '<meta content="1" name="doc-draft">', '<META NAME=doc-draft content=1>', '<meta\n  name = "doc-draft">']) {
    fs.writeFileSync(file, good.replace('<title>', () => `${mark}<title>`));
    assert.deepEqual(await listed(), [[], 1], mark);
    assert.equal(check(x, file).ok, false, mark);
  }
});

test('검사: 한글 경로를 자모로 나눈 꼴(NFD)로 적어도 같은 파일이면 받고, 다른 파일은 받지 않음', (t) => {
  const x = ready(t);
  const { file } = make(x, 'qa', '한글 이름', ['--by', 'planner-1']);
  write(x, file);
  assert.notEqual(file.normalize('NFD'), file);
  const r = check(x, file.normalize('NFD'));
  pass(r);
  assert.ok(r.out.includes(`다 됐습니다: ${file}\n`));
  assert.deepEqual(fs.readdirSync(path.dirname(file)), [path.basename(file)]);
  assert.match(check(x, path.join(path.dirname(file), '한글 이름2.html').normalize('NFD')).out, /docs 안의 보고서가 아닙니다/);
});

test('검사: 목록에 나오지 않는 자리의 파일은 고치지 않음(날짜 꼴이 아닌 폴더, 숨김, 링크)', (t) => {
  const x = ready(t);
  const { file } = make(x, 'qa');
  write(x, file);
  const docs = path.join(x.repo, 'docs');
  const out = path.join(x.root, 'out');
  const spots = [path.join(docs, '메모/팀/가.html'), path.join(docs, '251399-0900/팀/가.html'), path.join(path.dirname(file), '.가.html'), path.join(out, '가.html')];
  for (const f of spots) { fs.mkdirSync(path.dirname(f), { recursive: true }); fs.copyFileSync(file, f); }
  const bad = spots.slice(0, 3);
  if (process.platform !== 'win32') {
    const day = path.dirname(path.dirname(file));
    fs.symlinkSync(out, path.join(day, '링크팀'));
    fs.symlinkSync(spots[3], path.join(path.dirname(file), '링크.html'));
    fs.symlinkSync(day, path.join(docs, '260101-0000'));
    bad.push(path.join(day, '링크팀/가.html'), path.join(path.dirname(file), '링크.html'), path.join(docs, '260101-0000', path.relative(day, file)));
  }
  const before = snap(x.root);
  for (const f of bad) {
    const r = check(x, f);
    assert.equal(r.ok, false, f);
    assert.match(r.out, /docs 안의 보고서가 아닙니다/, f);
  }
  assert.deepEqual(snap(x.root), before);
  pass(check(x, file));
});

test('저장 자리: docs 가 다른 곳을 가리키는 링크면 그곳에 쓰지 않음', { skip: process.platform === 'win32' && '링크 권한이 없는 컴퓨터' }, (t) => {
  const x = ready(t);
  const out = path.join(x.root, 'out');
  fs.mkdirSync(out);
  fs.symlinkSync(out, path.join(x.repo, 'docs'));
  const r = make(x, 'qa');
  assert.equal(r.ok, false);
  assert.match(r.out, /링크가 있어/);
  assert.ok(!Object.keys(snap(out)).some((f) => f.endsWith('.html')));
});

test('묶는 도중에 멈춰도 쓰던 파일은 그대로', (t) => {
  const x = ready(t);
  const { file } = make(x, 'qa');
  write(x, file);
  const text = read(file);
  const load = path.join(x.root, 'stop.mjs');
  fs.writeFileSync(load, "import fs from 'node:fs'; import { syncBuiltinESMExports } from 'node:module'; fs.renameSync = () => { throw new Error('ENOSPC'); }; syncBuiltinESMExports();");
  assert.match(x.run('report', x.repo, { args: ['check', file], load }).out, /멈춤: ENOSPC/);
  assert.equal(read(file), text);
  assert.deepEqual(fs.readdirSync(path.dirname(file)), [path.basename(file)]);
});

async function serve(t, x) {
  fs.cpSync(path.join(SRC, 'web'), path.join(x.repo, 'web'), { recursive: true });
  const child = spawn(process.execPath, [path.join(x.repo, 'tools/serve.mjs')], { env: { ...process.env, SIMPLE_HARNESS_HOME: x.home } });
  t.after(() => child.kill());
  const port = await new Promise((ok, no) => {
    child.stdout.on('data', (d) => { const m = /127\.0\.0\.1:(\d+)/.exec(d); if (m) ok(Number(m[1])); });
    child.on('exit', () => no(new Error('서버가 켜지지 않음')));
  });
  // fetch 는 .. 를 먼저 정리하므로 주소를 있는 그대로 보낸다
  return (p, { method = 'GET', headers = {}, body } = {}) => new Promise((ok, no) => {
    const req = http.request({ host: '127.0.0.1', port, path: p, method, headers }, (res) => {
      let s = '';
      res.setEncoding('utf8').on('data', (d) => { s += d; }).on('end', () => ok({ status: res.statusCode, headers: res.headers, body: s }));
    });
    req.on('error', no).end(body);
  });
}

test('목록 API: 최신순, 여는 주소, 쓰는 중인 것은 빼고, 망가진 파일이 있어도 나머지가 나옴', async (t) => {
  const x = ready(t);
  const call = await serve(t, x);
  assert.deepEqual(JSON.parse((await call('/api/reports')).body), { reports: [], drafts: 0, broken: [] });
  const made = done(x, 'plan', '예약 & 기획', ['--by', 'planner-1']);
  const docs = path.join(x.repo, 'docs');
  const put = (rel, text) => { fs.mkdirSync(path.dirname(path.join(docs, rel)), { recursive: true }); fs.writeFileSync(path.join(docs, rel), text); };
  const head = (kind, title) => `<meta name="doc-kind" content="${kind}"><meta name="doc-team" content="운영"><meta name="doc-author" content="보람"><title>${title}</title>`;
  put('250101-0900/운영/옛것.html', head('qa', '옛 &lt;것&gt;'));
  put('990101-0900/운영/100% 새것 #1.html', head('research-topics', '새것'));
  put('250101-0900/운영/빈 것.html', '');
  put('250101-0900/운영/모르는 종류.html', head('constructor', '가'));
  put('250101-0900/운영/메모.txt', '가');
  put('250101-0900/바로.html', head('qa', '가'));
  put('아무 폴더/운영/가.html', head('qa', '가'));
  put('251399-0900/운영/가.html', head('qa', '가'));
  put('README.md', '안내');
  pass(make(x, 'qa', '쓰는 중'));
  const r = await call('/api/reports');
  assert.equal(r.status, 200);
  assert.match(r.headers['content-type'], /^application\/json/);
  const { reports, drafts, broken } = JSON.parse(r.body);
  assert.deepEqual(reports.map((v) => v.title), ['새것', textOf(select(parse(read(made)), 'h1')[0]), '옛 <것>']);
  assert.deepEqual(reports[2], { at: '2025-01-01 09:00', team: '운영', kind: 'qa', label: '보고서 · QA', title: '옛 <것>', author: '보람', url: '/reports/250101-0900/%EC%9A%B4%EC%98%81/%EC%98%9B%EA%B2%83.html' });
  assert.deepEqual([reports[1].team, reports[1].author, reports[1].label], ['개발', '은별', '기획서 · 기획']);
  assert.equal(drafts, 1);
  assert.deepEqual(broken.map((b) => b.path).sort(), ['250101-0900/운영/모르는 종류.html', '250101-0900/운영/빈 것.html']);
  for (const v of reports) assert.equal((await call(v.url)).status, 200, v.url);
  assert.equal((await call(reports[1].url)).body, read(made));
  assert.equal((await call('/api/reports', { method: 'POST' })).status, 405);
  for (const u of ['/api/reports', reports[1].url]) assert.equal((await call(u, { headers: { host: 'evil.example' } })).status, 403);
  if (process.platform !== 'win32' && process.getuid() !== 0) {
    fs.chmodSync(path.join(docs, '250101-0900'), 0);
    const left = JSON.parse((await call('/api/reports')).body);
    fs.chmodSync(path.join(docs, '250101-0900'), 0o755);
    assert.equal(left.reports.length, 2);
    assert.deepEqual(left.broken.map((b) => b.path), ['250101-0900']);
  }
});

test('docs 밖은 열리지 않음: 경로 넘기기, 인코딩, 절대 경로, 링크', async (t) => {
  const x = ready(t);
  const call = await serve(t, x);
  const file = done(x, 'qa', '보고서');
  const [day, team, name] = path.relative(path.join(x.repo, 'docs'), file).split(path.sep);
  const secret = path.join(x.root, 'secret.html');
  fs.writeFileSync(secret, '<meta name="doc-kind" content="qa">SECRET');
  fs.writeFileSync(path.join(x.repo, 'docs', 'top.html'), 'SECRET');
  fs.writeFileSync(path.join(path.dirname(file), '.숨김.html'), 'SECRET');
  const base = `/reports/${day}/${encodeURIComponent(team)}`;
  const page = encodeURIComponent(name);
  const bad = ['/reports/', '/reports', '/reports/../../secret.html', '/reports/../README.md', '/reports/..%2f..%2fsecret.html', '/reports/%2e%2e/%2e%2e/secret.html', '/reports/%252e%252e/secret.html', `${base}/../../../../secret.html`, `${base}/..%5c..%5csecret.html`, `/reports/${encodeURIComponent(secret)}`, `/reports/${encodeURI(secret)}`, '/reports/top.html', `${base}/${encodeURIComponent('.숨김.html')}`, `${base}/${page}%00`, `${base}/%E0%A4%A`, `${base}//${page}`, base, '/docs/top.html', '/../docs/top.html'];
  if (process.platform !== 'win32') {
    fs.symlinkSync(secret, path.join(path.dirname(file), 'link.html'));
    fs.symlinkSync(x.root, path.join(x.repo, 'docs', day, '링크팀'));
    fs.symlinkSync(path.dirname(path.dirname(file)), path.join(x.repo, 'docs', '260101-0000'));
    bad.push(`${base}/link.html`, `/reports/${day}/${encodeURIComponent('링크팀')}/secret.html`, `/reports/260101-0000/${encodeURIComponent(team)}/${page}`);
  }
  for (const u of bad) {
    const r = await call(u);
    assert.equal(r.status, 404, u);
    assert.doesNotMatch(r.body, /SECRET/, u);
  }
  assert.equal(JSON.parse((await call('/api/reports')).body).reports.length, 1);
  assert.equal((await call(`${base}/${page}?a=1`)).status, 200);
});

test('보고서는 화면과 다른 출처: sandbox, 요청 금지, 도해 스크립트만 허용, 그 출처로는 모델을 못 바꿈', async (t) => {
  const x = ready(t);
  const call = await serve(t, x);
  done(x, 'system', '설계');
  const { reports: [{ url }] } = JSON.parse((await call('/api/reports')).body);
  const r = await call(url);
  const csp = Object.fromEntries(r.headers['content-security-policy'].split('; ').map((s) => [s.split(' ')[0], s.split(' ').slice(1).join(' ')]));
  assert.ok('sandbox' in csp && !/allow-same-origin|allow-top-navigation|allow-forms/.test(csp.sandbox));
  assert.deepEqual([csp['default-src'], csp['connect-src'], csp['form-action'], csp['img-src']], ["'none'", "'none'", "'none'", 'data:']);
  const [, script] = /<script>([\s\S]*?)<\/script>/.exec(r.body);
  assert.equal(csp['script-src'], `'sha256-${createHash('sha256').update(script).digest('base64')}'`);
  assert.match(r.headers['content-type'], /^text\/html/);
  assert.equal(r.headers['x-content-type-options'], 'nosniff');
  assert.equal(r.headers['access-control-allow-origin'], undefined);
  const before = snap(path.join(x.repo, 'harness'));
  assert.equal((await call('/api/model', { method: 'POST', headers: { origin: 'null', 'content-type': 'application/json' }, body: '{"job":"qa","model":"opus"}' })).status, 403);
  assert.deepEqual(snap(path.join(x.repo, 'harness')), before);
  assert.doesNotMatch((await call('/')).headers['content-security-policy'], /sandbox/);
});

test('보고서는 남음: 설치, build, 지우기, 다시 설치, 자리 옮기기를 해도 docs 는 그대로', (t) => {
  const x = ready(t);
  done(x, 'qa', '남길 것');
  const docs = path.join(x.repo, 'docs');
  const before = snap(docs);
  for (const [tool, args] of [['install'], ['build'], ['uninstall'], ['install'], ['install', ['--move']], ['uninstall']]) {
    pass(x.run(tool, x.repo, { args }));
    assert.deepEqual(snap(docs), before, tool);
  }
  assert.deepEqual(snap(x.home), {});
});

test('git: 보고서는 올라가지 않고 안내 파일만 올라감', (t) => {
  const x = ready(t);
  fs.copyFileSync(path.join(SRC, '.gitignore'), path.join(x.repo, '.gitignore'));
  pass(make(x, 'qa'));
  fs.copyFileSync(path.join(SRC, 'docs/README.md'), path.join(x.repo, 'docs/README.md'));
  const git = (...a) => spawnSync('git', a, { cwd: x.repo, encoding: 'utf8' });
  git('init', '-q');
  assert.equal(git('status', '--porcelain', '-uall', 'docs').stdout, '?? docs/README.md\n');
});

test('스킬: 팀이 없어도 설치되고 본문이 짧으며, 하네스 폴더와 팀원의 id 가 실리고, 삭제하면 원래와 같음', (t) => {
  const x = ready(t);
  x.edit('teams.json', () => '{ "teams": [] }');
  pass(x.run('install'));
  const there = path.join(x.claude, 'skills/harness-report');
  const skill = read(path.join(there, 'SKILL.md'));
  assert.deepEqual(fs.readdirSync(there), ['SKILL.md']);
  assert.ok(skill.replaceAll(x.repo.replaceAll('\\', '/'), '').length < 1500 && skill.split('\n').length <= 45);
  assert.ok(skill.includes('--by direct'));
  assert.ok(skill.includes(`node "${x.repo.replaceAll('\\', '/')}/tools/report.mjs" new`));
  fs.copyFileSync(path.join(x.repo, 'harness/teams.sample.json'), path.join(x.repo, 'harness/teams.json'));
  pass(x.run('build'));
  assert.equal(read(path.join(there, 'SKILL.md')), skill);
  for (const m of readHarness(x.repo).teams.flatMap((v) => v.members)) assert.ok(read(path.join(x.claude, `agents/${m.id}.md`)).includes(`\n내 id: ${m.id} (보고서를 만들 때 \`--by ${m.id}\`)\n`), m.id);
  pass(x.run('uninstall'));
  assert.deepEqual(snap(x.home), {});
});

test('core.md 에 harness-report 한 줄이 있고 상한 안이며, 없앤 템플릿을 가리키는 글이 없음', () => {
  const { core, jobs } = readHarness(SRC);
  assert.equal(core.split('\n').filter((l) => /^- .*harness-report 스킬.*docs\/.*경로/.test(l)).length, 1);
  assert.ok(coreLineCount(core) <= LIMITS.core);
  assert.match(jobs.planner.body, /harness-report 스킬의 `plan`.*PRD-<이름>/);
  for (const text of [jobs.planner.body, readSkill(path.join(SRC, 'skills'), 'create-prd').body, readSkill(path.join(SRC, 'skills'), 'harness-report').body]) assert.doesNotMatch(text, /(plan|research|compare|components)\.html|PRD-\S+\.(md|html)|markdown document/);
});

test('뼈대: 다른 하네스에서만 쓰는 말이 없고, 부르는 파일이 모두 폴더 안에 있음', () => {
  const words = /주인님|크루|현황판|결정 대기|서류|시안 서버|홈서버|ai-harness|work-log|team (run|report|heavy|check)|\bCTO\b|47820|storkspear|board\/mockups|data-theme/;
  for (const e of fs.readdirSync(PARTS, { recursive: true, withFileTypes: true })) {
    if (!e.isFile() || e.name === '.DS_Store') continue;
    const f = path.join(e.parentPath, e.name);
    const text = read(f);
    assert.doesNotMatch(text, words, f);
    assert.doesNotMatch(text, /[ㅡ—–]/, f);
    if (!e.name.endsWith('.html')) continue;
    for (const n of all(parse(text))) for (const key of ['src', 'href']) if (/^\{\{tools\}\}|\.css$/.test(n.attrs[key] ?? '')) assert.ok(fs.existsSync(path.join(PARTS, n.attrs[key].replace('{{tools}}/', ''))), `${e.name} ${n.attrs[key]}`);
  }
});
