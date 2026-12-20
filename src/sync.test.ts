import { beforeEach, describe, expect, it } from 'vitest';
import { PREFIX } from './store';
import { connect, getCloud, mergeData, planSync, readClaims, snapshot, syncNow, withdraw } from './sync';

const b64 = (o: unknown) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)))).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const jwt = (claims: Record<string, unknown>) => `h.${b64(claims)}.s`;
const later = () => Math.floor(Date.now() / 1000) + 3600;

/** pauly-api 의 기록 API 를 흉내 냅니다 */
function fakeServer() {
  let rec: { version: number; value: unknown } | null = null;
  const calls: string[] = [];
  const f = (async (url: RequestInfo | URL, init?: RequestInit) => {
    const h = (init?.headers ?? {}) as Record<string, string>;
    const method = init?.method ?? 'GET';
    calls.push(`${method} ${String(url).replace(/^https?:\/\/[^/]+/, '')} ${h['If-Match'] ?? ''}`);
    if (String(url).endsWith('/api/v1/me') && method === 'DELETE') {
      rec = null;
      return new Response(null, { status: 204 });
    }
    if (method === 'GET') return rec ? Response.json({ data: { version: rec.version, value: rec.value } }) : new Response('{}', { status: 404 });
    const ifm = h['If-Match'];
    if (ifm !== undefined && (!rec || `"${rec.version}"` !== ifm)) return Response.json({ currentVersion: rec?.version ?? null }, { status: 409 });
    rec = { version: (rec?.version ?? 0) + 1, value: JSON.parse(String(init?.body)) };
    return Response.json({ data: { version: rec.version } }, { status: 200 });
  }) as unknown as typeof fetch;
  return { f, calls, get: () => rec, setRemote: (v: number, data: unknown) => (rec = { version: v, value: { data } }) };
}

describe('병합 규칙', () => {
  it('id 가 있는 목록은 합치고 같은 id 는 이 기기 것을 씁니다', () => {
    const out = mergeData({ list: [{ id: 'a', v: 1 }], score: 1 }, { list: [{ id: 'a', v: 2 }, { id: 'b' }], score: 9, only: true });
    expect(out).toEqual({ list: [{ id: 'a', v: 1 }, { id: 'b' }], score: 1, only: true });
  });
  it('마지막으로 맞춘 버전이 같으면 덮어쓰고 다르면 합칩니다', () => {
    expect(planSync({ a: 1 }, null, null).action).toBe('upload');
    expect(planSync({ a: 1 }, { version: 3, data: { b: 2 } }, 3)).toEqual({ action: 'upload', data: { a: 1 } });
    expect(planSync({ a: 1 }, { version: 4, data: { b: 2 } }, 3)).toEqual({ action: 'merge', data: { a: 1, b: 2 } });
  });
  it('토큰에서 화면용 이메일과 이름을 읽습니다', () => {
    expect(readClaims(jwt({ exp: 5, email: 'a@b.c', name: '홍길동' }))).toEqual({ exp: 5, email: 'a@b.c', name: '홍길동' });
  });
});

describe('연결과 자동 동기화', () => {
  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
  });

  it('처음 연결하면 이 기기 기록을 올리고 테마와 연결 정보는 올리지 않습니다', async () => {
    const s = fakeServer();
    localStorage.setItem(PREFIX + 'theme', '"dark"');
    localStorage.setItem(PREFIX + 'list', '[{"id":"x"}]');
    await connect(jwt({ exp: later(), email: 'me@example.com' }), s.f);
    expect(getCloud()).toMatchObject({ enabled: true, email: 'me@example.com', status: 'synced', lastRev: 1 });
    expect((s.get()!.value as { data: unknown }).data).toEqual({ list: [{ id: 'x' }] });
    expect(snapshot()).toEqual({ list: [{ id: 'x' }] });
  });

  it('다른 기기가 먼저 올렸으면 합쳐서 이 기기와 서버에 모두 반영합니다', async () => {
    const s = fakeServer();
    localStorage.setItem(PREFIX + 'list', '[{"id":"mine"}]');
    await connect(jwt({ exp: later(), email: 'me@example.com' }), s.f);
    s.setRemote(5, { list: [{ id: 'other' }] });
    localStorage.setItem(PREFIX + 'list', '[{"id":"mine"},{"id":"new"}]');
    await syncNow(s.f);
    const want = [{ id: 'mine' }, { id: 'new' }, { id: 'other' }];
    expect(JSON.parse(localStorage.getItem(PREFIX + 'list')!)).toEqual(want);
    expect((s.get()!.value as { data: { list: unknown } }).data.list).toEqual(want);
    expect(getCloud().lastRev).toBe(6);
  });

  it('바뀐 것이 없으면 올리지 않습니다', async () => {
    const s = fakeServer();
    localStorage.setItem(PREFIX + 'list', '[]');
    await connect(jwt({ exp: later(), email: 'me@example.com' }), s.f);
    const n = s.calls.length;
    await syncNow(s.f);
    expect(s.calls.slice(n).every((c) => c.startsWith('GET'))).toBe(true);
  });

  it('탈퇴하면 서버 기록을 지우고 연결을 끊으며 원하면 이 브라우저 기록도 지웁니다', async () => {
    const s = fakeServer();
    localStorage.setItem(PREFIX + 'theme', '"dark"');
    localStorage.setItem(PREFIX + 'list', '[]');
    await connect(jwt({ exp: later(), email: 'me@example.com' }), s.f);
    await withdraw({ clearLocal: true }, s.f);
    expect(s.get()).toBeNull();
    expect(getCloud().enabled).toBe(false);
    expect(localStorage.getItem(PREFIX + 'list')).toBeNull();
    expect(localStorage.getItem(PREFIX + 'theme')).toBe('"dark"');
  });
});
