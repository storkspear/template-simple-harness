# template-simple-harness

Claude Code 에 나만의 크루를 만드는 템플릿입니다. 마케팅, 커뮤니티, 채널 관리, 운영, 개발 크루가 견본으로 들어 있고, 말로 고칩니다.

## 시작하기
1. [Claude Code](https://code.claude.com/docs/en/setup) 와 [Node](https://nodejs.org) 18 이상을 설치합니다.
2. 이 레포를 계속 둘 폴더에 받습니다.
3. 그 폴더에서 Claude Code 를 켜고 말합니다.

> 이 레포로 하네스 잡을 거야, 설치해 줘

## 이렇게 말하면 됩니다
| 하고 싶은 것 | 말 |
|---|---|
| 일 맡기기 | 「신제품 인스타 게시글 써 줘」 |
| 크루원 더하기 | 「마케팅 팀에 뉴스레터 담당 추가해 줘」 |
| 견본 크루 넣기 | 「견본에서 마케팅만 넣어 줘」 |
| 규칙 고치기 | 「SNS 작가는 이모지를 쓰지 않게 해 줘」 |
| 도구 붙이기 | 「SNS 작가에게 캔바 붙여 줘」 |
| 구성 보기 | 「하네스 화면 보여 줘」 |
| 지우기 | 「하네스 지워 줘」 |

## 어떻게 도나요
- 내가 말하면 Claude 가 `harness/core.md` 의 표를 보고, 짧은 일은 직접 하고 나머지는 맞는 크루원을 부릅니다.
- 크루원은 자기 규칙서와 도구만 들고 일한 뒤 결과를 돌려줍니다.
- 게시, 전송, 결제, 삭제는 사람이 합니다.

| 파일 | 내용 |
|---|---|
| `harness/core.md` | 모두가 따르는 규칙(모든 대화에 실림) |
| `harness/crews.json` | 크루와 크루원 |
| `harness/crews.sample.json` | 처음에 들어 있던 견본(다시 넣을 때 씀) |
| `harness/jobs/` | 직업마다 규칙서 하나 |
| `harness/mcp-catalog.json` | 붙일 수 있는 도구 |
| `skills/` | 크루 만들기, 화면 보기 |

직접 고쳤으면 `node tools/build.mjs` 를 실행합니다. 비밀번호와 키는 어느 파일에도 적지 않습니다.

## 설치하면 바뀌는 것
내 홈 폴더의 `.claude` 에 크루원(`agents/`)과 스킬(`skills/`) 파일이 생기고, `CLAUDE.md` 에 한 줄이 더해집니다. 만든 파일은 `.claude/simple-harness/manifest.json` 에 적혀 있고, 지울 때는 그것만 지웁니다.
