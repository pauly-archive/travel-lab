import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { APP, PREFIX, recordPrefix, save, selectOwner } from './store';
import { exportAll, importAll } from './backup';
import { statusLog } from './statusLog';
import { connect, disconnect, getCloud, planSync, readClaims, reloadAccount, snapshot, startAutoSync, syncNow, withdraw, writeRemote } from './sync';

const b64 = (o: unknown) => btoa(String.fromCharCode(...new TextEncoder().encode(JSON.stringify(o)))).replace(/=+$/, '').replace(/\+/g, '-').replace(/\//g, '_');
const jwt = (id: string, exp = Math.floor(Date.now() / 1000) + 3600) => `h.${b64({ exp, email: id + '@example.com', name: id, sub: id })}.s`;

function fakeServer() {
  const records = new Map<string, { version: number; value: { data: Record<string, unknown> } }>();
  const calls: string[] = [];
  const f = (async (url: RequestInfo | URL, init?: RequestInit) => {
    const h = (init?.headers ?? {}) as Record<string, string>;
    const method = init?.method ?? 'GET';
    const id = readClaims(h.Authorization?.slice(7) ?? '').name;
    calls.push(method + ' ' + id);
    if (!id) return new Response('{}', { status: 401 });
    if (String(url).endsWith('/api/v1/me')) {
      if (method === 'DELETE') { records.delete(id); return new Response(null, { status: 204 }); }
      return Response.json({ data: { userId: id } });
    }
    const rec = records.get(id);
    if (method === 'GET') return rec ? Response.json({ data: rec }) : new Response('{}', { status: 404 });
    if (rec && (h['If-None-Match'] === '*' || h['If-Match'] !== `"${rec.version}"`)) return Response.json({ currentVersion: rec.version }, { status: 409 });
    if (!rec && h['If-None-Match'] !== '*') return new Response('{}', { status: 409 });
    const next = { version: (rec?.version ?? 0) + 1, value: JSON.parse(String(init?.body)) };
    records.set(id, next);
    return Response.json({ data: { version: next.version } });
  }) as typeof fetch;
  return { f, calls, get: (id: string) => records.get(id), set: (id: string, version: number, data: Record<string, unknown>) => records.set(id, { version, value: { data } }) };
}

describe('계정별 동기화', () => {
  beforeEach(() => { disconnect(); localStorage.clear(); sessionStorage.clear(); });
  afterEach(() => { vi.restoreAllMocks(); delete window.google; });
  it('로그인 없이 기록을 서버에 보내지 않습니다', async () => {
    const s = fakeServer(); save('list', [1]); await syncNow(s.f); expect(s.calls).toEqual([]);
  });
  it('검증된 계정으로 로그인하고 데이터를 저장한 뒤 새 기기에서 가져옵니다', async () => {
    const s = fakeServer(); await connect(jwt('a'), s.f);
    save('list', [{ id: 'mine' }]); await syncNow(s.f);
    expect(s.get('a')?.value.data).toEqual({ list: [{ id: 'mine' }] });
    disconnect(); localStorage.clear(); sessionStorage.clear();
    await connect(jwt('a'), s.f);
    expect(snapshot()).toEqual({ list: [{ id: 'mine' }] });
  });
  it('계정을 바꿔도 기존 계정과 비로그인 기록을 전송하지 않습니다', async () => {
    const s = fakeServer(); save('guest', ['g']);
    await connect(jwt('a'), s.f); save('list', ['a-only']); await syncNow(s.f);
    await connect(jwt('b'), s.f); expect(snapshot()).toEqual({});
    expect(s.get('b')?.value.data).toEqual({});
    save('list', ['b-only']); await syncNow(s.f); disconnect();
    expect(snapshot()).toEqual({ guest: ['g'] });
    await connect(jwt('a'), s.f); expect(snapshot()).toEqual({ list: ['a-only'] });
    expect(s.get('b')?.value.data).toEqual({ list: ['b-only'] });
  });
  it('서버에서 삭제한 기록은 변경하지 않은 기기에서 되살리지 않습니다', async () => {
    const s = fakeServer(); await connect(jwt('a'), s.f);
    save('list', [{ id: 'old' }]); await syncNow(s.f);
    s.set('a', 9, { list: [] }); await syncNow(s.f);
    expect(snapshot()).toEqual({ list: [] }); expect(s.get('a')?.version).toBe(9);
  });
  it('두 기기에서 수정하면 원본을 보존하고 충돌 상태로 멈춥니다', async () => {
    const s = fakeServer(); await connect(jwt('a'), s.f);
    save('list', [1]); await syncNow(s.f); s.set('a', 9, { list: [2] }); save('list', [3]);
    await syncNow(s.f);
    expect(getCloud().status).toBe('conflict');
    expect(snapshot()).toEqual({ list: [3] }); expect(s.get('a')?.value.data).toEqual({ list: [2] });
  });
  it('첫 저장 경쟁에는 If-None-Match 조건을 사용합니다', async () => {
    const s = fakeServer(); s.set('a', 1, { list: [1] });
    expect(await writeRemote(jwt('a'), { list: [2] }, null, s.f)).toBeNull();
    expect(s.get('a')?.value.data).toEqual({ list: [1] });
  });
  it('네트워크 실패와 만료 뒤에도 로컬 데이터를 보존합니다', async () => {
    const s = fakeServer(); await connect(jwt('a'), s.f); save('list', [1]);
    const failed = (() => Promise.reject(new Error('offline'))) as typeof fetch;
    await syncNow(failed); expect(getCloud().status).toBe('error'); expect(snapshot()).toEqual({ list: [1] });
    await connect(jwt('a'), s.f); expect(s.get('a')?.value.data).toEqual({ list: [1] });
    sessionStorage.setItem(APP + ':id-token', jwt('a', 1));
    await syncNow(s.f); expect(getCloud().status).toBe('reconnect'); expect(snapshot()).toEqual({ list: [1] });
  });
  it('탈퇴는 현재 계정만 정리하고 게스트 자료는 보존합니다', async () => {
    const s = fakeServer(); save('guest', [1]); await connect(jwt('a'), s.f);
    save('list', [1]); await syncNow(s.f); const prefix = recordPrefix();
    await withdraw({ clearLocal: true }, s.f);
    expect(s.get('a')).toBeUndefined(); expect(localStorage.getItem(prefix + 'list')).toBeNull(); expect(snapshot()).toEqual({ guest: [1] });
  });
  it('내보내기는 현재 계정의 기록과 올바른 앱 ID만 담습니다', () => {
    const trip = (id: string) => ({ id, title: id, place: '', start: '2026-12-30', end: '2026-12-31', currencyName: '', rate: null, budget: null, stops: [], expenses: [], journal: [] });
    selectOwner('a'); save('trips', [trip('a')]); selectOwner('b'); save('trips', [trip('b')]);
    const text = exportAll(); expect(JSON.parse(text)).toMatchObject({ format: 'pauly-archive-backup', app: APP, kind: 'export', data: { trips: [trip('b')] } });
    expect(importAll(text, () => true)).toMatchObject({ ok: true, trips: 1 }); expect(localStorage.getItem(PREFIX + 'account:a:trips')).toBe(JSON.stringify([trip('a')]));
    expect(planSync({ list: [3] }, { version: 5, data: { list: [4] } }, 3).action).toBe('conflict');
  });

  it('새 탭이나 다시 방문해도 로그인한 계정의 기록을 보여 주고 이어서 저장합니다', async () => {
    const s = fakeServer(); await connect(jwt('a'), s.f);
    save('list', [{ id: 'kept' }]); await syncNow(s.f);
    sessionStorage.clear(); reloadAccount();
    expect(getCloud().enabled).toBe(true); expect(getCloud().status).toBe('reconnect');
    expect(snapshot()).toEqual({ list: [{ id: 'kept' }] });
    const puts = s.calls.filter((c) => c.startsWith('PUT')).length;
    save('list', [{ id: 'kept' }, { id: 'offline' }]);
    await syncNow(s.f); expect(s.calls.filter((c) => c.startsWith('PUT')).length).toBe(puts);
    await connect(jwt('a'), s.f);
    expect(s.get('a')?.value.data).toEqual({ list: [{ id: 'kept' }, { id: 'offline' }] });
  });
  it('토큰이 만료된 계정에서 다른 계정으로 로그인해도 이전 계정 기록을 올리지 않습니다', async () => {
    const s = fakeServer(); await connect(jwt('a'), s.f);
    save('list', ['a-secret']); await syncNow(s.f);
    sessionStorage.clear(); reloadAccount(); save('list', ['a-secret', 'a-offline']);
    await connect(jwt('b'), s.f);
    expect(snapshot()).toEqual({}); expect(s.get('b')?.value.data).toEqual({});
    expect(s.calls.some((c) => c === 'PUT b')).toBe(true);
    disconnect(); await connect(jwt('a'), s.f);
    expect(s.get('a')?.value.data).toEqual({ list: ['a-secret', 'a-offline'] });
  });
  it('두 기기가 동시에 처음 저장하면 먼저 저장한 기록을 덮어쓰지 않습니다', async () => {
    const s = fakeServer(); await connect(jwt('a'), s.f);
    save('list', [{ id: 'first' }]); await syncNow(s.f);
    disconnect(); localStorage.clear(); sessionStorage.clear();
    selectOwner('a'); save('list', [{ id: 'second' }]);
    await connect(jwt('a'), s.f);
    expect(getCloud().status).toBe('conflict');
    expect(s.get('a')?.value.data).toEqual({ list: [{ id: 'first' }] });
    expect(snapshot()).toEqual({ list: [{ id: 'second' }] });
  });
  it('로그아웃한 뒤의 기록은 비로그인 공간에만 저장하고 서버로 보내지 않습니다', async () => {
    const s = fakeServer(); await connect(jwt('a'), s.f);
    save('list', [1]); await syncNow(s.f); disconnect();
    const before = s.calls.length; save('list', [2]); await syncNow(s.f);
    expect(s.calls.length).toBe(before); expect(snapshot()).toEqual({ list: [2] });
    await connect(jwt('a'), s.f); expect(snapshot()).toEqual({ list: [1] });
  });
  it('서버가 5xx 를 돌려주면 기록을 지우지 않고 오류 상태로 둡니다', async () => {
    const s = fakeServer(); await connect(jwt('a'), s.f); save('list', [1]);
    const down = (async () => new Response('{}', { status: 503 })) as typeof fetch;
    await syncNow(down);
    expect(getCloud().status).toBe('error'); expect(snapshot()).toEqual({ list: [1] });
  });
  it('다른 탭의 계정 전환 뒤 이전 인증을 새 저장 공간에서 사용하지 않습니다', async () => {
    const server = fakeServer();
    await connect(jwt('a'), server.f);
    save('list', ['a']); await syncNow(server.f);
    const count = server.calls.length;
    selectOwner('b'); save('list', ['b-private']);
    await syncNow(server.f);
    expect(server.calls.length).toBe(count);
    reloadAccount();
    await syncNow(server.f);
    expect(server.calls.length).toBe(count);
    expect(server.get('a')?.value.data).toEqual({ list: ['a'] });
  });
  it('진행 중에 계정이 변경되면 늦게 도착한 원격 응답을 적용하지 않습니다', async () => {
    const server = fakeServer();
    await connect(jwt('a'), server.f);
    save('list', ['a']); await syncNow(server.f);
    let release!: (response: Response) => void;
    const delayed = (() => new Promise<Response>(resolve => { release = resolve; })) as typeof fetch;
    const task = syncNow(delayed);
    selectOwner('b'); save('list', ['b']);
    release(Response.json({ data: { version: 99, value: { data: { list: ['old-remote'] } } } }));
    await task;
    expect(snapshot()).toEqual({ list: ['b'] });
    expect(server.get('a')?.value.data).toEqual({ list: ['a'] });
  });
  it('동기화 오류와 충돌과 로그인 만료를 최근 문제에 남기고 기록은 올리지 않습니다', async () => {
    statusLog.clear();
    const s = fakeServer(); await connect(jwt('a'), s.f); save('list', [1]);
    await syncNow((() => Promise.reject(new Error('offline'))) as typeof fetch);
    expect(statusLog.list()[0]).toMatchObject({ kind: 'sync', message: '서버에 연결하지 못했습니다. 이 브라우저의 기록은 그대로 남아 있습니다.' });
    await syncNow(s.f); s.set('a', 9, { list: [2] }); save('list', [3]); await syncNow(s.f);
    expect(statusLog.list()[0].kind).toBe('conflict');
    sessionStorage.setItem(APP + ':id-token', JSON.stringify({ token: jwt('a', 1), owner: 'a' }));
    await syncNow(s.f);
    expect(statusLog.list()[0].kind).toBe('auth');
    expect(localStorage.getItem(PREFIX + 'status-log')).toContain('auth');
    expect(snapshot()).toEqual({ list: [3] });
    expect(s.get('a')?.value.data).toEqual({ list: [2] });
  });
  it('토큰이 없을 때 포커스나 화면 복귀로 Google 로그인을 부르지 않습니다', async () => {
    const s = fakeServer(); await connect(jwt('a'), s.f);
    sessionStorage.clear(); reloadAccount();
    expect(getCloud().status).toBe('reconnect');
    // 예전 코드는 이 상태에서 탭으로 돌아오면 Google One Tap 자동 선택으로 다시 로그인했습니다
    const gsi = { initialize: vi.fn(), prompt: vi.fn(), renderButton: vi.fn(), disableAutoSelect: vi.fn() };
    window.google = { accounts: { id: gsi } };
    const appended = vi.spyOn(document.head, 'appendChild');
    const net = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('offline'));
    vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const stop = startAutoSync(0);
    document.dispatchEvent(new Event('visibilitychange'));
    window.dispatchEvent(new Event('focus'));
    save('list', [1]);
    await new Promise((r) => setTimeout(r, 20));
    stop();
    expect(gsi.initialize).not.toHaveBeenCalled();
    expect(gsi.prompt).not.toHaveBeenCalled();
    expect(appended.mock.calls.some(([n]) => n instanceof HTMLScriptElement && n.src.includes('accounts.google.com'))).toBe(false);
    expect(net).not.toHaveBeenCalled();
    expect(getCloud().status).toBe('reconnect');
    expect(document.cookie).toBe('');
  });
});
