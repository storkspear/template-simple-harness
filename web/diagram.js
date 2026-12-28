// 배선도의 자리와 선. 나 → 공통 규칙 → 크루 → 다음 크루원. 연 크루원 아래로 규칙서 · MCP · 스킬이 갈라진다.
import { esc, icon, jobIcon, T } from './text.js';
import { CORE, firstOf, IDLE, MODEL, ruleCount } from './model.js';

const NODE_W = 330;
const NODE_H = 58;
const GAP_X = 90; // 두 열 사이
const PAD = 24;
const TOP = 40; // 크루 이름이 놓이는 높이
const CREW_GAP = 16;
export const CREW_X = 450;
const CREW_W = PAD * 2 + NODE_W * 2 + GAP_X + 60;
export const WIDTH = CREW_X + CREW_W;
const CORE_X = 160;
const CORE_RIGHT = 366;
const ME_RIGHT = 92;
const CHIPS_W = 404;
const LABEL_W = NODE_W - 76; // 이보다 긴 직업 이름은 두 줄로 쓴다
const ROW_H = NODE_H + 12 + 28; // 상자 + 그 밑의 표시
const BRANCH_W = { rules: 250, mcp: 250, skill: 278 };
const BRANCH_CAP = 6;

const pen = document.createElement('canvas').getContext('2d');
function textWidth(text, font) {
  pen.font = `${font} ${getComputedStyle(document.body).fontFamily}`;
  return Math.ceil(pen.measureText(text).width);
}
const chipWidth = (text, more) => textWidth(text, '500 12.5px') + 42 + (more ? textWidth(more, '700 12.5px') + 14 : 0);
const at = (x, y, w, h) => `style="left:${x}px;top:${y}px${w ? `;width:${w}px` : ''}${h ? `;height:${h}px` : ''}"`;
const copyNode = (key, x, y, w, say) => `<button class="node ghost" data-key="${key}" data-copy="${esc(say)}" ${at(x, y, w, NODE_H)}>${icon('copy')}<span class="say">${esc(say)}</span></button>`;

// 사람은 하나뿐이고 모든 선의 출발점이다. 크루원 카드와 헷갈리지 않게 원으로 그린다.
const me = (midY) => `<div class="me" data-key="me" data-me ${at(0, midY - 40, 104)}>
  <span class="face"><svg viewBox="0 0 80 80" aria-hidden="true"><circle cx="40" cy="31" r="13"/><ellipse cx="40" cy="70" rx="25" ry="20"/></svg></span>
  <span class="name">나</span><span class="job">사용자</span></div>`;

function curve([x1, y1], [x2, y2]) {
  const bend = Math.max(40, (x2 - x1) / 2);
  return `M${x1} ${y1}C${x1 + bend} ${y1} ${x2 - bend} ${y2} ${x2} ${y2}`;
}
// 꺾은선의 모서리를 둥글게
function rounded(points, r = 8) {
  const toward = ([x, y], [tx, ty]) => {
    const step = Math.min(r, Math.hypot(tx - x, ty - y) / 2);
    return [x + Math.sign(tx - x) * step, y + Math.sign(ty - y) * step];
  };
  const turns = points.slice(1, -1).map((p, i) => `L${toward(p, points[i])}Q${p} ${toward(p, points[i + 2])}`);
  return `M${points[0]}${turns.join('')}L${points.at(-1)}`;
}
// 다음 크루원이 오른쪽에 없으면(다른 줄, 다른 크루) 그 크루원 위의 빈 줄로 돌아 들어간다.
// 오른쪽 열과 연 크루원에서는 틀의 오른쪽 가장자리로 내려가 펴진 가지를 지나지 않는다.
function detour([x1, y1], [x2, y2], isOpen) {
  const edge = WIDTH - 12;
  const lane = y2 - NODE_H / 2 - 9;
  const near = x1 + 28;
  const above = y1 - NODE_H / 2 - 9;
  const right = x1 > CREW_X + PAD + NODE_W + GAP_X;
  const down = right ? [[edge, y1], [edge, lane]] : isOpen ? [[near, y1], [near, above], [edge, above], [edge, lane]] : [[near, y1], [near, lane]];
  return rounded([[x1, y1], ...down, [x2 - 14, lane], [x2 - 14, y2], [x2, y2]]);
}

const branchesOf = (m) => [
  { kind: 'rules', icon: 'doc', label: '규칙서', count: ruleCount(m.sections), go: 'rules', items: m.sections.map((s, i) => ({ go: `sec:${i}`, label: s.title.replaceAll('`', '') || '개요', count: s.count })) },
  { kind: 'mcp', icon: 'plug', label: 'MCP', count: m.mcp.length, go: firstOf('mcp', m.mcp), items: m.mcp.map((s) => ({ go: `mcp:${s.name}`, label: s.label })) },
  { kind: 'skill', icon: 'skill', label: '스킬', count: m.skills.length, go: firstOf('skill', m.skills), items: m.skills.map((s) => ({ go: `skill:${s.name}`, label: s.name })) },
].filter((b) => b.items.length);

// 돌려주는 bounds · boxes 는 [왼쪽, 위, 오른쪽, 아래]. 어디를 비출지 정할 때 쓴다.
export function diagram(model, open) {
  const frames = [];
  const wires = [];
  const nodes = [];
  const place = {}; // 크루원 id → 자리
  const boxes = {};
  const crewSpots = [];

  const wire = (key, kind, d) => wires.push(`<path class="${kind}" data-wire="${key}" d="${d}"/><path class="flow" data-wire="${key}" d="${d}"/>`);
  const chip = ({ of, x, y, kind, name, label, go, rest = 0, title }) => {
    const more = rest ? `+${rest}` : '';
    wires.push(`<path class="leg" data-wire="of:${of}" d="M${x + 14} ${y - 14}V${y}"/>`);
    const inner = `${icon(name)}${T(label)}${more ? `<span class="more">${T(more)}</span>` : ''}`;
    nodes.push(`<button class="chip ${kind}" data-key="${of}:${kind}${y}" data-go="${esc(go)}" data-of="${of}" aria-label="${esc(title)}" title="${esc(title)}" ${at(x, y)}>${inner}</button>`);
    return x + chipWidth(label, more) + 6;
  };

  // 붙은 것은 첫째 이름과 나머지 개수만. 자리가 모자라면 개수만 적는다.
  function chips(m, x, y) {
    const label = MODEL[m.model];
    const says = `${m.label}의 모델: ${label}. 눌러서 바꾸기`;
    wires.push(`<path class="leg" data-wire="of:${m.id}" d="M${x + 22} ${y - 14}V${y}"/>`);
    nodes.push(`<button class="chip model" data-key="${m.id}:model" data-model="${m.id}" data-of="${m.id}" aria-haspopup="menu" aria-expanded="false" aria-label="${esc(says)}" title="${esc(says)}" ${at(x + 8, y)}>${icon('chip')}${T(label)}<span class="down">${icon('down')}</span></button>`);
    let cx = x + 8 + chipWidth(label) + 13 + 6;
    if (m === open) return;
    for (const [kind, name, word, list] of [['mcp', 'plug', 'MCP', m.mcp], ['skill', 'skill', '스킬', m.skills]]) {
      if (!list.length) continue;
      const names = list.map((s) => s.label ?? s.name);
      const rest = names.length - 1;
      const fits = cx + chipWidth(names[0], rest ? `+${rest}` : '') <= x + CHIPS_W;
      cx = chip({ of: m.id, x: cx, y, kind, name, label: fits ? names[0] : `${word} ${names.length}`, rest: fits ? rest : 0,
        go: `${m.id}/${firstOf(kind, list)}`, title: `${word} ${names.length}개: ${names.join(', ')}` });
    }
  }

  function branch(m, x, y) {
    const stem = x + NODE_W - 56;
    const turn = y + ROW_H + 4;
    const headY = turn + 22;
    const r = 8;
    let bx = CREW_X + PAD;
    let most = 0;
    for (const b of branchesOf(m)) {
      const w = BRANCH_W[b.kind];
      const mid = bx + w / 2;
      const s = Math.sign(mid - stem);
      const start = `M${stem} ${y + NODE_H}V${turn - r}`;
      wires.push(`<path class="bus on" d="${Math.abs(mid - stem) < 2 * r
        ? `${start}C${stem} ${turn} ${mid} ${turn} ${mid} ${turn + r}V${headY}`
        : `${start}Q${stem} ${turn} ${stem + s * r} ${turn}H${mid - s * r}Q${mid} ${turn} ${mid} ${turn + r}V${headY}`}"/>`);
      nodes.push(`<button class="head k-${b.kind}" data-kind="${b.kind}" data-go="${esc(`${m.id}/${b.go}`)}" ${at(bx, headY, w)}>${icon(b.icon)}${T(b.label)}<span class="n">${T(b.count)}</span></button>`);
      const over = b.items.length > BRANCH_CAP;
      const shown = over ? b.items.slice(0, BRANCH_CAP) : b.items;
      shown.forEach((item, i) => {
        const iy = headY + 46 + i * 33;
        const more = over && i === BRANCH_CAP - 1;
        const label = more ? `+${b.items.length - BRANCH_CAP + 1} 더 보기` : item.label;
        wires.push(`<path class="spur k-${b.kind} on" d="M${bx + 16} ${headY + 36}V${iy + 8}Q${bx + 16} ${iy + 14} ${bx + 22} ${iy + 14}H${bx + 34}"/>`);
        nodes.push(`<button class="item k-${b.kind} ${more ? 'rest' : ''}" ${more ? 'data-more' : ''} data-go="${esc(`${m.id}/${more ? b.kind : item.go}`)}" title="${esc(label)}" ${at(bx + 34, iy, w - 34)}>${T(label)}${item.count && !more ? `<span class="n">${T(item.count)}</span>` : ''}</button>`);
      });
      most = Math.max(most, shown.length);
      bx += w + 16;
    }
    return 64 + most * 33;
  }

  // 크루: 두 명씩 한 줄
  let y = 0;
  for (const crew of model.crews) {
    const top = y;
    const row = (i) => top + TOP + i;
    let rowY = 0;
    for (let i = 0; i < crew.members.length; i += 2) {
      let extra = 0;
      crew.members.slice(i, i + 2).forEach(({ id }, col) => {
        const m = model.byId(id);
        const x = CREW_X + PAD + col * (NODE_W + GAP_X);
        const ny = row(rowY);
        place[id] = [x, ny];
        nodes.push(`<button class="node ${m.prev.length ? '' : 'no-in'} ${m.nextMember ? '' : 'no-out'}" data-key="${id}" data-go="${id}" ${at(x, ny, NODE_W, NODE_H)}><span class="badge">${jobIcon(m.job)}</span><span class="two"><span class="name ${textWidth(m.label, '700 16px') > LABEL_W ? 'long' : ''}">${esc(m.label)}</span><span class="job">${esc(m.name)}</span></span></button>`);
        chips(m, x, ny + NODE_H + 12);
        if (m === open) {
          extra = branch(m, x, ny);
          boxes.row = [CREW_X, ny - 24, WIDTH, ny + ROW_H + extra + 16];
        }
      });
      rowY += ROW_H + extra + 16;
    }
    if (!crew.members.length) {
      nodes.push(`<div class="node ghost" data-key="${crew.key}:none" ${at(CREW_X + PAD, row(0), NODE_W, NODE_H)}>${T('크루원 없음')}</div>`);
      rowY = NODE_H + 24;
    }
    const h = TOP + rowY;
    frames.push(`<div class="crew" data-key="${crew.key}" data-crew="${crew.key}" ${at(CREW_X, top, CREW_W, h)}><b>${T(crew.name)}</b></div>`);
    crewSpots.push({ crew, y: top + TOP + NODE_H / 2, top, bottom: top + h });
    y += h + CREW_GAP;
  }
  if (!model.crews.length) {
    const says = ['견본 크루 다섯 개를 넣어 줘', '마케팅 크루를 만들고 SNS 글 쓰는 크루원을 넣어 줘', '오픈톡방 공지를 맡을 크루원이 필요해'];
    const h = TOP + says.length * (NODE_H + 14) + 10;
    frames.push(`<div class="crew dashed" data-key="none" ${at(CREW_X, 0, CREW_W, h)}><b>${T('아직 크루가 없습니다. Claude Code 에 이렇게 말해 보세요.')}</b></div>`);
    says.forEach((say, i) => nodes.push(copyNode(`say${i}`, CREW_X + PAD, TOP + i * (NODE_H + 14), CREW_W - PAD * 2, say)));
    crewSpots.push({ crew: { key: 'none' }, y: h / 2, top: 0, bottom: h });
    y = h + CREW_GAP;
  }
  const crewsH = y - CREW_GAP;

  // 왼쪽: 나, 공통 규칙, 하네스의 스킬
  const spot = open && crewSpots.find((s) => s.crew === open.crew);
  const midY = spot ? spot.y : crewsH / 2;
  const nodeY = midY - NODE_H / 2;
  nodes.push(me(midY));
  nodes.push(`<button class="node main" data-key="core" data-go="${CORE}" ${at(CORE_X, nodeY, CORE_RIGHT - CORE_X, NODE_H)}><span class="badge">${icon('doc')}</span><span class="two"><span class="name">공통 규칙</span><span class="job">규칙 ${ruleCount(model.coreSections)}개</span></span></button>`);
  model.harnessSkills.forEach((s, i) => chip({ of: 'core', x: CORE_X + 8, y: nodeY + NODE_H + 12 + i * 36, kind: 'skill', name: 'skill', label: s.name, go: `${CORE}/skill:${s.name}`, title: s.name }));
  const leftBottom = Math.max(midY + 92, nodeY + NODE_H + 12 + model.harnessSkills.length * 36);

  // 설치 전에는 나에게서 나가는 선이 끊겨 있다
  let top = Math.min(0, midY - 56);
  if (!model.installed) {
    const ny = nodeY - 100;
    nodes.push(`<div class="node warn" data-key="warn" ${at(0, ny, CORE_RIGHT, NODE_H)}><span class="badge">${icon('alert')}</span><span class="two"><span class="name">설치 전</span><span class="job">크루원을 아직 부를 수 없음</span></span><button class="copy" data-copy="하네스 설치해 줘" title="Claude Code 에 할 말 복사">${icon('copy')}${T('하네스 설치해 줘')}</button></div>`);
    top = Math.min(top, ny - 12);
  }

  // 아직 아무도 쓰지 않는 MCP: 세 줄까지
  let height = Math.max(crewsH, leftBottom);
  if (model.idle.length) {
    const spots = [];
    let x = 18;
    let line = 0;
    let left = 0;
    for (const [i, s] of model.idle.entries()) {
      const w = chipWidth(s.label);
      if (x + w > 348 && line < 2) { line += 1; x = 18; }
      if (x + w + (line === 2 && i < model.idle.length - 1 ? 52 : 0) > 348) { left = model.idle.length - i; break; }
      spots.push([s, x, line]);
      x += w + 6;
    }
    const h = 84 + line * 34;
    height = Math.max(height, leftBottom + 24 + h);
    const fy = height - h;
    const idleChip = (s, cx, l, text, more) => `<button class="chip mcp off" ${more ? 'data-more' : ''} data-key="idle:${esc(s.name)}" data-go="${esc(`${IDLE}/${more ? firstOf('mcp', model.idle) : `mcp:${s.name}`}`)}" ${more ? `aria-label="안 쓰는 MCP ${left}개 더 보기"` : ''} ${at(cx, fy + 40 + l * 34)}>${more ? '' : icon('plug')}${T(text)}</button>`;
    frames.push(`<div class="crew dashed clear" data-key="idle" data-idle ${at(0, fy, CORE_RIGHT, h)}><b>${T('안 쓰는 MCP')}</b></div>`);
    for (const [s, cx, l] of spots) nodes.push(idleChip(s, cx, l, s.label));
    if (left) nodes.push(idleChip(model.idle[model.idle.length - left], x, line, `+${left}`, true));
    boxes.idle = [0, nodeY, CREW_X, height];
  }

  wire('me', model.installed ? '' : 'cut', curve([ME_RIGHT, midY], [CORE_X, midY]));
  for (const s of crewSpots) wire(`crew:${s.crew.key}`, model.crews.length ? '' : 'ask', curve([CORE_RIGHT, midY], [CREW_X, s.y]));
  for (const m of model.all) {
    if (!m.nextMember) continue;
    const [ax, ay] = place[m.id];
    const [bx, by] = place[m.nextMember.id];
    const from = [ax + NODE_W, ay + NODE_H / 2];
    const to = [bx, by + NODE_H / 2];
    wire(`next:${m.id}`, m.auto_next ? 'auto' : 'ask', bx > ax ? curve(from, to) : detour(from, to, m === open));
  }

  boxes.core = [0, nodeY - 110, CREW_X + 360, nodeY + 230];
  if (spot) boxes.crew = [CREW_X, spot.top, WIDTH, spot.bottom];
  const ends = crewSpots.map((s) => `<circle cx="${CREW_X}" cy="${s.y}" r="5"/>`).join('');
  return {
    html: `${frames.join('')}<svg class="wires" width="${WIDTH}" height="${height}" aria-hidden="true">${wires.join('')}${ends}</svg>${nodes.join('')}`,
    bounds: [0, top, WIDTH, height], boxes,
  };
}

// 구성을 읽지 못했을 때: 같은 배선도에서 공통 규칙 자리에 까닭이 온다
export function broken(reason, small) {
  const w = small ? 420 : 700;
  const lines = reason.split('\n');
  return {
    html: `<svg class="wires" width="900" height="260" aria-hidden="true"><path class="cut" d="${curve([ME_RIGHT, 69], [CORE_X, 69])}"/></svg>
      ${me(69)}
      <div class="crew dashed fail" ${at(CORE_X, 0, w)}><b>${T('구성을 읽지 못했습니다')}</b><ul>${lines.slice(0, 8).map((l) => `<li>${esc(l)}</li>`).join('')}${lines.length > 8 ? `<li>그 밖에 ${lines.length - 8}개</li>` : ''}</ul>
      <button class="node ghost" data-copy="하네스 구성에서 잘못된 곳을 고쳐 줘">${icon('copy')}<span class="say">하네스 구성에서 잘못된 곳을 고쳐 줘</span></button></div>`,
    bounds: [0, 0, CORE_X + w, 300], boxes: {},
  };
}
