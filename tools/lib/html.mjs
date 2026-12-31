// HTML 글을 읽는다. 외부 패키지 없이 보고서를 검사하고 고칠 만큼만: 태그의 자리(start · end), 속성, 자식.
const VOID = new Set(['area', 'base', 'br', 'col', 'embed', 'hr', 'img', 'input', 'link', 'meta', 'source', 'track', 'wbr']);
const RAW = new Set(['script', 'style', 'textarea', 'title']); // 안의 < 를 태그로 읽지 않는 것
const CLOSES = { li: ['li'], p: ['p'], tr: ['tr', 'td', 'th'], td: ['td', 'th'], th: ['td', 'th'], dt: ['dt', 'dd'], dd: ['dt', 'dd'] }; // 닫는 태그를 빼도 되는 것
const TOKEN = /<!--[\s\S]*?-->|<!doctype[^>]*>|<(\/?)([a-z][^\s/>]*)((?:[^"'>]|"[^"]*"|'[^']*')*)>/gi;
const ATTR = /([^\s"'>/=]+)(?:\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s"'>]+)))?/g;

export const escape = (s) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
const NAMED = { __proto__: null, amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
export const unescape = (s) => s.replace(/&(?:#(\d{1,7})|#x([0-9a-f]{1,6})|(\w+));/gi, (m, d, x, name) => {
  const code = d ? Number(d) : x ? parseInt(x, 16) : -1;
  return code < 0 ? NAMED[name] ?? m : code <= 0x10FFFF ? String.fromCodePoint(code) : m;
});

// 풀지 못하는 이름(&middot; 같은 것). 푼 뒤에 보면 &amp;middot; 로 일부러 적은 글과 구별되지 않아 풀기 전의 글로 본다
export const unknownNames = (node) => all(node).flatMap((n) => [...(n.text ?? '').matchAll(/&(\w+);/g)]).filter(([, name]) => !(name in NAMED)).map(([whole]) => whole);

export function parse(text) {
  const root = { tag: '#root', attrs: {}, kids: [], up: null, start: 0, end: text.length };
  let at = root;
  let last = 0;
  const words = (end) => { if (end > last) at.kids.push({ tag: '#text', attrs: {}, kids: [], up: at, start: last, end, text: text.slice(last, end) }); };
  const close = (node, end) => { for (let n = at; n !== node.up; n = n.up) n.end = end; at = node.up; };
  TOKEN.lastIndex = 0;
  for (let m; (m = TOKEN.exec(text));) {
    words(m.index);
    last = TOKEN.lastIndex;
    if (!m[2]) continue;
    const tag = m[2].toLowerCase();
    if (m[1]) {
      let n = at;
      while (n !== root && n.tag !== tag) n = n.up;
      if (n !== root) close(n, last);
      continue;
    }
    while (CLOSES[tag]?.includes(at.tag)) close(at, m.index);
    const attrs = {};
    for (const [, key, a, b, c] of m[3].matchAll(ATTR)) attrs[key.toLowerCase()] ??= unescape(a ?? b ?? c ?? '');
    const node = { tag, attrs, kids: [], up: at, start: m.index, inner: last, end: last };
    at.kids.push(node);
    if (VOID.has(tag) || /\/\s*$/.test(m[3])) continue;
    at = node;
    if (!RAW.has(tag)) continue;
    const rest = text.slice(last).search(new RegExp(`</${tag}[\\s/>]`, 'i'));
    TOKEN.lastIndex = rest < 0 ? text.length : last + rest;
  }
  words(text.length);
  if (at !== root) { let top = at; while (top.up !== root) top = top.up; close(top, text.length); }
  return root;
}

export const all = (node) => node.kids.flatMap((n) => [n, ...all(n)]);
// gap: 칸과 칸의 글을 띄운다. 제목처럼 한 낱말 안에 태그가 있을 수 있으면 넣지 않는다
export const textOf = (node, gap = '') => unescape(all(node).map((n) => n.text ?? (n.tag === 'br' ? ' ' : '')).join(gap)).replace(/\s+/g, ' ').trim();

// 선택자: 태그 · .class · #id · [속성=값] 의 겹침, 빈칸 = 자손, > = 자식, 쉼표 = 여럿
function compile(one) {
  return one.trim().replace(/\s*>\s*/g, ' >').split(/\s+/).map((part) => {
    const [, child, tag, rest] = /^(>?)([a-z][\w-]*)?(.*)$/i.exec(part);
    const tests = [...rest.matchAll(/([.#])([\w-]+)|\[([\w-]+)=([^\]]*)\]/g)];
    return { child: Boolean(child), hit: (n) => (!tag || n.tag === tag) && tests.every(([, mark, name, key, value]) => (mark === '.' ? (n.attrs.class ?? '').split(/\s+/).includes(name) : mark ? n.attrs.id === name : n.attrs[key] === value)) };
  });
}
function fits(node, parts, i, top) {
  if (!parts[i].hit(node)) return false;
  if (i === 0) return true;
  for (let up = node.up; up && up !== top; up = up.up) {
    if (fits(up, parts, i - 1, top)) return true;
    if (parts[i].child) return false;
  }
  return false;
}
export function select(top, selector) {
  const ways = selector.split(',').map(compile);
  return all(top).filter((n) => n.tag !== '#text' && ways.some((p) => fits(n, p, p.length - 1, top)));
}
