---
name: harness-report
description: 보고서나 기획서를 HTML 파일 하나로 만든다. 조사 보고서, 기획서, 비교 · 분석, 지표 보고서, 「보고서로 정리해 줘」 같은 말에 쓴다.
---
하네스 폴더: `{{HARNESS_REPO}}`

보고서는 어느 폴더에서 일하든 하네스 폴더의 `docs/<날짜-시각>/<팀>/` 에 모입니다. 대화로 끝나는 짧은 답이면 만들지 않습니다.

## 종류 고르기
위에서부터 보고 처음 맞는 것 하나를 씁니다.

| 무엇을 쓰나 | 종류 |
|---|---|
| 만든 것을 점검함 | `qa` |
| 일어난 일의 원인을 찾음 | `analysis` |
| 주가, 경제 지표, 기업 실적을 읽음 | `market-stock` `market-macro` `market-company` |
| 콘텐츠 소재 후보를 견줌 | `research-topics` |
| 글이나 자막의 사실을 하나씩 확인함 | `research-factcheck` |
| 그 밖의 자료를 조사함 | `research` |
| 아이디어 후보에서 하나를 권함 | `idea` |
| 화면의 분위기와 참고 그림을 모음 | `moodboard` |
| 화면을 정함 | `uiux` |
| API 를 정함 | `api` |
| 프로그램을 쓰는 순서를 알려 줌 | `guide` |
| 구성 요소와 데이터 흐름을 정함 | `system` |
| 그 밖의 기능이나 제품을 기획함 | `plan` |
| 맞는 것이 없는 보고서: 글, 숫자, 목록, 비교, 날짜 순서 중심 | `general-narrative` `general-data` `general-list` `general-compare` `general-timeline` |

## 순서
1. 자료를 먼저 모으고 결론 한두 문장을 정합니다.
2. 만듭니다: `node "{{HARNESS_REPO}}/tools/report.mjs" new <종류> "<내용을 알 수 있는 이름>" --by <내 id>`
   - 내 id 는 받은 지침의 「내 id」 줄에 있습니다. 그 줄이 없으면(팀원이 아니면) `--by direct` 입니다.
   - `uiux` 는 화면마다, `api` 는 엔드포인트마다 `--item "<이름>"` 을 붙입니다. 엔드포인트가 많으면 `--domain "<묶음>" --item … --item …` 을 되풀이합니다.
3. 나온 안내대로 그 파일의 글을 바꿉니다. 스타일 파일은 읽지 않습니다.
4. 나온 `check` 명령을 돌리고, 고칠 것이 없다고 할 때까지 고칩니다. 그때 파일 하나로 묶여 보고서 목록에 나옵니다.
5. 결론의 숫자가 본문과 같은지 보고, 결론과 파일의 전체 경로를 알려 줍니다.
