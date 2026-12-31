// 팀이 만든 보고서의 목록. 팀원 상세와 같은 자리에 열리고, 한 줄을 누르면 그 보고서가 새 창으로 열린다.
import { esc, icon, kindIcon, T } from './text.js';
import { isLong } from './model.js';

// 팀원 id 에는 @ 를 쓸 수 없어 겹치지 않는다
export const DOCS = '@docs';
export const ALL = { team: '모든 팀', kind: '모든 종류' };
const ORDER = ['qa', 'analysis', 'market', 'research', 'general', 'idea', 'moodboard', 'uiux', 'api', 'guide', 'system', 'plan'];
const SAY = '경쟁 서비스 세 곳을 조사해서 보고서로 정리해 줘';

// 「보고서 · 시장 분석 · 주가」 에서 앞은 큰 갈래, 가운데가 목록에 쓰는 짧은 이름이다. 종류 id 도 market-stock 처럼 앞이 같다.
const family = (r) => r.kind.split('-')[0];
const short = (r) => r.label.split(' · ')[1] ?? r.label;
export const valueOf = { team: (r) => r.team, kind: short };

function dayName(key, now) {
  const [y, m, d] = key.split('-').map(Number);
  if (y !== now.getFullYear()) return `${y}년`;
  const day = new Date(y, m - 1, d);
  const gap = Math.round((new Date(y, now.getMonth(), now.getDate()) - day) / 864e5);
  return ['오늘', '어제'][gap] ?? `${'일월화수목금토'[day.getDay()]}요일`;
}

const row = (r) => `<li data-team="${esc(r.team)}" data-kind="${esc(short(r))}"><a class="doc" href="${esc(r.url)}" target="_blank" rel="noopener" title="${esc(r.title)}">
  <span class="two"><b>${esc(r.title)}</b><span class="meta"><time datetime="${esc(r.at.replace(' ', 'T'))}">${esc(r.at.slice(11))}</time><span class="k" title="${esc(r.label)}">${kindIcon(family(r))}${esc(short(r))}</span><span>${esc([r.team, r.author].filter(Boolean).join(' · '))}</span></span></span>
  <span class="out" title="새 창으로 열기">${icon('out')}</span><span class="sr">새 창으로 열기</span></a></li>`;

// 서버가 최신순으로 준 것을 날짜로 묶는다
export function docsList({ reports, broken, trouble, ready }, now = new Date()) {
  if (!ready) return '';
  if (trouble) return `<div class="empty" role="alert"><p>보고서 목록을 읽지 못했습니다.</p><p class="why">${esc(trouble)}</p></div>`;
  const why = broken.map((b) => `${b.path}: ${b.error}`);
  const lost = why.length ? `<p class="lost" title="${esc(why.join('\n'))}">읽지 못한 파일 ${why.length}개</p>` : '';
  if (!reports.length && lost) return `<div class="empty" role="alert"><p>보고서 파일 ${why.length}개를 읽지 못했습니다.</p><p class="why" title="${esc(why.join('\n'))}">${esc([...why.slice(0, 3), ...(why.length > 3 ? [`그 밖에 ${why.length - 3}개`] : [])].join('\n'))}</p></div>`;
  if (!reports.length) return `<div class="empty"><p>아직 보고서가 없습니다.</p><button class="say-copy" data-copy="${SAY}" title="복사해서 Claude Code 에 붙여 넣기">${icon('copy')}<span>${SAY}</span></button></div>`;
  const days = new Map();
  for (const r of reports) days.set(r.at.slice(0, 10), [...(days.get(r.at.slice(0, 10)) ?? []), r]);
  return `${[...days].map(([key, list]) => `<section class="day"><h3><b>${esc(key.slice(5).split('-').map(Number).join('.'))}</b><i>${dayName(key, now)}</i></h3><ul class="rows">${list.map(row).join('')}</ul></section>`).join('')}<p class="none" role="status" hidden>찾는 보고서가 없습니다.</p>${lost}`;
}

const finder = `<div class="find"><label>${icon('search')}<input id="find" type="text" placeholder="보고서 찾기" aria-label="보고서 찾기" autocomplete="off" spellcheck="false"></label>
  <div class="picks">${Object.entries(ALL).map(([by, all]) => `<button class="pick" data-pick="${by}" aria-haspopup="menu" aria-expanded="false">${T(all)}${icon('down')}</button>`).join('')}</div></div>`;

export const docsPanel = (docs, now) => ({ tab: 'rules', html: `
    <header><h2>보고서</h2><p class="job"></p>
      <button class="close" data-close aria-label="닫기" title="닫기">${icon('x')}</button></header>
    <div class="text docs-text" tabindex="0" aria-label="보고서">${isLong(docs.reports) ? finder : ''}<div class="docs-list">${docsList(docs, now)}</div></div>` });

// 거르는 목록: 지금 있는 팀과 종류만, 몇 개인지와 함께
export function docsMenu(reports, by, chosen) {
  const item = (value, text, n) => `<button role="menuitemradio" aria-checked="${value === chosen}" data-value="${esc(value)}" title="${esc(text)}">${T(text)}<span class="n">${T(n)}</span></button>`;
  const items = (list) => [...new Set(list.map(valueOf[by]))].map((v) => item(v, v, list.filter((r) => valueOf[by](r) === v).length)).join('');
  const all = item('', ALL[by], reports.length);
  if (by === 'team') return all + items(reports);
  const place = (r) => (ORDER.indexOf(family(r)) + ORDER.length + 1) % (ORDER.length + 1); // 모르는 종류는 맨 뒤
  const sorted = [...reports].sort((a, b) => place(a) - place(b));
  return all + ['보고서', '기획서'].map((g) => { const list = sorted.filter((r) => r.label.startsWith(`${g} · `)); return list.length ? `<p class="group">${g}</p>${items(list)}` : ''; }).join('');
}
