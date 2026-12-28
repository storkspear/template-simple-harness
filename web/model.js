// 서버가 준 값을 화면이 쓰기 좋게 잇는다: 앞뒤 크루원, 크루, 안 쓰는 MCP
import { sections } from './text.js';

export const MODEL = { inherit: '기본 모델', haiku: 'Haiku', sonnet: 'Sonnet', opus: 'Opus' };
// 규칙서에 적힌 항목의 수
export const ruleCount = (list) => list.reduce((n, s) => n + s.count, 0);
// 부를 때마다 통째로 읽히는 글이라 줄 수에 상한을 둔다. 넘은 파일을 직업마다 한 번씩만 낸다.
const LIMIT = { rules: 60, core: 40 };
export function overLimit(model) {
  const files = [{ go: CORE, label: '공통 규칙', file: 'harness/core.md', lines: model.coreLines, max: LIMIT.core }];
  for (const m of model.all) {
    const file = `harness/jobs/${m.job}.md`;
    if (!files.some((f) => f.file === file)) files.push({ go: m.id, label: m.label, file, lines: m.rulesLines, max: LIMIT.rules });
  }
  return files.filter((f) => f.lines > f.max);
}
// 크루원 id 에는 @ 를 쓸 수 없어 겹치지 않는다
export const CORE = '@core';
export const IDLE = '@idle';

// MCP 와 스킬은 여섯 개까지 이름을 늘어놓고, 그보다 많으면 찾을 수 있는 목록을 먼저 연다
export const isLong = (list) => list.length > 6;
export const firstOf = (kind, list) => (isLong(list) ? kind : `${kind}:${list[0]?.name}`);

// 일을 나누는 표는 build 가 채우는 곳이라 제목이 없을 수 있다. 없으면 붙여서 다른 묶음과 나눈다.
function coreSections(core) {
  const text = core.replace(/^# .*\n+/, '')
    .replace(/(^## .*\n+)?<!-- routes:start -->\n?/m, (all, title) => title ?? '## 담당 크루원\n')
    .replace('<!-- routes:end -->', '');
  return sections(text).map((s) => ({ ...s, title: s.title || '개요' }));
}

export function build(data) {
  const crews = data.crews.map((c, i) => ({ ...c, key: `crew${i}` }));
  const all = crews.flatMap((crew) => crew.members.map((m) => ({ ...m, crew, sections: sections(m.rules) })));
  for (const m of all) m.nextMember = all.find((n) => n.job === m.next && n !== m) ?? null;
  for (const m of all) m.prev = all.filter((n) => n.nextMember === m);
  const byId = (id) => all.find((m) => m.id === id) ?? null;
  const catalog = data.mcpCatalog.map((s) => ({ ...s, users: s.usedBy.map(byId) }));
  return {
    installed: data.installed, crews, all, byId, catalog,
    idle: catalog.filter((s) => !s.users.length),
    harnessSkills: data.harnessSkills,
    skillCount: new Set([...data.harnessSkills, ...all.flatMap((m) => m.skills)].map((s) => s.name)).size,
    coreLines: data.coreLines, coreSections: coreSections(data.core),
  };
}
