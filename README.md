# template-simple-harness

Claude Code 에 나만의 팀을 만드는 템플릿입니다. 마케팅, 커뮤니티, 채널 관리, 운영, 개발 팀이 견본으로 들어 있고, 말로 고칩니다.

## 시작 방법
1. [Claude Code](https://code.claude.com/docs/en/setup) 와 [Node](https://nodejs.org) 20 이상을 설치합니다. UI/UX 디자이너의 디자인 검색까지 쓰려면 [Python](https://www.python.org) 3, 광고 영상을 파일로 뽑으려면 Node 22.19 이상과 [FFmpeg](https://ffmpeg.org) 도 설치합니다(없어도 나머지는 됩니다).
2. 이 레포를 계속 둘 폴더에 받습니다.
3. 그 폴더에서 Claude Code 를 켜고 말합니다.

> 이 레포로 하네스 잡을 거야, 설치해 줘

## 사용 예시
| 하고 싶은 것 | 말 |
|---|---|
| 일 맡기기 | 「신제품 인스타 게시글 써 줘」 |
| 팀원 더하기 | 「마케팅 팀에 뉴스레터 담당 추가해 줘」 |
| 견본 팀 넣기 | 「견본에서 마케팅만 넣어 줘」 |
| 직업 규칙 고치기 | 「SNS 작가는 이모지를 쓰지 않게 해 줘」 |
| 팀 규칙 고치기 | 「마케팅 팀은 모두 존댓말로 쓰게 해 줘」 |
| 기획부터 시작하기 | 「예약 관리 도구를 만들고 싶어. 기획부터 해 줘」 |
| 도구 붙이기 | 「SNS 작가에게 캔바 붙여 줘」 |
| 스킬 붙이기 | 「디자이너에 ux-copy 붙여 줘」 |
| 보고서 받기 | 「경쟁 서비스 세 곳을 조사해서 보고서로 정리해 줘」(하네스의 `docs/` 에 모임) |
| 구성 보기 | 「하네스 화면 보여 줘」 |
| 지우기 | 「하네스 지워 줘」 |

## 작동 방식
- 내가 말하면 Claude 가 `harness/core.md` 의 표를 보고, 짧은 일은 직접 하고 나머지는 맞는 팀원을 부릅니다.
- 팀원은 자기 직업 규칙서, 팀 규칙, 도구만 들고 일한 뒤 결과를 돌려줍니다.
- 게시, 전송, 결제, 삭제는 사람이 합니다.

| 파일 | 내용 |
|---|---|
| `harness/core.md` | 모두가 따르는 규칙(모든 대화에 실림) |
| `harness/teams.json` | 팀과 팀원 |
| `harness/teams.sample.json` | 처음에 들어 있던 견본(다시 넣을 때 씀) |
| `harness/jobs/` | 직업마다 규칙서 하나(어느 팀에 있든 같음) |
| `harness/teams/` | 팀마다 팀 규칙 하나(그 팀만의 방식. 없어도 됨) |
| `harness/mcp-catalog.json` | 붙일 수 있는 도구 |
| `harness/skills-catalog.json` | 붙일 수 있는 스킬(들어 있는 것과 받아서 붙일 것) |
| `docs/` | 팀이 만든 보고서와 기획서. `docs/<날짜-시각>/<팀>/<이름>.html` |
| `tools/report/` | 보고서 12종의 뼈대와 모양, 종류마다 쓰는 규칙 |
| `skills/` | 팀 만들기, 화면 보기, 보고서 만들기(이 셋은 늘 설치됨), 직업이 쓰는 스킬 |

규칙은 공통, 직업, 팀 순서로 붙습니다. 만드는 방식은 팀 규칙이 우선하고, 금지와 안전 규칙은 팀 규칙으로 풀 수 없습니다. 짧을수록 토큰이 덜 듭니다: 공통 40줄(팀원 표는 빼고 셉니다), 직업 60줄, 팀 30줄까지.

직업의 스킬은 두 가지로 붙습니다. `skills` 는 필요할 때만 읽고, `preload` 는 그 팀원을 부를 때마다 본문을 모두 싣습니다. 그래서 `preload` 에는 150줄, 3,000자 이하의 짧은 스킬만 둡니다. 직업의 스킬은 지금 팀이 쓰는 것만 설치됩니다.

직접 고쳤으면 `node tools/build.mjs` 를 실행합니다. 설치한 폴더에서만 되고, 폴더를 옮겼거나 다른 폴더의 것으로 바꾸려면 그 폴더에서 `node tools/install.mjs --move` 를 실행합니다. 화면에서 고른 모델과 팀원의 실제 모델이 다르게 보이면 `node tools/build.mjs` 를 한 번 실행합니다. 비밀번호와 키는 어느 파일에도 적지 않습니다.

## 보고서
「보고서로 정리해 줘」라고 하면 어느 폴더에서 일하든 이 레포의 `docs/` 에 HTML 파일 하나로 저장됩니다. 종류는 보고서 다섯(QA, 원인 분석, 시장 분석, 자료조사, 일반)과 기획서 일곱(기획, 아이디어, 무드보드, UI/UX, API 명세, 프로그램 가이드, 시스템 설계)입니다. 파일은 그대로 열리고, 그 파일만 보내도 똑같이 보입니다. 「하네스 화면 보여 줘」로 연 화면의 「보고서」 버튼을 누르면 모인 것이 최신순으로 나오고, 누르면 새 창으로 열립니다.

`docs/` 의 보고서는 내 컴퓨터에만 있습니다. git 에 올라가지 않고, 하네스를 지우거나 다시 설치해도 남습니다. 이 레포 폴더를 통째로 지우면 함께 지워지니 먼저 옮겨 둡니다.

## 설치 시 변경 사항
내 홈 폴더의 `.claude` 에 팀원(`agents/`)과 스킬(`skills/`) 파일이 생기고, `CLAUDE.md` 에 한 줄이 더해집니다. 만든 파일은 `.claude/simple-harness/manifest.json` 에 적혀 있고, 지울 때는 그것만 지웁니다. `.claude/simple-harness/` 안의 파일은 지울 때 쓰므로 손으로 옮기거나 지우지 않습니다. 같은 이름의 파일이 이미 있으면 덮어쓰지 않고 멈추고, 도중에 실패하면 이전 상태로 돌아갑니다.

## 가져온 스킬
`skills/` 의 아래 스킬은 다른 사람이 만든 것입니다. 폴더마다 라이선스 전문(`LICENSE`)과 출처, 고친 곳(`NOTICE`)이 있습니다.

| 스킬 | 쓰는 직업 | 만든 곳 | 라이선스 |
|---|---|---|---|
| ui-ux-pro-max | UI/UX 디자이너 | [nextlevelbuilder/ui-ux-pro-max-skill](https://github.com/nextlevelbuilder/ui-ux-pro-max-skill) | MIT |
| frontend-design | UI/UX 디자이너 | [anthropics/skills](https://github.com/anthropics/skills) | Apache-2.0 |
| hyperframes | 광고 영상 제작자 | [heygen-com/hyperframes](https://github.com/heygen-com/hyperframes) | Apache-2.0 |
| create-prd | 기획자 | [phuryn/pm-skills](https://github.com/phuryn/pm-skills) | MIT |
| systematic-debugging | 개발자 | [obra/superpowers](https://github.com/obra/superpowers) | MIT |
| humanizer | SNS 작가 | [DaleSeo/korean-skills](https://github.com/DaleSeo/korean-skills) | MIT |
| analyze, draft-response, process-doc | 성과 분석가, CS 담당, 운영 · 영업 | [anthropics/knowledge-work-plugins](https://github.com/anthropics/knowledge-work-plugins) | Apache-2.0 |
