# 운영

개발과 검사와 배포와 정기 수집과 장애 대응 방법을 적습니다.

## 개발 명령

Node.js 22 에서 씁니다.

```bash
npm ci
```

```bash
npm run dev
```

```bash
npm run check
```

- `npm run check` 는 타입 검사와 린트와 테스트와 빌드를 차례로 돌립니다
- `npm ci` 를 하면 prepare 스크립트가 `.githooks` 를 git hook 경로로 등록합니다. pre-push 훅이 강제 push 와 원격 브랜치 삭제를 막습니다

## 워크플로

| 워크플로 | 파일 | 언제 | 하는 일 |
| --- | --- | --- | --- |
| CI and Deploy | `deploy.yml` | main push 와 PR 과 수동 실행 | 강제 push 감지와 커밋 메시지 검사와 타입 검사와 린트와 테스트와 빌드 뒤 main 이면 배포 |
| Refresh travel data | `refresh-data.yml` | 매주 월요일 06:23 KST 와 수동 실행 | 세계유산과 도시 관광지 자료를 다시 받아 검사를 통과하면 저장하고 배포 요청 |

## 배포

1. main 에 push 하면 check 작업이 검사를 마치고 dist 를 아티팩트로 남깁니다
2. deploy 작업이 dist 를 gh-pages 브랜치에 일반 커밋으로 올립니다
3. 배포가 끝나면 https://pauly-archive.github.io/travel-lab/ 에 반영됩니다

강제 push 는 어디에서도 쓰지 않습니다. 강제 push 가 감지되면 CI 가 배포하지 않고 실패합니다.

## 커밋 규칙

- 메시지는 `type: 한국어 설명` 형식이고 scope 는 쓰지 않습니다
- `scripts/check-commits.mjs` 가 CI 에서 새 커밋을 검사합니다
- 작성자와 커미터는 실제로 작업한 AI 도구로 적습니다. 자세한 규칙은 AGENTS.md 에 있습니다

## 점검

- pauly-api 저장소의 Monitor 워크플로가 6시간마다 이 사이트의 첫 HTML 과 화면 스크립트와 세계유산과 도시 관광지 자료 파일과 서비스 목록 페이지와 공개 여행 일정 경로를 확인합니다
- 실패하면 pauly-api 저장소에 monitor 라벨 이슈가 열립니다
- 빌드가 https://pauly-archive.github.io/travel-lab/routes.json 에 200 이어야 하는 주소 목록을 올립니다. pauly-api 의 주간 링크 점검이 이 목록을 읽어 씁니다. 새 경로를 만들면 `src/staticPages.ts` 에 넣으면 목록에도 들어갑니다

## 문제가 생겼을 때

| 증상 | 확인할 곳 | 대응 |
| --- | --- | --- |
| 사이트가 열리지 않음 | 이 저장소 Actions 의 CI and Deploy 기록과 Settings 의 Pages | 실패한 단계를 고쳐 다시 push 합니다 |
| 최근 배포 뒤 화면이 깨짐 | 마지막 커밋 | 그 커밋을 `git revert` 해서 main 에 일반 push 합니다 |
| 정기 수집 실패 | Refresh travel data 기록 | 스크립트가 멈춘 이유를 읽고 위키데이터 변경을 확인합니다. 이전 자료는 그대로 배포되어 있습니다 |
| 추천 일정이 줄어 보임 | pauly-api 의 `/api/v1/catalog/travel` | 앱은 내장 일정을 함께 쓰므로 서버 응답이 비어도 22개가 보여야 합니다 |
| 지도가 회색으로 보임 | OpenStreetMap 타일 응답 | 타일 서버 문제면 기다립니다. 일정과 장소 목록은 지도 없이도 동작합니다 |
| 저장이나 동기화가 안 된다는 문의 | 그 브라우저의 저장 상태 화면(`/storage`) | 브라우저 저장 공간 사용량과 최근 문제 20개를 봅니다. 기록은 기기에만 있어 사용자가 화면을 보고 알려 주어야 합니다 |
| 동기화 오류 | pauly-api 의 `/health` 와 `/ready` | 서버가 돌아오면 앱이 다시 맞춥니다. 브라우저 기록은 그대로입니다 |

## 알려진 동작

- 화면 주소는 빌드 때 같은 내용의 html 을 미리 만들어 바로 들어와도 응답 코드가 200 입니다
- 내 여행 상세 주소로 바로 들어오면 GitHub Pages 가 `404.html` 로 앱을 열기 때문에 응답 코드는 404 이고 화면은 정상입니다
