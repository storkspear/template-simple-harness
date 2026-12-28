// 글자를 HTML 로 바꾸는 일. 파일에서 온 글은 모두 esc 를 거친다.
export const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
export const T = (s) => `<span class="t">${esc(s)}</span>`;
// 필요할 때 읽는 스킬이 기본이라 표시는 미리 싣는 것에만 붙는다
export const early = (s) => (s.preload ? `<span class="early" title="부를 때마다 본문 전체가 실림">${T('미리 실음')}</span>` : '');

// 이름 하나만 놓을 자리에서 실제 이름까지 알려 주는 글
export const fullName = (s) => (s.label === s.name ? s.name : `${s.label} (${s.name})`);

const PATHS = {
  sun: '<circle cx="8" cy="8" r="2.8"/><path d="M8 1.5v1.3M8 13.2v1.3M1.5 8h1.3M13.2 8h1.3M3.4 3.4l.9.9M11.7 11.7l.9.9M12.6 3.4l-.9.9M4.3 11.7l-.9.9"/>',
  moon: '<path d="M13.5 9.6A5.8 5.8 0 0 1 6.4 2.5a5.8 5.8 0 1 0 7.1 7.1z"/>',
  x: '<path d="M3.5 3.5l9 9M12.5 3.5l-9 9"/>',
  plug: '<path d="M5.5 1.8v3.4M10.5 1.8v3.4M3.8 5.2h8.4v2.6a4.2 4.2 0 0 1-8.4 0zM8 12v2.4"/>',
  skill: '<path d="M8 1.8l1.6 4.6L14.2 8l-4.6 1.6L8 14.2 6.4 9.6 1.8 8l4.6-1.6z"/>',
  doc: '<path d="M3.5 1.8h6l3 3v9.4h-9zM9.3 1.8v3.2h3.2M5.8 8.2h4.4M5.8 10.9h4.4"/>',
  chip: '<rect x="4" y="4" width="8" height="8" rx="1.5"/><path d="M6.4 1.6V4M9.6 1.6V4M6.4 12v2.4M9.6 12v2.4M1.6 6.4H4M1.6 9.6H4M12 6.4h2.4M12 9.6h2.4"/>',
  arrow: '<path d="M2.5 8h11M9.5 4l4 4-4 4"/>',
  person: '<circle cx="8" cy="5.2" r="2.7"/><path d="M2.8 14c.5-3 2.5-4.5 5.2-4.5s4.7 1.5 5.2 4.5"/>',
  team: '<circle cx="5.6" cy="5.4" r="2.3"/><path d="M1.6 13c.2-2.6 1.8-4 4-4s3.8 1.4 4 4M10.4 3.3a2.2 2.2 0 0 1 0 4.2M11.8 9.4c1.5.5 2.4 1.8 2.6 3.6"/>',
  search: '<circle cx="7" cy="7" r="4.5"/><path d="M10.4 10.4l3.6 3.6"/>',
  copy: '<rect x="5.5" y="5.5" width="8" height="8" rx="1.5"/><path d="M3.5 10.5h-1v-8h8v1"/>',
  down: '<path d="M4.5 6.5L8 10l3.5-3.5"/>',
  bang: '<path d="M8 3.4v5.4M8 12v.1"/>',
  turn: '<path d="M8 2a6 6 0 1 1-6 6"/>',
  check: '<path d="M3 8.5l3.3 3.3L13 4.8"/>',
  alert: '<path d="M8 2l6.3 11.5H1.7zM8 6.5v3.2M8 11.7v.1"/>',
  plus: '<path d="M8 3v10M3 8h10"/>',
  minus: '<path d="M3 8h10"/>',
  fit: '<path d="M2 5.5V2h3.5M10.5 2H14v3.5M14 10.5V14h-3.5M5.5 14H2v-3.5"/>',
  // 견본 직업의 그림. 새로 만든 직업은 person 으로 보인다.
  'job:ad-video': '<rect x="1.8" y="3.5" width="9" height="9" rx="1.5"/><path d="M10.8 7l3.4-2v6l-3.4-2z"/>',
  'job:sns-writer': '<path d="M2.5 13.5l.8-3.2 7.6-7.6 2.4 2.4-7.6 7.6zM9.3 4.3l2.4 2.4"/>',
  'job:curator': '<circle cx="7" cy="7" r="4.5"/><path d="M10.4 10.4l3.6 3.6"/>',
  'job:community': '<path d="M2 3h9v6.5H6L3.5 12V9.5H2zM13 6v6h-1v2l-2-2H7.5"/>',
  'job:comments': '<path d="M2 3h12v8H7.5L4.5 14v-3H2zM5 7h6"/>',
  'job:analyst': '<path d="M2.5 13.5v-5M6.2 13.5V5M9.8 13.5V8M13.5 13.5V2.5"/>',
  'job:cs': '<path d="M2.5 9.5V8a5.5 5.5 0 0 1 11 0v1.5M2.5 8.8h2.3v4H2.5zM11.2 8.8h2.3v4h-2.3z"/>',
  'job:ops-sales': '<rect x="2" y="5" width="12" height="8.5" rx="1.5"/><path d="M5.5 5V2.8h5V5M2 9h12"/>',
  'job:planner': '<path d="M3 2.5h10v11.5H3zM6 1.5h4v2H6zM5.5 7h5M5.5 10.5h3"/>',
  'job:designer': '<path d="M8 2a6 6 0 1 0 0 12c1.3 0 1.6-.9 1.1-1.8-.5-1 .1-2 1.3-2H12a2 2 0 0 0 2-2C14 4.7 11.3 2 8 2zM5 8.2v.1M6.3 5.2v.1M9.8 5.2v.1"/>',
  'job:developer': '<path d="M5 4L1.5 8 5 12M11 4l3.5 4-3.5 4M9 3L7 13"/>',
  'job:qa': '<path d="M8 1.7l5.5 2v4.3c0 3.2-2.3 5.3-5.5 6.3-3.2-1-5.5-3.1-5.5-6.3V3.7zM5.5 8l1.9 1.9L10.7 6.3"/>',
};
export const icon = (name) => `<svg class="i" viewBox="0 0 16 16" aria-hidden="true">${PATHS[name]}</svg>`;
export const jobIcon = (job) => icon(Object.hasOwn(PATHS, `job:${job}`) ? `job:${job}` : 'person');

export const inline = (s) => esc(s).replace(/`([^`]+)`/g, '<code>$1</code>').replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>');
const cells = (line) => line.trim().replace(/^\||\|$/g, '').split(/(?<!\\)\|/).map((s) => s.trim().replaceAll('\\|', '|'));

function table([head, , ...rows]) {
  const row = (tag) => (line) => `<tr>${cells(line).map((c) => `<${tag}>${inline(c)}</${tag}>`).join('')}</tr>`;
  return `<div class="wide"><table><thead>${row('th')(head)}</thead><tbody>${rows.map(row('td')).join('')}</tbody></table></div>`;
}

// 규칙서와 스킬에 쓰는 만큼만 읽는 마크다운: 제목, 목록, 표, 코드, 문단
export function md(source) {
  const out = [];
  let list = null; // { tag, items }
  let rows = [];
  let code = null;
  const flush = () => {
    if (list) out.push(`<${list.tag}>${list.items.map((i) => `<li>${i}</li>`).join('')}</${list.tag}>`);
    if (rows.length) out.push(table(rows));
    list = null;
    rows = [];
  };
  for (const line of source.trim().split('\n')) {
    if (/^\s*```/.test(line)) {
      if (code) { out.push(`<pre>${esc(code.join('\n'))}</pre>`); code = null; } else { flush(); code = []; }
      continue;
    }
    if (code) { code.push(line); continue; }
    if (/^\|/.test(line)) { if (list) flush(); rows.push(line); continue; }
    if (rows.length) flush();
    const heading = /^#+ (.*)/.exec(line);
    const item = /^(-|\d+\.) (.*)/.exec(line);
    if (heading) { flush(); out.push(`<h4>${inline(heading[1])}</h4>`); }
    else if (item) {
      const tag = item[1] === '-' ? 'ul' : 'ol';
      if (list?.tag !== tag) { flush(); list = { tag, items: [] }; }
      list.items.push(inline(item[2]));
    } else if (list && /^\s+\S/.test(line)) list.items.push(`${list.items.pop()}<br>${inline(line.trim())}`);
    else if (line.trim()) { flush(); out.push(`<p>${inline(line)}</p>`); }
  }
  flush();
  if (code) out.push(`<pre>${esc(code.join('\n'))}</pre>`);
  return out.join('');
}

// 「## 제목」 으로 나눈다. 코드 안의 ## 는 제목이 아니다.
export function sections(source) {
  const out = [{ title: '', lines: [] }];
  let code = false;
  for (const line of source.trim().split('\n')) {
    if (/^\s*```/.test(line)) code = !code;
    const m = code ? null : /^## (.*)/.exec(line);
    if (m) out.push({ title: m[1], lines: [] });
    else out.at(-1).lines.push(line);
  }
  return out.map(({ title, lines }) => ({ title, body: lines.join('\n').trim(), count: lines.filter((l) => /^(-|\d+\.) /.test(l)).length }))
    .filter((s) => s.title || s.body);
}
