// 서버가 준 값을 화면이 쓰기 좋게 잇는다: 앞뒤 팀원, 팀, 안 쓰는 MCP
import { sections } from './text.js';

export const MODEL = { inherit: '기본 모델', haiku: 'Haiku', sonnet: 'Sonnet', opus: 'Opus' };
// 규칙서에 적힌 항목의 수
export const ruleCount = (list) => list.reduce((n, s) => n + s.count, 0);
// 부를 때마다 통째로 읽히는 글이라 줄 수에 상한을 둔다. 넘은 파일을 한 번씩만 낸다.
export function overLimit(model) {
  const { core, job, team, preload } = model.limits;
  const files = [{ go: CORE, label: '공통 규칙', file: 'harness/core.md', lines: model.coreLines, max: core }];
  for (const m of model.all) {
    const file = `harness/jobs/${m.job}.md`;
    if (!files.some((f) => f.file === file)) files.push({ go: m.id, label: m.label, file, lines: m.rulesLines, max: job });
  }
  // 미리 싣는 것은 직업마다 정하므로 같은 스킬도 직업마다 낸다. 하네스 밖의 스킬은 본문이 오지 않아 셀 수 없다.
  const jobs = new Set();
  for (const m of model.all) {
    if (jobs.has(m.job)) continue;
    jobs.add(m.job);
    for (const s of m.skills) if (s.preload && s.body !== null) files.push({ go: `${m.id}/skill:${s.name}`, label: `${m.label} · 미리 실음`, file: `skills/${s.name}/SKILL.md`, lines: s.body.trimEnd().split('\n').length, max: preload });
  }
  for (const t of model.teams) if (t.sections.length) files.push({ go: t.go, label: `${t.name} 팀 규칙`, file: `harness/teams/${t.id}.md`, lines: t.rules.lines, max: team });
  return files.filter((f) => f.lines > f.max);
}
// 팀원 id 에는 @ 를 쓸 수 없어 겹치지 않는다
export const CORE = '@core';
export const IDLE = '@idle';

// MCP 와 스킬은 여섯 개까지 이름을 늘어놓고, 그보다 많으면 찾을 수 있는 목록을 먼저 연다
export const isLong = (list) => list.length > 6;
export const firstOf = (kind, list) => (isLong(list) ? kind : `${kind}:${list[0]?.name}`);

// 일을 나누는 표는 build 가 채우는 곳이라 제목이 없을 수 있다. 없으면 붙여서 다른 묶음과 나눈다.
function coreSections(core) {
  const text = core.replace(/^# .*\n+/, '')
    .replace(/(^## .*\n+)?<!-- routes:start -->\n?/m, (all, title) => title ?? '## 담당 팀원\n')
    .replace('<!-- routes:end -->', '');
  return sections(text).map((s) => ({ ...s, title: s.title || '개요' }));
}

// 표시 이름이 없는 스킬(목록에 적지 않은 것)은 실제 이름으로 부른다
const named = (s) => ({ ...s, label: s.label || s.name });
// 부를 때마다 실리는 것을 앞에 둔다. 두 칸에 다 적은 스킬은 build 와 같이 미리 싣는 것으로 본다.
const joinSkills = (m) => [...m.preload.map((s) => ({ ...s, preload: true })), ...m.skills.filter((s) => !m.preload.some((p) => p.name === s.name))].map(named);

export function build(data) {
  const teams = data.teams.map((c, i) => ({ ...c, key: `team${i}`, go: `@team-${c.id}`, sections: c.rules ? sections(c.rules.body) : [] }));
  const all = teams.flatMap((team) => team.members.map((m) => ({ ...m, team, skills: joinSkills(m), sections: sections(m.rules) })));
  for (const m of all) m.nextMember = all.find((n) => n.job === m.next && n !== m) ?? null;
  for (const m of all) m.prev = all.filter((n) => n.nextMember === m);
  const byId = (id) => all.find((m) => m.id === id) ?? null;
  const teamOf = (go) => teams.find((t) => t.go === go && t.sections.length) ?? null; // 규칙이 있는 팀만 고를 수 있다
  const catalog = data.mcpCatalog.map((s) => ({ ...s, users: s.usedBy.map(byId) }));
  return {
    installed: data.installed, limits: data.limits, teams, all, byId, teamOf, catalog,
    idle: catalog.filter((s) => !s.users.length),
    harnessSkills: data.harnessSkills.map(named),
    skillCount: new Set([...data.harnessSkills, ...all.flatMap((m) => m.skills)].map((s) => s.name)).size,
    coreLines: data.coreLines, coreSections: coreSections(data.core),
  };
}
