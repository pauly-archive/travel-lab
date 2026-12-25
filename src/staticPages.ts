/**
 * 빌드할 때 vite.config.ts 가 이 목록의 주소마다 index.html 과 같은 내용의 html 을 만듭니다.
 * GitHub Pages 는 /travel-lab/trips 요청에 trips.html 을 200 으로 돌려주므로 깊은 주소로 바로 들어와도 404.html 대신 200 응답으로 앱이 열립니다.
 * 내 여행은 브라우저에만 있어 그 주소는 미리 알 수 없으므로 지금처럼 404.html 이 받습니다.
 */

/** App.tsx 의 경로마다 미리 만들 주소입니다. 빈 목록은 브라우저에만 있는 자료라 미리 만들 수 없는 경로입니다 */
export function routePages(): Record<string, string[]> {
  return {
    '/trips': ['trips'],
    '/new': ['new'],
    // 내 여행은 브라우저에만 있습니다
    '/t/:id': [],
    '/t/:id/edit': [],
    '/login': ['login'],
    '/storage': ['storage'],
    '/sync': ['sync'],
    '/about': ['about'],
  };
}

/** 주소 조각은 영문자, 숫자, 밑줄, 붙임표로 시작하고 점까지만 씁니다. 다른 글자가 있으면 빌드를 멈춥니다 */
const SAFE = /^[A-Za-z0-9_-][A-Za-z0-9._-]*(\/[A-Za-z0-9_-][A-Za-z0-9._-]*)*$/;

export function staticPages(): string[] {
  const pages = [...new Set(Object.values(routePages()).flat())].sort();
  const bad = pages.filter((p) => !SAFE.test(p));
  if (bad.length) throw new Error(`주소로 쓸 수 없는 이름이 있습니다: ${bad.join(', ')}`);
  return pages;
}
