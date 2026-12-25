import { describe, expect, it } from 'vitest';
import { routeFile, routeList, routePages, staticPages } from './staticPages';

// 라우터 경로는 App.tsx 원문에서 읽습니다
const appSource = Object.values(import.meta.glob<string>('./App.tsx', { query: '?raw', import: 'default', eager: true }))[0] ?? '';

describe('미리 만드는 주소', () => {
  it('App.tsx 의 경로를 빠짐없이 다룹니다', () => {
    const paths = [...appSource.matchAll(/<Route path="([^"]+)"/g)].map((m) => m[1]).filter((p) => p !== '/' && p !== '*');
    expect(Object.keys(routePages()).sort()).toEqual([...new Set(paths)].sort());
  });
  it('매개변수가 없는 경로는 그 주소를 만들고 내 여행 주소는 만들지 않습니다', () => {
    for (const [path, pages] of Object.entries(routePages())) expect(pages).toEqual(path.includes(':') ? [] : [path.slice(1)]);
    expect(staticPages()).toEqual(['about', 'login', 'new', 'storage', 'sync', 'trips']);
  });
  it('주간 링크 점검용 경로 목록은 첫 화면과 경로별 html 과 서비스 목록을 담습니다', () => {
    expect(routeList()).toEqual(['', 'about', 'archive/', 'login', 'new', 'storage', 'sync', 'trips']);
    expect(routeList().map(routeFile)).toEqual(['index.html', 'about.html', 'archive/index.html', 'login.html', 'new.html', 'storage.html', 'sync.html', 'trips.html']);
    expect(new Set(routeList()).size).toBe(routeList().length);
  });
});
