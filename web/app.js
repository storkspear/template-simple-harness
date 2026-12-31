// 내 하네스: 서버가 읽어 준 구성을 배선도로 보인다. 고칠 수 있는 것은 직업의 모델뿐이다.
import { build, CORE, IDLE, isLong, MODEL, overLimit } from './model.js';
import { broken, diagram } from './diagram.js';
import { kindOf, panel } from './panel.js';
import { ALL, DOCS, docsList, docsMenu, docsPanel, valueOf } from './docs.js';
import { esc, icon, T } from './text.js';

const $ = (s, root = document) => root.querySelector(s);
const $$ = (s, root = document) => [...root.querySelectorAll(s)];
const store = {
  get(key) { try { return localStorage.getItem(key); } catch { return null; } },
  set(key, value) { try { localStorage.setItem(key, value); } catch { /* 저장을 막은 브라우저 */ } },
};
const canvas = $('#canvas');
const world = $('#world');
const side = $('#panel');
const detail = $('#detail');
const menu = $('#menu');
const root = document.documentElement;
const calm = matchMedia('(prefers-reduced-motion: reduce)');
const narrow = () => innerWidth <= 900; // app.css 의 @media 와 같은 값

let model = null;
let view = null; // diagram() 의 결과
let open = null; // 가지가 펴진 팀원
let selected = '';
let tab = '';
let finding = { of: '', query: '', scroll: 0, last: '' }; // 긴 목록에서 찾던 말과 자리. 상세를 보고 돌아와도 그대로다

// 상세의 폭
const PANEL_MIN = 360;
let panelWidth = Number(store.get('harness-panel')) || Math.min(480, innerWidth * 0.42);
const clampPanel = (w) => Math.round(Math.max(PANEL_MIN, Math.min(w, innerWidth * 0.6)));
const panelNow = () => clampPanel(panelWidth);
function sizePanel() {
  const w = panelNow();
  root.style.setProperty('--panel', `${w}px`);
  root.style.setProperty('--covered', selected && !narrow() ? `${w}px` : '0px');
  $('#grip').setAttribute('aria-valuenow', w);
}

// 이동과 확대
let zoom = 1;
let ox = 0;
let oy = 0;
function move(smooth) {
  closeMenu();
  world.classList.toggle('smooth', Boolean(smooth));
  world.style.transform = `translate(${ox}px, ${oy}px) scale(${zoom})`;
  canvas.style.backgroundPosition = `${ox}px ${oy}px`;
  canvas.style.backgroundSize = `${24 * zoom}px ${24 * zoom}px`;
}
// 상세가 가리지 않는 자리 안에 box 를 맞춘다
function room() {
  const covered = selected && !narrow() ? panelNow() : 0;
  return { w: canvas.clientWidth - covered, h: canvas.clientHeight - 72 - 18 };
}
function fit([x1, y1, x2, y2], smooth) {
  const { w, h } = room();
  const pad = narrow() ? 12 : 24;
  zoom = Math.min(1.25, (w - pad * 2) / (x2 - x1), h / (y2 - y1));
  if (narrow()) zoom = Math.max(zoom, 0.62); // 폰에서는 줄이는 대신 끌어서 본다
  ox = Math.max(pad, (w - (x2 - x1) * zoom) / 2) - x1 * zoom;
  oy = 72 + Math.max(0, (h - (y2 - y1) * zoom) / 2) - y1 * zoom;
  move(smooth);
}
function zoomAt(k, x, y) {
  const next = Math.min(2, Math.max(0.25, zoom * k));
  ox = x - ((x - ox) * next) / zoom;
  oy = y - ((y - oy) * next) / zoom;
  zoom = next;
}
function focusBox() {
  if (selected === CORE) return view.boxes.core;
  if (selected === IDLE) return view.boxes.idle;
  if (model.teamOf(selected)) return view.boxes[selected];
  if (!open) return view.bounds;
  // 팀원이 많은 팀은 틀 전체를 넣으면 글자가 작아져, 고른 줄만 비춘다
  const [, top, , bottom] = view.boxes.team;
  return (bottom - top) * 0.7 <= room().h ? view.boxes.team : view.boxes.row;
}

// 가지가 펴지고 접힐 때 상자는 제자리에서 미끄러지고 선은 뒤따라 나타난다
function redraw(member, smooth) {
  if (open === member && world.firstChild) return;
  const was = new Map($$('[data-key]', world).map((e) => [e.dataset.key, e.offsetTop]));
  open = member;
  view = diagram(model, open);
  world.innerHTML = view.html;
  if (!smooth || calm.matches) return;
  for (const e of $$('[data-key]', world)) {
    const shift = was.get(e.dataset.key) - e.offsetTop;
    if (shift) e.animate([{ transform: `translateY(${shift}px)` }, { transform: 'none' }], { duration: 420, easing: 'cubic-bezier(.3,.7,.2,1)' });
  }
  $('.wires', world).animate([{ opacity: 0 }, { opacity: 0, offset: 0.35 }, { opacity: 1 }], { duration: 560 });
  $$('.head, .item', world).forEach((e, i) => e.animate([{ opacity: 0, transform: 'translateY(-10px)' }, { opacity: 1, transform: 'none' }], { duration: 260, delay: 160 + i * 14, fill: 'backwards', easing: 'ease-out' }));
}

// 고른 것과 그 가지, 이어진 선만 또렷하게
function light() {
  world.classList.toggle('chosen', Boolean(selected) && selected !== DOCS); // 보고서는 배선도의 것이 아니라 흐리게 할 것이 없다
  $$('.on:not(.bus, .spur)', world).forEach((e) => e.classList.remove('on'));
  const on = (q) => $$(q, world).forEach((e) => e.classList.add('on'));
  const line = (key) => on(`[data-wire="${key}"]`);
  if (open) {
    // 이어진 팀원도 흐리게 두고 선만 남긴다. 누구를 골랐는지가 먼저 보여야 한다.
    for (const m of [open, ...open.prev]) line(`next:${m.id}`);
    on(`[data-go="${open.id}"], [data-of="${open.id}"]`);
    line(`of:${open.id}`);
    on(`[data-me], [data-go="${CORE}"], [data-team="${open.team.key}"], [data-team-rules="${open.team.key}"], .head, .item`);
    line('me');
    line(`team:${open.team.key}`);
  } else if (selected === CORE) {
    on('[data-me], .node, [data-of="core"], .chip.team, .frame:not([data-idle])');
    on('[data-wire="me"], [data-wire="of:core"], [data-wire^="team:"]');
  } else if (model.teamOf(selected)) {
    const { key, members } = model.teamOf(selected);
    on(`[data-me], [data-go="${CORE}"], [data-team="${key}"], [data-team-rules="${key}"]`);
    for (const { id } of members) { on(`[data-go="${id}"], [data-of="${id}"]`); line(`of:${id}`); }
    line('me');
    line(`team:${key}`);
  } else if (selected === IDLE) on(`[data-idle], [data-go^="${IDLE}/"]`);
}

// 고른 것이 배선도에 다 펴지 않은 나머지 가운데 있으면 「더 보기」 가 고른 것이 된다
const hiddenBehind = (more) => tab.includes(':') && more.dataset.go.startsWith(`${selected}/${kindOf(tab)}`)
  && !$$('[data-go]:not([data-more])', world).some((e) => e.dataset.go === address());

// 긴 목록에서 찾기: 이름과 설명에 낱말이 모두 든 줄만 남긴다. 보고서는 고른 팀과 종류로도 거른다.
const rows = () => $$('.rows li:not([hidden]) :is(button, a)', detail);
const pick = { team: '', kind: '' };
function find() {
  const words = $('#find', detail).value.toLowerCase().split(/\s+/).filter(Boolean);
  for (const li of $$('.rows li', detail)) {
    const text = ($('.two', li) ?? li).textContent.toLowerCase();
    li.hidden = !words.every((w) => text.includes(w)) || Object.keys(li.dataset).some((by) => pick[by] && pick[by] !== li.dataset[by]);
  }
  for (const day of $$('.day', detail)) day.hidden = !$('li:not([hidden])', day);
  for (const button of $$('[data-pick]', detail)) {
    const value = pick[button.dataset.pick];
    $('.t', button).textContent = value || ALL[button.dataset.pick];
    button.toggleAttribute('data-on', Boolean(value));
  }
  const none = $('.none', detail);
  if (none) none.hidden = rows().length > 0;
  if (selected === DOCS) count();
}

// 상세의 글을 새로 그린다. 찾던 말과 자리는 그대로 둔다.
function fill() {
  const scroll = $('.text', detail)?.scrollTop ?? 0;
  if ($('#find', detail)) finding.scroll = scroll;
  const before = detail.dataset.of;
  const p = selected === DOCS ? docsPanel(docs) : panel(model, selected, tab);
  tab = p.tab;
  detail.innerHTML = p.html;
  detail.dataset.of = address();
  const text = $('.text', detail);
  const current = $('.current', text);
  const input = $('#find', detail);
  if (input) {
    const of = address();
    if (finding.of !== of) finding = { of, query: '', scroll: 0, last: '' };
    input.value = finding.query;
    find();
    text.scrollTop = finding.scroll;
  } else if (current) text.scrollTop = current.offsetTop;
  else if (before === detail.dataset.of) text.scrollTop = scroll;
  if (selected === DOCS && !input) count();
}

const address = () => selected + (tab && tab !== 'rules' ? `/${tab}` : '');
function draw({ smooth = true, refit = true } = {}) {
  redraw(model.byId(selected), smooth);
  sizePanel();
  side.classList.toggle('open', Boolean(selected));
  side.inert = !selected;
  // 보고서 목록은 loadDocs 가 바뀐 것만 고친다. 창 크기가 바뀔 때마다 새로 그리면 폰에서 자판이 뜨며 찾기가 닫힌다.
  if (selected && !(selected === DOCS && detail.dataset.of === DOCS)) fill();
  $('#docs button').setAttribute('aria-pressed', selected === DOCS);
  light();
  for (const e of $$('button[data-go]', world)) {
    const pressed = e.matches('.node, .chip.team') ? e.dataset.go === selected
      : e.matches('.head') ? e.dataset.kind === kindOf(tab)
        : e.matches('[data-more]') ? hiddenBehind(e)
          : e.dataset.go === address();
    e.setAttribute('aria-pressed', pressed);
  }
  if (refit) fit(focusBox(), smooth);
  history.replaceState(null, '', selected ? `#${encodeURI(address())}` : location.pathname);
}
function select(go) {
  const i = go.indexOf('/');
  const id = i < 0 ? go : go.slice(0, i);
  const same = id === selected;
  selected = id;
  tab = i < 0 ? 'rules' : go.slice(i + 1);
  draw({ refit: !same }); // 같은 팀원 안에서 다른 것을 볼 때는 배선도를 움직이지 않는다
}
function close() { selected = ''; tab = ''; draw(); }
const focus = (where, attr, value) => $(`[data-${attr}="${CSS.escape(value)}"]`, where)?.focus({ preventScroll: true });

async function read(url = '/api/harness') {
  const res = await fetch(url);
  const text = await res.text();
  const data = JSON.parse(text);
  if (!res.ok) throw new Error(data.error);
  return { text, data };
}
const OFFLINE = '화면을 켠 프로그램이 꺼져 있습니다.';
const OUTDATED = '화면을 켠 프로그램이 예전 것입니다. 껐다가 다시 켜 주세요.'; // 켜 둔 채로 하네스를 새로 받으면 없는 주소라는 글이 온다
const reason = (e) => (e instanceof TypeError ? OFFLINE : e instanceof SyntaxError ? OUTDATED : e.message);
function stats() {
  const used = model.catalog.length - model.idle.length;
  $('#stats').innerHTML = [['팀', model.teams.length], ['팀원', model.all.length], ['MCP', `${used} / ${model.catalog.length}`], ['스킬', model.skillCount]].map(([k, v]) => `<span>${T(k)}<b>${T(v)}</b></span>`).join('');
}
const exists = (id) => Boolean(model.byId(id) || model.teamOf(id) || id === CORE || id === DOCS || (id === IDLE && model.idle.length));
// 서버가 새로 준 구성으로 바꾼다. 보던 자리는 그대로 둔다.
function take(data) {
  model = build(data);
  if (selected && !exists(selected)) { selected = ''; tab = ''; }
  world.innerHTML = '';
  stats();
  draw({ smooth: false, refit: false });
}

// 보고서: 목록을 열 때와 화면에 돌아올 때 다시 읽는다
let docs = { reports: [], broken: [], trouble: '', ready: false };
let loading = false;
function count() {
  const [all, shown] = [docs.reports.length, rows().length];
  $('header .job', detail).textContent = all === 0 ? '' : shown === all ? `${all}개` : `${all}개 중 ${shown}개`;
}
async function loadDocs() {
  if (loading) return;
  loading = true;
  let next;
  try {
    const { text, data: { reports, broken: lost } } = await read('/api/reports');
    const top = lost.find((b) => b.path === ''); // docs 폴더 자체를 읽지 못한 것은 없는 것이 아니다
    next = { reports, broken: lost, trouble: top?.error ?? '', text };
  } catch (e) { next = { reports: [], broken: [], trouble: reason(e), text: reason(e) }; }
  loading = false;
  next.text += new Date().toDateString(); // 자정이 지나면 「오늘」 이 바뀐다
  if (selected !== DOCS || next.text === docs.text) return;
  docs = { ...next, ready: true };
  if (!docs.trouble) for (const by of Object.keys(pick)) if (!docs.reports.some((r) => valueOf[by](r) === pick[by])) pick[by] = '';
  const at = document.activeElement?.closest('.doc')?.getAttribute('href');
  // 찾는 중인 입력란은 다시 그리지 않는다(한글을 쓰는 중이면 글자가 깨진다)
  if (Boolean($('#find', detail)) === isLong(docs.reports)) {
    $('.docs-list', detail).innerHTML = docsList(docs);
    if ($('#find', detail)) find();
    else count();
  } else {
    closeMenu(); // 여섯 개 이하로 줄면 거르는 단추가 없어진다
    fill();
  }
  if (at) $(`.doc[href="${CSS.escape(at)}"]`, detail)?.focus({ preventScroll: true });
}
for (const type of ['focus', 'visibilitychange']) addEventListener(type, () => { if (selected === DOCS && !document.hidden) loadDocs(); });

// 상한 점검(규칙서와 미리 싣는 스킬): 들어올 때 한 번, 그 뒤로는 단추를 누를 때만 다시 읽는다
const checkBox = $('#check');
const found = () => $('#found', checkBox);
let last = ''; // 마지막으로 읽은 글. 달라졌을 때만 다시 그린다
let checking = false;
let trouble = '';
function closeFound() {
  if (!found()) return;
  found().remove();
  $('button', checkBox).setAttribute('aria-expanded', 'false');
}
function showFound() {
  const files = overLimit(model);
  const html = trouble ? `<p>점검하지 못했습니다. ${esc(trouble)}</p>`
    : files.length ? `<p>상한을 넘는 파일<b>${files.length}</b></p>${files.map((f) => `<button data-go="${f.go}"><b>${esc(f.label)}</b><i>${f.lines}줄 · 상한 ${f.max}줄</i><code>${esc(f.file)}</code></button>`).join('')}`
      : '<p>상한을 넘는 파일 없음</p>';
  if (!found()) checkBox.insertAdjacentHTML('beforeend', '<div id="found" role="group" aria-label="상한 점검 결과" aria-live="polite"></div>');
  if (found().innerHTML !== html) found().innerHTML = html;
  $('button', checkBox).setAttribute('aria-expanded', 'true');
}
function mark(state, says, count = '') {
  const button = $('button', checkBox);
  button.className = state;
  button.title = says;
  button.setAttribute('aria-label', says);
  button.innerHTML = `<span class="mark">${icon({ busy: 'turn', ok: 'check', over: 'bang' }[state])}</span>${count ? T(count) : ''}`;
}
async function inspect(load) {
  if (checking) return;
  checking = true;
  mark('busy', '상한 점검 중');
  const turn = new Promise((done) => setTimeout(done, calm.matches ? 0 : 900)); // 적어도 한 바퀴
  try {
    const { text, data } = await load();
    trouble = '';
    if (text !== last && last) take(data);
    last = text;
  } catch (e) { trouble = reason(e); }
  await turn;
  checking = false;
  const n = overLimit(model).length;
  if (trouble) mark('over', '상한을 점검하지 못함');
  else if (n) mark('over', `상한을 넘는 파일 ${n}개`, n);
  else mark('ok', '상한을 넘는 파일 없음');
  if (found()) showFound();
}

// 고르는 목록은 하나다. 누른 단추 아래에 열리고, 모델 고르기와 보고서 거르기가 같이 쓴다.
const opener = () => $(`[data-${menu.dataset.by}="${menu.dataset.of}"]`); // 배선도는 다시 그려지므로 그때마다 찾는다
function openMenu(by, of, says, html) {
  menu.innerHTML = html;
  Object.assign(menu.dataset, { by, of });
  menu.setAttribute('aria-label', says);
  menu.hidden = false;
  const button = opener();
  button.setAttribute('aria-expanded', 'true');
  const at = button.getBoundingClientRect();
  const { offsetWidth: w, offsetHeight: h } = menu;
  menu.style.left = `${Math.max(8, Math.min(at.left, innerWidth - w - 8))}px`;
  menu.style.top = `${Math.max(8, at.bottom + 6 + h > innerHeight - 8 ? at.top - 6 - h : at.bottom + 6)}px`;
  $('[aria-checked=true]', menu).focus({ preventScroll: true });
}
function closeMenu(back = false) {
  if (menu.hidden) return;
  opener()?.setAttribute('aria-expanded', 'false');
  menu.hidden = true;
  if (back) opener()?.focus({ preventScroll: true });
}
function choose(value) {
  if (menu.dataset.by === 'model') { setModel(value); return; }
  pick[menu.dataset.of] = value;
  find();
  $('.text', detail).scrollTop = 0;
  closeMenu(true);
}

// 모델은 고르면 바로 규칙서에 적힌다
let changing = false;
function openModel(id, error = '') {
  const m = model.byId(id);
  const same = model.all.filter((n) => n.job === m.job).length;
  openMenu('model', id, `${m.label}의 모델`, `<p><b>${esc(m.label)}</b>${same > 1 ? `이 직업의 팀원 ${same}명에게 같이 적용` : ''}</p>${Object.entries(MODEL).map(([value, label]) => `<button role="menuitemradio" aria-checked="${value === m.model}" data-value="${value}">${T(label)}${value === m.model ? icon('check') : ''}</button>`).join('')}${error ? `<p class="bad" role="alert">바꾸지 못했습니다. ${esc(error)}</p>` : ''}`);
}
async function setModel(value) {
  const id = menu.dataset.of;
  const m = model.byId(id);
  if (changing) return;
  if (value === m.model) { closeMenu(true); return; }
  changing = true;
  menu.setAttribute('aria-busy', 'true');
  let error = '';
  try {
    const res = await fetch('/api/model', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ job: m.job, model: value }) });
    const data = await res.json();
    if (!res.ok) throw new Error(data.error);
    closeMenu();
    take(data);
  } catch (e) { error = reason(e); }
  changing = false;
  menu.removeAttribute('aria-busy');
  if (error) openModel(id, error);
  else opener()?.focus({ preventScroll: true });
}

async function copy(button) {
  let done = true;
  try { await navigator.clipboard.writeText(button.dataset.copy); } catch { done = false; }
  const old = $('svg.i', button);
  old.outerHTML = icon(done ? 'check' : 'x');
  button.setAttribute('aria-label', done ? '복사됨' : '복사 안 됨');
  setTimeout(() => { const now = $('svg.i', button); if (now) now.outerHTML = icon('copy'); button.removeAttribute('aria-label'); }, 1600);
}

let drag = null;
let dragged = false;
canvas.addEventListener('pointerdown', (e) => {
  dragged = false;
  if (e.button || e.target.closest('.box')) return;
  drag = { x: e.clientX, y: e.clientY, ox, oy };
});
addEventListener('pointermove', (e) => {
  if (!drag) return;
  const dx = e.clientX - drag.x;
  const dy = e.clientY - drag.y;
  if (!dragged && Math.hypot(dx, dy) < 5) return;
  dragged = true;
  canvas.classList.add('dragging');
  ox = drag.ox + dx;
  oy = drag.oy + dy;
  move();
});
for (const type of ['pointerup', 'pointercancel']) addEventListener(type, () => { drag = null; canvas.classList.remove('dragging'); });
canvas.addEventListener('wheel', (e) => {
  if (e.target.closest('#found')) return;
  e.preventDefault();
  if (e.ctrlKey || e.metaKey) zoomAt(Math.exp(-e.deltaY / 200), e.clientX, e.clientY);
  else { ox -= e.deltaX; oy -= e.deltaY; }
  move();
}, { passive: false });
// 키보드로 옮겨 다닐 때 브라우저가 화면 밖 상자로 끌고 가지 않게
canvas.addEventListener('scroll', () => { canvas.scrollTop = 0; canvas.scrollLeft = 0; });

canvas.addEventListener('click', (e) => {
  if (dragged) { dragged = false; e.stopPropagation(); }
}, true);
addEventListener('click', (e) => {
  const hit = (q) => e.target.closest(q);
  const go = hit('[data-go]');
  if (hit('#check > button')) {
    if (found()) closeFound();
    else { showFound(); inspect(read); }
    return;
  }
  if (hit('#found') && !go) return;
  const wasFound = Boolean(found());
  const picked = go && hit('#found');
  closeFound();
  const chip = hit('[data-model], [data-pick]');
  const was = menu.hidden ? null : opener();
  if (hit('#menu')) { if (hit('[data-value]')) choose(hit('[data-value]').dataset.value); return; }
  closeMenu();
  if (chip) {
    const { model: id, pick: by } = chip.dataset;
    if (chip === was) return;
    if (by) openMenu('pick', by, by === 'team' ? '팀 고르기' : '종류 고르기', docsMenu(docs.reports, by, pick[by]));
    else openModel(id);
  } else if (hit('[data-docs]')) {
    if (selected === DOCS) close();
    else { select(DOCS); loadDocs(); }
  } else if (hit('[data-copy]')) copy(hit('[data-copy]'));
  else if (hit('#theme button')) {
    root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
    store.set('harness-theme', root.dataset.theme);
  } else if (hit('[data-zoom]')) {
    const { w } = room();
    const how = hit('[data-zoom]').dataset.zoom;
    if (how === 'fit') fit(view.bounds, true);
    else { zoomAt(how === 'plus' ? 1.2 : 1 / 1.2, w / 2, canvas.clientHeight / 2); move(true); }
  } else if (go) {
    const where = picked || world.contains(go) ? world : detail;
    if (go.matches('.node, .chip.team') && go.dataset.go === selected) close();
    else select(go.dataset.go);
    focus(where, 'go', go.dataset.go);
  } else if (hit('[data-tab]')) {
    const button = hit('[data-tab]');
    const inRows = Boolean(button.closest('.rows'));
    if (inRows) finding.last = button.dataset.tab;
    tab = button.dataset.tab;
    draw({ refit: false });
    if (inRows) $('[data-back]', detail).focus({ preventScroll: true });
    else focus(detail, 'tab', 'back' in button.dataset && finding.last ? finding.last : button.dataset.tab);
  } else if (hit('[data-close]') || (selected && !was && !wasFound && hit('#canvas') && !hit('.box'))) leave();
});
function leave() {
  const from = selected;
  close();
  if (from === DOCS) $('#docs button').focus({ preventScroll: true });
  else focus(world, 'go', from);
}
menu.addEventListener('keydown', (e) => {
  const list = $$('button', menu);
  const i = list.indexOf(document.activeElement);
  const to = { ArrowDown: (i + 1) % list.length, ArrowUp: (i - 1 + list.length) % list.length, Home: 0, End: list.length - 1 }[e.key];
  if (to !== undefined) list[to].focus();
  else if (e.key === 'Escape' || e.key === 'Tab') closeMenu(true);
  else return;
  e.preventDefault();
  e.stopPropagation();
});
addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && found()) { closeFound(); $('button', checkBox).focus(); return; }
  if (e.key !== 'Escape' || !selected || e.isComposing) return;
  const input = $('#find', detail);
  if (input?.value) { input.value = ''; finding.query = ''; find(); input.focus(); } else leave();
});
detail.addEventListener('input', (e) => {
  if (!e.target.matches('#find')) return;
  finding.query = e.target.value;
  find();
  $('.text', detail).scrollTop = 0;
});
// 목록: 위아래 화살표로 옮겨 다니고, 첫 줄에서 위로 가면 찾기로 돌아간다
detail.addEventListener('keydown', (e) => {
  const input = $('#find', detail);
  if (e.isComposing || !(e.target === input || e.target.closest('.rows'))) return;
  const list = rows();
  const i = list.indexOf(e.target);
  const to = { ArrowDown: Math.min(i + 1, list.length - 1), ArrowUp: i - 1, ...(i < 0 ? {} : { Home: 0, End: list.length - 1 }) }[e.key];
  if (to === undefined) return;
  e.preventDefault();
  (list[to] ?? input)?.focus();
});

// 상세의 왼쪽 가장자리를 끌거나 화살표로 넓힌다
const grip = $('#grip');
function widen(w) {
  panelWidth = clampPanel(w);
  sizePanel();
  fit(focusBox(), false);
}
grip.addEventListener('pointerdown', (e) => { grip.setPointerCapture(e.pointerId); side.classList.add('sizing'); });
grip.addEventListener('pointermove', (e) => { if (grip.hasPointerCapture(e.pointerId)) widen(innerWidth - e.clientX); });
grip.addEventListener('lostpointercapture', () => { side.classList.remove('sizing'); store.set('harness-panel', panelWidth); });
grip.addEventListener('keydown', (e) => {
  const step = { ArrowLeft: 24, ArrowRight: -24 }[e.key];
  if (!step) return;
  e.preventDefault();
  widen(panelNow() + step);
  store.set('harness-panel', panelWidth);
});

$('#theme').innerHTML = `<button class="theme" aria-label="밝은 화면 · 어두운 화면 바꾸기" title="밝은 화면 · 어두운 화면">${icon('sun')}${icon('moon')}</button>`;
$('#zoom').innerHTML = [['minus', '축소'], ['fit', '전체 보기'], ['plus', '확대']].map(([k, s]) => `<button data-zoom="${k}" aria-label="${s}" title="${s}">${icon(k)}</button>`).join('');

try {
  const first = await read();
  model = build(first.data);
  stats();
  $('#docs').innerHTML = `<button data-docs title="보고서" aria-label="보고서" aria-pressed="false">${icon('doc')}${T('보고서')}</button>`;
  checkBox.innerHTML = '<button aria-haspopup="true" aria-expanded="false"></button>';
  inspect(() => first);
  let start = '';
  try { start = decodeURIComponent(location.hash.slice(1)); } catch { /* 잘못 적은 주소 */ }
  const id = start.split('/')[0];
  if (exists(id)) { selected = id; tab = start.slice(id.length + 1) || 'rules'; }
  // 팀 규칙은 팀원이 아니라 팀에서 본다
  const { go } = model.byId(id)?.team ?? {};
  if (tab === 'team' && model.teamOf(go)) selected = go;
  draw({ smooth: false });
  if (selected === DOCS) loadDocs();
  addEventListener('resize', () => draw({ smooth: false }));
} catch (e) {
  view = broken(e.message, narrow());
  world.innerHTML = view.html;
  const card = $('.fail', world);
  view.bounds[3] = Math.max(170, card.offsetHeight);
  fit(view.bounds, false);
  addEventListener('resize', () => fit(view.bounds, false));
}
