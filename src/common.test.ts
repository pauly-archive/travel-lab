import { describe, expect, it } from 'vitest';
import { appOfKey, createStatusLog, formatBytes, MAX_STATUS_EVENTS, minutesLeft, storageUsage, totalBytes } from './common';

const mem = (init: Record<string, string> = {}) => {
  const m = new Map(Object.entries(init));
  return {
    get length() { return m.size; },
    key: (i: number) => [...m.keys()][i] ?? null,
    getItem: (k: string) => (m.has(k) ? m.get(k)! : null),
    setItem: (k: string, v: string) => { m.set(k, String(v)); },
    removeItem: (k: string) => { m.delete(k); },
  };
};

describe('브라우저 저장 공간 계산', () => {
  it('같은 주소의 앱별로 키 수와 크기를 셉니다', () => {
    const s = mem({ 'travel-lab:trips': '[]', 'travel-lab:account:a:trips': '[1]', 'art-lab:theme': 'light', 'great-scott-theme': 'dark', 'music-lab-progress': 'x', other: 'yy', 'certdeck:aice:v1': '{}' });
    const rows = storageUsage(s);
    const by = Object.fromEntries(rows.map((r) => [r.app, r]));
    expect(by['travel-lab']).toEqual({ app: 'travel-lab', keys: 2, bytes: ('travel-lab:trips'.length + 2 + 'travel-lab:account:a:trips'.length + 3) * 2 });
    expect(by['art-lab'].bytes).toBe(('art-lab:theme'.length + 5) * 2);
    expect(by['great-scott-map'].keys).toBe(1);
    expect(by['music-lab'].keys).toBe(1);
    expect(by['기타'].keys).toBe(1);
    expect(rows.map((r) => r.app)).toEqual(['music-lab', 'art-lab', 'cooking-lab', 'travel-lab', 'certdeck', 'great-scott-map', '기타']);
    expect(totalBytes(rows)).toBe(rows.reduce((a, r) => a + r.bytes, 0));
    expect(appOfKey('travel-lab:status-log')).toBe('travel-lab');
    expect(formatBytes(1536)).toBe('1.5 KB');
    expect(formatBytes(1048576)).toBe('1.0 MB');
  });
});

describe('최근 문제 기록', () => {
  it('최근 20개까지 남기고 같은 문제는 1분 안에 합치고 비울 수 있습니다', () => {
    const s = mem();
    const log = createStatusLog('travel-lab:status-log', s);
    log.add('sync', '실패', 1000);
    log.add('sync', '실패', 2000);
    log.add('storage', '가득 참', 3000);
    expect(log.list().length).toBe(2);
    expect(log.list()[0].kind).toBe('storage');
    for (let i = 0; i < 30; i++) log.add('sync', 'e' + i, 10_000 + i * 70_000);
    expect(log.list().length).toBe(MAX_STATUS_EVENTS);
    expect(createStatusLog('travel-lab:status-log', s).list().length).toBe(MAX_STATUS_EVENTS);
    let calls = 0;
    const off = log.subscribe(() => calls++);
    log.clear();
    off();
    expect(log.list().length).toBe(0);
    expect(calls).toBe(1);
    expect(s.getItem('travel-lab:status-log')).toBeNull();
  });
  it('저장 공간이 가득 차도 메모리에 남기고 망가진 기록은 버립니다', () => {
    const full = { getItem: () => '[{"at":1,"kind":"nope","message":"x"},{"at":2,"kind":"auth","message":"만료"}]', setItem: () => { throw new Error('QuotaExceededError'); }, removeItem: () => {} };
    const log = createStatusLog('k', full);
    expect(log.list().map((e) => e.kind)).toEqual(['auth']);
    log.add('storage', 'x');
    expect(log.list().length).toBe(2);
    expect(createStatusLog('k', null).list()).toEqual([]);
  });
  it('로그인 남은 시간을 분으로 셉니다', () => {
    expect(minutesLeft(Date.now() / 1000 + 600)).toBe(10);
    expect(minutesLeft(1)).toBeNull();
    expect(minutesLeft(null)).toBeNull();
  });
});
