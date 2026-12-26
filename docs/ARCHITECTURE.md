# 아키텍처

Travel Lab 은 브라우저에서 동작하는 정적 단일 페이지 앱입니다. 로그인했을 때만 공통 백엔드 pauly-api 와 기록을 맞추고 추천 일정은 로그인 없이 pauly-api 의 공개 경로에서 받습니다.

## 전체 구성

```mermaid
flowchart LR
  U[브라우저] -->|화면과 자료 파일| P[GitHub Pages travel-lab]
  U -->|기록 저장| L[(LocalStorage)]
  U -->|추천 일정 공개 경로| A[pauly-api]
  U -->|로그인한 경우만 기록 동기화| A
  A --> D[(Cloudflare D1)]
  U -->|ID 토큰| G[Google Identity Services]
  U -->|지도 타일| O[OpenStreetMap]
  U -->|사진| C[위키미디어 공용]
  W[주간 수집 워크플로] -->|위키데이터 질의| P
```

- 화면과 세계유산 목록과 도시 관광지 목록은 GitHub Pages 의 정적 파일입니다
- 추천 일정 22개는 앱 안에도 들어 있어 pauly-api 가 응답하지 않아도 보입니다
- 지도 타일과 사진은 저장소에 복제하지 않고 원래 주소에서 바로 불러옵니다

## 기술

| 구분 | 기술 |
| --- | --- |
| 화면 | React 19 와 React Router 7 |
| 언어 | TypeScript |
| 빌드 | Vite 8 |
| 스타일 | Tailwind CSS 4 와 CSS 변수 |
| 지도 | Leaflet 1.9 와 OpenStreetMap 타일 |
| 테스트 | Vitest 와 jsdom |
| 린트 | oxlint. 경고도 실패로 봅니다 |

## 코드 구조

| 파일 | 맡는 일 |
| --- | --- |
| `src/main.tsx` | 앱 시작과 라우터 연결 |
| `src/App.tsx` | 경로와 내 여행과 새 여행과 여행 상세 탭과 안내 화면 |
| `src/ExplorePage.tsx` | 여행지 둘러보기와 장소 고르기와 추천 일정 저장 |
| `src/TravelMap.tsx` | Leaflet 지도와 날짜별 직선 연결과 OpenStreetMap 저작권 표시 |
| `src/tripMap.ts` | 일정 지도 자료: 날짜별 방문 순서 번호와 위치 없음 목록 |
| `src/TripMapView.tsx` | 여행 상세의 지도 탭 |
| `src/trips.ts` | 여행 자료 모양 검사와 날짜 목록과 예산 합계와 지도 검색 링크 |
| `src/budget.ts` | 일정 예상 비용의 통화별, 날짜별, 분류별 합계와 직접 넣은 환율 |
| `src/PlanBudget.tsx` | 예산 탭의 일정 예상 비용 구역과 일정 항목의 비용 고치기 칸 |
| `src/calendar.ts` | 출발까지 남은 날 계산과 iCalendar 파일 만들기 |
| `src/catalog.ts` | 추천 일정과 장소 자료 검사와 합치기와 가까운 순서로 날짜 나누기 |
| `src/store.ts` | 브라우저 저장과 계정별 공간 |
| `src/common.ts` | pauly-archive 앱 공통 백업 형식. 다른 앱과 같은 모양을 씁니다 |
| `src/backup.ts` | 기록 파일 내보내기와 가져오기와 충돌 사본 파일 |
| `src/sync.ts` | Google 로그인과 pauly-api 동기화와 충돌 처리와 탈퇴 |
| `src/LoginPage.tsx` | 로그인과 동기화 상태와 충돌 선택과 탈퇴 화면 |
| `src/StoragePage.tsx` | 저장 상태 화면. 저장 공간 사용량과 동기화와 최근 문제와 기록 파일 |
| `src/BackupButtons.tsx` | 기록 내보내기와 가져오기와 충돌 사본 내려받기 버튼 |
| `src/statusLog.ts` | 최근 문제 기록. 앱 전체에 하나만 둡니다 |
| `src/policy.ts` | 이메일 가입 입력 규칙. 서버 연결 전이라 안내에만 씁니다 |
| `src/Layout.tsx` | 머리글과 메뉴와 테마와 기록 내보내기와 가져오기 |
| `src/ui.tsx` | 공통 화면 부품. 라디오 묶음 규칙의 선택 칩(Segmented)과 방향키로 옮기는 탭(Tabs, tabPanelProps) |
| `src/data/catalog.json` | 앱에 들어 있는 추천 일정 22개 |
| `public/data/places.json` | 세계유산 장소 목록 |
| `public/data/destinations.json` | 주요 도시 관광지 목록 |
| `public/archive/index.html` | pauly-archive 서비스 목록 정적 페이지 |
| `scripts/` | 자료 수집 스크립트와 커밋 메시지 검사 |

## 화면 불러오기

- 여행지 둘러보기는 처음 열 때 `data/places.json` 과 `data/destinations.json` 을 받고 동시에 `/api/v1/catalog/travel` 을 부릅니다
- 공개 일정 응답은 모양 검사를 통과한 항목만 앱에 들어 있는 일정과 합칩니다. 같은 ID 는 서버 쪽이 이깁니다
- 자료 파일을 받지 못하면 그 자료만 빠졌다고 화면에 알리고 나머지는 그대로 씁니다

## 브라우저 저장 구조

| 키 | 내용 | 서버에 올림 |
| --- | --- | --- |
| `travel-lab:trips` | 여행 목록. 일정과 지출과 기록이 여행 안에 들어 있습니다 | 로그인하면 올림 |
| `travel-lab:theme` | 테마 | 올리지 않음 |
| `travel-lab:cloud` | 로그인 연결 정보 | 올리지 않음 |
| `travel-lab:sync-meta` | 마지막으로 맞춘 버전과 지문 | 올리지 않음 |
| `travel-lab:conflict-backup` | 충돌 때 고르지 않은 쪽 기록이나 파일을 가져오기 전 기록. 공통 백업 형식(kind 는 conflict-backup)이고 한 칸만 둡니다 | 올리지 않음 |
| `travel-lab:status-log` | 최근 문제 20개. 앱 전체에 하나이고 계정 공간에 넣지 않습니다 | 올리지 않음 |
| `travel-lab:active-owner` | 지금 로그인한 내부 사용자 ID. 로그인 전 공간과 접두사가 같아 기록에서 거릅니다 | 올리지 않음 |

- 로그인하면 기록 키 앞에 `travel-lab:account:<내부 ID>:` 가 붙어 계정마다 따로 저장합니다
- 로그인하지 않은 기록은 사용자가 가져오기를 눌렀을 때만 계정 공간으로 복사합니다
- 저장한 값은 읽을 때마다 모양을 검사하고 틀린 값은 버리고 기본값을 씁니다
- 일정의 좌표와 출처와 예상 비용(`cost`)과 여행의 직접 넣은 통화별 환율(`rates`)은 선택 항목이라 예전 기록도 그대로 읽힙니다. 저장된 비용과 환율은 브라우저마다 다른 통화 목록이 아닌 모양(세 글자 대문자 코드와 0 이상 금액, 0보다 큰 환율)만 검사합니다

## 경로

- Vite 의 base 는 `/travel-lab/` 입니다
- GitHub Pages 는 단일 페이지 앱 경로를 모르므로 빌드 때 `index.html` 을 `404.html` 로 복사합니다. 그래서 목록에 없는 주소로 바로 들어오면 서버 응답 코드는 404 이지만 화면은 정상으로 열립니다
- 빌드 때 `src/staticPages.ts` 가 고른 화면 주소 여섯 개마다 `index.html` 과 같은 내용의 html 도 만듭니다. 이 주소는 바로 들어와도 응답 코드가 200 입니다. 예를 들어 `/travel-lab/trips` 는 `trips.html` 이 받습니다
- 내 여행 상세와 고치기 주소는 브라우저에만 있는 자료라 미리 만들 수 없어 지금도 `404.html` 이 받습니다
- 빌드 때 `dist/routes.json` 에 실제 서버에서 200 이어야 하는 주소 목록을 적습니다. 모양은 `{ "app": "travel-lab", "routes": ["", "about", "archive/", ...] }` 이고 첫 화면은 빈 문자열, 경로별 html 은 끝 빗금 없이, 서비스 목록은 `archive/` 로 씁니다. 생성 시각 같은 바뀌는 값은 넣지 않습니다. 목록은 `src/staticPages.ts` 의 `routeList()` 가 만들고 빌드가 주소마다 dist 에 파일이 있는지 확인합니다
- `src/staticPages.test.ts` 가 `App.tsx` 의 경로를 빠짐없이 다루는지 확인합니다

## 설계 결정

- 환율과 입장료와 영업시간은 바뀌는 사실이라 앱이 받아 오거나 지어 넣지 않습니다
- 일정을 날짜로 나눌 때 직선 거리만 보고 이동 시간은 계산하지 않는다고 화면에 밝힙니다
- 캘린더 파일은 시간대 차이로 날짜가 밀리지 않도록 하루 종일 일정만 만듭니다
- 지도 타일은 OpenStreetMap 타일 이용 정책을 따르며 미리 받아 두지 않습니다. 확인한 조건과 출처는 FEATURES.md 의 일정 지도에 적습니다
- 로그인 토큰은 탭 저장소 sessionStorage 에만 두고 Google 쿠키로 자동 다시 로그인하지 않습니다. 로그인은 탭 세션의 1시간까지만입니다
