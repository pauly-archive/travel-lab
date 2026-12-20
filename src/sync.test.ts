import { beforeEach, describe, expect, it, vi } from 'vitest';
import { PREFIX } from './store';
import { getToken, pull, push, restore, setToken, snapshot, tokenExp } from './sync';

const jwt = (exp: number) => `h.${btoa(JSON.stringify({ exp })).replace(/=+$/, '')}.s`;
const res = (status: number, body?: unknown) => new Response(body === undefined ? null : JSON.stringify(body), { status });

describe('동기화 묶음', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });
  it('테마와 동기화 정보는 올리지 않습니다', () => {
    localStorage.setItem(PREFIX + 'theme', '"dark"');
    localStorage.setItem(PREFIX + 'sync-meta', '{"version":1,"syncedAt":null}');
    localStorage.setItem(PREFIX + 'a', '[1]');
    localStorage.setItem('other-app:b', '[2]');
    expect(snapshot()).toEqual({ a: [1] });
  });
  it('받은 기록으로 바꾸되 테마는 남깁니다', () => {
    localStorage.setItem(PREFIX + 'theme', '"dark"');
    localStorage.setItem(PREFIX + 'old', '1');
    restore({ fresh: [3] });
    expect(localStorage.getItem(PREFIX + 'old')).toBeNull();
    expect(localStorage.getItem(PREFIX + 'fresh')).toBe('[3]');
    expect(localStorage.getItem(PREFIX + 'theme')).toBe('"dark"');
  });
});

describe('토큰', () => {
  beforeEach(() => sessionStorage.clear());
  it('만료 시각을 읽고 만료된 토큰은 버립니다', () => {
    const now = Date.now();
    expect(tokenExp(jwt(123))).toBe(123);
    setToken(jwt(Math.floor(now / 1000) + 3600));
    expect(getToken(now)).not.toBeNull();
    setToken(jwt(Math.floor(now / 1000) - 10));
    expect(getToken(now)).toBeNull();
  });
});

describe('서버 요청', () => {
  it('저장한 버전을 If-Match 로 보내고 충돌은 conflict 로 알립니다', async () => {
    const f = vi.fn(async (_u: RequestInfo | URL, init?: RequestInit) => {
      const h = init?.headers as Record<string, string>;
      expect(h.Authorization).toBe('Bearer t');
      return h['If-Match'] === '"3"' ? res(409, { currentVersion: 4 }) : res(200, { data: { version: 9 } });
    }) as unknown as typeof fetch;
    expect(await push('t', {}, 3, false, f)).toEqual({ ok: false, reason: 'conflict', currentVersion: 4 });
    expect(await push('t', {}, 3, true, f)).toEqual({ ok: true, version: 9 });
  });
  it('받기는 빈 서버, 로그인 만료, 연결 실패를 나눠 알립니다', async () => {
    expect(await pull('t', (async () => res(404)) as unknown as typeof fetch)).toEqual({ ok: false, reason: 'empty' });
    expect(await pull('t', (async () => res(401)) as unknown as typeof fetch)).toEqual({ ok: false, reason: 'auth' });
    expect(await pull('t', (async () => { throw new TypeError('x'); }) as unknown as typeof fetch)).toEqual({ ok: false, reason: 'network' });
    const ok = await pull('t', (async () => res(200, { data: { version: 2, value: { data: { a: 1 }, savedAt: 'x' } } })) as unknown as typeof fetch);
    expect(ok).toEqual({ ok: true, version: 2, data: { a: 1 }, savedAt: 'x' });
  });
});
