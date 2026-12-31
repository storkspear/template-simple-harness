// 보고서와 기획서의 종류. 이름은 뼈대 파일(tools/report/skeleton-<이름>.html)과 같다. need 는 빼면 안 되는 블록이다.
import { select, textOf } from './html.mjs';

// [무엇, 선택자, 최소(1), 최대] 이거나, 문서를 받아 빠진 것을 글로 돌려주는 함수
export function lacks(top, need) {
  return need.flatMap((r) => {
    if (typeof r === 'function') return r(top);
    const [what, selector, min = 1, max = Infinity] = r;
    const n = select(top, selector).length;
    return n >= min && n <= max ? [] : `${what} (${selector}: ${max === Infinity ? `${min}개 이상` : `${min}~${max}개`}, 지금 ${n}개)`;
  });
}
const named = (what, fn) => Object.assign(fn, { what });
const each = (what, selector, need) => named(`${what}마다 ${need.map(([w]) => w).join(' · ')}`, (top) => {
  const units = select(top, selector);
  return units.length ? units.flatMap((u, i) => lacks(u, need).map((s) => `${what} ${i + 1}: ${s}`)) : `${what} (${selector}: 1개 이상, 지금 0개)`;
});
const same = (what, ...selectors) => named(`같은 수의 ${what}`, (top) => {
  const n = selectors.map((s) => select(top, s).length);
  return new Set(n).size === 1 ? [] : `${what}의 수가 다름 (${selectors.map((s, i) => `${s} ${n[i]}개`).join(', ')})`;
});

const COMMON = [['종류 이름', '.k-kind'], ['팀 · 작성자 · 일시', '.k-meta'], ['제목', 'h1'], ['한 줄 요약', '.lede']];
const SOURCES = ['참고 자료', 'ol.k-srcs'];
const CF = ['확인 수준', '.cf'];
const market = [['한 줄 결론', '.k-tldr'], ['지표 표', 'table.k-num'], ['차트', '.k-chart svg, svg.k-svg'], ['시나리오 두 칸', '.k-scen > div', 2], ['위험 요인', '#risk'], ['주요 발표 일정 표', 'table.k-next'], SOURCES, ['본문 숫자의 출처 번호', 'sup'], ['상승 · 하락 표시', '.k-up, .k-dn']];
const general = [['결론 요약', '.k-tldr'], SOURCES];
const endpoint = [['메서드 · 경로', '.k-mth'], ['설명', '.k-desc'], ['권한', '.k-auth'], ['요청 필드 표나 「받는 값 없음」', 'table.k-req, .k-none'], ['응답', '.k-code pre'], ['오류 표', 'table.k-errs'], ['호출 예시', '.k-curl pre']];
const domains = named('도메인으로 나눴으면 도메인 요약 표와 도메인마다 엔드포인트 표 · 탭', (top) => (select(top, '.k-dnav').length
  ? lacks(top, [['도메인 요약 표', 'table.k-doms'], each('도메인', '.k-dom', [['엔드포인트 표', 'table.k-eps'], ['엔드포인트 탭', 'nav.k-snav']]), same('도메인', '.k-dom', '.k-dnav a', 'table.k-doms tbody tr')]) : []));
const six = named('사실 확인 표의 여섯 열', (top) => select(top, 'table.k-fc').flatMap((t) => {
  const n = select(select(t, 'tr')[0] ?? t, 'th').length;
  return n === 6 ? [] : `사실 확인 표는 여섯 열 (지금 ${n}열)`;
}));
const progress = named('단계 수에 맞는 진행 표시(0 / 단계 수)', (top) => {
  const want = `0 / ${select(top, '.k-step').length}`;
  return select(top, '#k-prog-t').every((n) => textOf(n) === want) ? [] : `진행 표시(#k-prog-t)를 「${want}」 로`;
});

const R = '보고서';
const P = '기획서';
const kind = (group, label, need) => ({ group, label, need: [...COMMON, ...need] });
export const KINDS = {
  qa: kind(R, 'QA', [['판정', '.k-verdict'], ['결함 표(0건이어도 둠)', '.k-defects'], ['근거(버전 · 테스트 명령)', '.k-basis']]),
  analysis: kind(R, '원인 분석', [['결론', '.k-claim'], ['숫자 카드', '.k-nums > div', 2, 4], ['원인 순서', '.k-causes'], ['표지 차트', '.k-chart svg']]),
  'market-stock': kind(R, '시장 분석 · 주가', market),
  'market-macro': kind(R, '시장 분석 · 거시경제', market),
  'market-company': kind(R, '시장 분석 · 기업', market),
  research: kind(R, '자료조사', [['큰 숫자나 결론', '.k-bnums, .k-tldr'], SOURCES, CF]),
  'research-topics': kind(R, '자료조사 · 소재 후보', [['넓은 비교표', '.rp-table.is-wide table'], ['후보 블록', 'details.k-tp'], CF]),
  'research-factcheck': kind(R, '자료조사 · 사실 확인 표', [['사실 확인 표', 'table.k-fc'], six, ['판정 칸', '.k-fact'], CF]),
  'general-narrative': kind(R, '일반 · 서술형', general),
  'general-data': kind(R, '일반 · 데이터형', general),
  'general-list': kind(R, '일반 · 목록형', general),
  'general-compare': kind(R, '일반 · 비교형', general),
  'general-timeline': kind(R, '일반 · 경과형', general),
  plan: kind(P, '기획', [['한 줄 요약', '.k-tldr'], ['배경', '#bg'], ['목표와 지표 표', '#goal table'], ['포함 범위', '#scope .k-in'], ['제외 범위', '#scope .k-out'], ['요구사항 번호 줄', '#req ol > li'], ['위험과 미결 사항', '#risk']]),
  idea: kind(P, '아이디어', [['후보 카드', '.k-idea', 2], ['비교표', 'table.k-comp'], ['권고안', '#rec']]),
  moodboard: kind(P, '무드보드', [each('그림 칸(.k-pin)', '.k-pin', [['그림', 'img'], ['고른 까닭', '.k-why'], ['출처', '.k-src']])]),
  uiux: kind(P, 'UI/UX', [['화면 목록 표', 'table.k-scrs'], ['화면 흐름', '.k-uxflow'], each('화면', 'section.k-scr', [['와이어프레임', '.k-wire'], ['요소 설명', '.k-notes'], ['상태 넷', '.k-states'], ['문구 표', 'table.k-copy'], ['반응형', '.k-resp']]), same('화면', 'section.k-scr', 'nav.k-snav a', 'table.k-scrs tbody tr')]),
  api: kind(P, 'API 명세', [['기본 URL', '.k-base'], ['인증', '.k-authn'], ['공통 오류 형식', '.k-errfmt'], ['엔드포인트 목록 표', 'table.k-eplist'], each('엔드포인트', 'section.k-scr', endpoint), same('엔드포인트', 'section.k-scr', 'nav.k-snav a', 'table.k-eplist tbody tr'), domains]),
  guide: kind(P, '프로그램 가이드', [each('단계', '.k-step', [['명령 칸', '.k-cmd'], ['확인 체크', '.k-check']]), same('단계', '.k-step', '.k-rail i'), progress]),
  system: kind(P, '시스템 설계', [['도해', '.k-diagram'], ['구성 요소 표', 'table.k-comp'], ['데이터 흐름', '.k-flow']]),
};
export const kindName = (id) => `${KINDS[id].group} · ${KINDS[id].label}`;
export const needText = (id) => KINDS[id].need.slice(COMMON.length).map((r) => r.what ?? r[0]).join(', ');
