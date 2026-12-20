# AGENTS.md

이 저장소에서 일하는 사람과 AI 도구가 지킬 규칙입니다. pauly-archive의 music-lab과 같은 규칙을 따릅니다.

## 1. 프로젝트

- Travel Lab: 여행 일정과 장소와 예산과 기록을 한곳에서 관리하는 개인 여행 실험실입니다.
- 배포 주소: https://pauly-archive.github.io/travel-lab/
- 스택: React 19, TypeScript, Vite, Tailwind CSS 4, React Router, Vitest, oxlint.
- 정적 화면은 독립적으로 동작하며 로그인한 개인 기록은 공통 API와 동기화합니다. 기록은 브라우저 LocalStorage 에 `travel-lab:` 접두어로 저장합니다.

## 2. 구현 상태

구현됨:

- 여행을 만들고 날짜별 일정을 적습니다
- 관광지와 식당과 숙소를 종류별로 모아 봅니다
- 장소마다 Google 지도 검색 링크를 엽니다
- 지출을 여행지 통화나 원화로 적고 합계를 봅니다
- 날짜별 여행 기록을 남깁니다
- 기록 내보내기와 불러오기, 라이트와 다크 테마.

- 로그인 화면: Music Lab 과 같은 구성입니다. Google Identity Services 로 ID 토큰을 받아 pauly-api 의 `/api/v1/projects/travel-lab/records/data` 와 자동으로 맞춥니다. 토큰은 sessionStorage 에만 두고, 서버 버전과 마지막 기록 지문을 확인합니다(`planSync`). 테마와 연결 정보는 올리지 않습니다. 이메일 가입 양식은 서버 연결 전이라 입력 규칙 확인까지만 됩니다.

- 활성 계정 ID 는 LocalStorage `travel-lab:active-owner` 에 둡니다(예전 sessionStorage 값은 자동으로 옮김). 기록은 `travel-lab:account:<id>:` 아래에 계정별로 두고, 비로그인 기록은 사용자가 가져오기를 눌렀을 때만 계정으로 복사합니다. 토큰이 만료되면 Google 자동 로그인(`resumeSession`)을 10분에 한 번까지 시도합니다.
- 통합 테스트(`src/sync.test.ts`): 계정 전환 격리, 새 탭 재방문, 동시 최초 저장, 동시 수정 충돌, 로그아웃, 토큰 만료, 네트워크와 5xx 장애, 탈퇴를 테스트용 가짜 서버로 검증합니다. 실제 운영 데이터는 쓰지 않습니다.

- 세계유산 목록: `public/data/places.json` (위키데이터 CC0, `scripts/fetch-places.mjs`). `routeDays` 가 가까운 순서로 날짜를 나눕니다. 이동 시간은 계산하지 않는다고 화면에 밝힙니다.

계획 (아직 없음):

- 이메일 계정 서버 연결.

지킬 것:

- 로그인하지 않은 상태에서는 개인 기록을 서버로 전송하지 않습니다.
- 백엔드가 실패해도 정적 화면과 브라우저 기록은 그대로 동작해야 합니다.
- 양쪽 변경이 충돌하면 기록을 자동으로 덮어쓰지 않습니다. 탈퇴처럼 되돌릴 수 없는 일은 반드시 사용자에게 확인합니다.

## 3. 사실과 자료

- 모든 정보는 신뢰할 수 있는 출처를 확인하고, 확인되지 않은 정보는 임의로 작성하지 않는다.
- 환율, 입장료, 영업시간 같은 바뀌는 사실을 지어내 넣지 않습니다. 환율은 사용자가 적은 값만 씁니다.
- 관광지 추천 목록을 출처 없이 넣지 않습니다.

## 4. 디자인

- 그라데이션, 유리 효과, 네온, 이모지를 쓰지 않습니다. 가운데점 문자를 쓰지 않습니다.
- 강조색 하나와 무채색만 씁니다. 테두리는 1px, 모서리는 작게 둡니다. 색은 역할을 나타낼 때만 씁니다.
- 버튼 이름은 짧게 씁니다. 홍보 문구를 쓰지 않습니다.
- 화면 문구는 합니다체로 씁니다. 설명은 완전한 문장으로 씁니다.

## 5. 보안과 개인정보

- 비밀번호, API 키, 토큰, 클라이언트 시크릿을 코드나 커밋에 넣지 않습니다. 필요하면 GitHub Secrets 또는 Cloudflare Secrets 를 씁니다.
- 외부 요청에 사용자 이메일이나 이름을 넣지 않습니다.
- CORS 를 인증이나 권한 관리 수단으로 쓰지 않습니다.

## 6. Git 규칙

- git push --force 사용 금지, git push -f 사용 금지, git push --force-with-lease 사용 금지.
- 원격 브랜치 히스토리를 임의로 덮어쓰지 않는다. 기존 원격 브랜치와의 충돌 여부를 먼저 확인한다. 일반적인 fast-forward push를 사용한다.
- 충돌이 발생하면 원격 변경사항을 보존하면서 해결한다. 원격 브랜치 삭제 금지. 사용자 작업 및 다른 개발자의 변경사항 무단 삭제 금지.
- 이미 반영된 작업을 되돌릴 경우 git revert를 사용한다.
- 커밋 메시지는 `type: 한국어 설명` 형식입니다. type 은 feat, fix, docs, style, refactor, perf, test, build, ci, chore, revert 중 하나이고 scope 는 쓰지 않습니다. `scripts/check-commits.mjs` 와 `.githooks/pre-push` 가 검사합니다.
- 작성자 이메일은 GitHub noreply 주소를 씁니다.

## 7. 검사와 배포

- 올리기 전에 `npm run check` 를 통과시킵니다. 타입 검사, 린트, 테스트, 빌드를 차례로 돌립니다.
- main 에 올리면 `.github/workflows/deploy.yml` 이 같은 검사를 하고 배포합니다. Settings 의 Pages 소스가 GitHub Actions 방식이면 공식 deploy-pages 액션으로, 브랜치 방식이면 gh-pages 브랜치로 올립니다. 배포도 강제 푸시를 쓰지 않습니다.
- 바뀐 내용은 README.md 와 이 문서에 기록합니다.

- 계정별 로컬 저장 키에는 서버에서 검증한 사용자 ID를 사용합니다. 비로그인 기록 및 연결 메타데이터는 서버 기록에 섞지 않습니다.
- 초기 생성과 기존 수정은 조건 헤더로 구분하며, 충돌 해결 전 원본을 보존합니다.
