// 오른쪽 상세의 글. 탭(규칙서 · MCP · 스킬)은 위, 내용은 한 열.
import { early, esc, icon, inline, jobIcon, md, sections, T } from './text.js';
import { firstOf, IDLE, isLong, ruleCount } from './model.js';

// 팀원은 직업으로 먼저 알아보고, 이름은 곁에 둔다
const who = (m) => `${T(m.label)}<span class="n">${T(m.name)}</span>`;
const READY = { none: '없음', login: '처음 한 번 로그인', env: '키를 환경 변수에 넣음' };

const OUTSIDE = '이 하네스 밖에 있는 스킬';

const section = (title, body, { count = 0, current = false } = {}) => `<section ${current ? 'class="current"' : ''}><h3>${inline(title)}${count ? `<i>${count}</i>` : ''}</h3>${body}</section>`;
const chapters = (list, current, untitled = '사용 시점') => list.map((s, i) => section(s.title || untitled, md(s.body), { count: s.count, current: i === current })).join('');

// 지금 읽는 것의 이름. 배선도에서 고른 항목과 같은 색과 그림을 쓴다.
const subject = (kind, name, title, sub, mark = '') => `<div class="subject k-${kind}"><span class="badge">${icon(name)}</span><div class="two"><h3>${esc(title)}${mark}</h3>${sub === title ? '' : `<p>${esc(sub)}</p>`}</div></div>`;

const mcpText = (s) => subject('mcp', 'plug', s.label, s.name)
  + section('사용 시점', `<p>${esc(s.use)}</p>`)
  + section('준비', `<p>${esc(READY[s.auth] ?? s.auth ?? '없음')}</p>`)
  + section('사용 팀원', s.users.length
    ? `<div class="who">${s.users.map((u) => `<button data-go="${esc(`${u.id}/mcp:${s.name}`)}">${jobIcon(u.job)}${who(u)}</button>`).join('')}</div>`
    : '<p>없음</p>', { count: s.users.length })
  + section('연결 설정', `<pre>${esc(JSON.stringify(s.config, null, 2))}</pre>`);
// 가져온 스킬의 설명은 영어라 언제 쓰는지(use)를 앞에 두고, 설명은 그 아래 작게 둔다
const skillWhen = (s) => [s.use && `<p>${esc(s.use)}</p>`, s.description && `<p${s.use ? ' class="origin"' : ''}>${esc(s.description)}</p>`].filter(Boolean).join('');
const skillSub = (s) => [s.label !== s.name && s.name, s.body === null ? OUTSIDE : s.label === s.name && `skills/${s.name}/SKILL.md`].filter(Boolean).join(' · ');
const skillText = (s) => subject('skill', 'skill', s.label, skillSub(s), early(s))
  + (skillWhen(s) && section('사용 시점', skillWhen(s)))
  + chapters(sections(s.body ?? ''), -1, '개요');

// 많을 때 먼저 여는 목록. 찾기는 app.js 가 줄을 숨기는 것으로 한다(한글을 쓰는 중에 입력란이 다시 그려지면 글자가 깨진다).
const WORD = { mcp: 'MCP', skill: '스킬' };
const finder = (kind, items) => `<div class="find"><label>${icon('search')}<input id="find" type="text" placeholder="${WORD[kind]} 찾기" aria-label="${WORD[kind]} 찾기" autocomplete="off" spellcheck="false"></label></div>
  <ul class="rows k-${kind}">${items.map(([name, label, about, mark = '']) => `<li><button data-tab="${esc(`${kind}:${name}`)}"><span class="row-name">${mark ? T(label) : esc(label)}${label === name ? '' : `<i>${esc(name)}</i>`}${mark}</span>${about ? `<span class="row-about">${esc(about)}</span>` : ''}</button></li>`).join('')}</ul>
  <p class="none" role="status" hidden>찾는 ${kind === 'mcp' ? 'MCP 가' : '스킬이'} 없습니다.</p>`;

const split = (tab) => { const i = tab.indexOf(':'); return i < 0 ? [tab, ''] : [tab.slice(0, i), tab.slice(i + 1)]; };
export const kindOf = (tab) => split(tab)[0].replace('sec', 'rules');

// 없는 것을 가리키는 주소(#developer-1/mcp:없는것)면 있는 첫째로 바꾼 tab 을 함께 돌려준다
export function panel(model, selected, wanted) {
  const m = model.byId(selected);
  const idle = selected === IDLE;
  const team = model.teamOf(selected);
  const core = !m && !idle && !team;
  const mcp = m ? model.catalog.filter((s) => m.mcp.some((v) => v.name === s.name)) : idle ? model.idle : [];
  const skills = m ? m.skills : core ? model.harnessSkills : [];
  // 팀 규칙은 파일 하나라 개수를 적지 않는다
  const rules = m ? m.sections : team ? team.sections.map((s) => ({ ...s, count: 0 })) : model.coreSections;
  const lists = {
    mcp: mcp.map((s) => [s.name, s.label, s.use]),
    skill: skills.map((s) => [s.name, s.label, s.use || (s.body === null ? OUTSIDE : s.description), early(s)]),
  };

  let [kind, name] = split(wanted);
  if (kind === 'sec' && !rules[name]) kind = 'rules';
  if (idle || (kind !== 'sec' && !lists[kind]?.length)) kind = idle ? 'mcp' : 'rules';
  if (team) kind = 'team';
  const long = Boolean(lists[kind]) && isLong(lists[kind]);
  if (lists[kind] && !lists[kind].some(([n]) => n === name)) name = long ? '' : lists[kind][0][0];
  if (kind === 'rules' || kind === 'team') name = '';
  const tab = name === '' ? kind : `${kind}:${name}`;
  const group = kindOf(tab);

  const tabs = [
    (m || core) && ['rules', 'doc', m ? '규칙서' : '공통 규칙', ruleCount(rules)],
    team && ['team', 'team', '팀 규칙'],
    mcp.length && [firstOf('mcp', mcp), 'plug', 'MCP', mcp.length],
    skills.length && [firstOf('skill', skills), 'skill', '스킬', skills.length],
  ].filter(Boolean);
  const list = lists[group] ?? [];
  const body = long && !name ? finder(group, list)
    : group === 'mcp' ? mcpText(mcp.find((s) => s.name === name))
    : group === 'skill' ? skillText(skills.find((s) => s.name === name))
      : chapters(rules, kind === 'sec' ? Number(name) : -1);
  const about = m ? [m.label, `${m.name} · ${m.team.name}`] : idle ? ['안 쓰는 MCP', '아무에게도 붙지 않음'] : core ? ['공통 규칙', '모든 팀원'] : [team.name, `팀원 ${team.members.length}명`];
  const jumps = m ? [
    ...m.prev.map((p) => `<button data-go="${p.id}"><span class="back">${icon('arrow')}</span>${who(p)}</button>`),
    m.nextMember && `<button data-go="${m.nextMember.id}">${icon('arrow')}${who(m.nextMember)}${m.auto_next ? `<span class="auto">${T('자동')}</span>` : ''}</button>`,
  ].filter(Boolean) : [];

  return { tab, html: `
    <header><h2>${esc(about[0])}</h2><p class="job">${esc(about[1])}</p>${m ? `<p class="when">${esc(m.when)}</p>` : ''}
      ${jumps.length ? `<div class="jump">${jumps.join('')}</div>` : ''}
      <button class="close" data-close aria-label="닫기" title="닫기">${icon('x')}</button></header>
    <nav class="tabs" aria-label="볼 것">${tabs.map(([t, i, s, n]) => `<button class="tab" data-tab="${esc(t)}" aria-current="${kindOf(t) === group}">${icon(i)}${T(s)}${n === undefined ? '' : `<span class="n">${T(n)}</span>`}</button>`).join('')}</nav>
    <div class="text" tabindex="0" aria-label="${esc(about[0])}">
      ${long && name ? `<button class="to-list" data-tab="${group}" data-back><span class="back">${icon('arrow')}</span>${T(WORD[group])}<span class="n">${T(list.length)}</span></button>` : ''}
      ${list.length > 1 && !long ? `<div class="list k-${group}">${list.map(([n, s, , mark = '']) => `<button data-tab="${esc(`${group}:${n}`)}" aria-current="${n === name}">${T(s)}${mark}</button>`).join('')}</div>` : ''}
      ${body}</div>` };
}
