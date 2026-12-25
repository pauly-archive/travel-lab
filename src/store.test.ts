import { beforeEach, describe, expect, it } from 'vitest';
import { isArrayOf, isReserved, isStr, load, records, save } from './store';

describe('저장 도구', () => {
  beforeEach(() => localStorage.clear());
  it('저장한 값을 다시 읽고, 모양이 틀리면 기본값을 돌려줍니다', () => {
    save('list', ['a', 'b']);
    expect(load('list', [], isArrayOf(isStr))).toEqual(['a', 'b']);
    save('list', [1, 2]);
    expect(load('list', ['x'], isArrayOf(isStr))).toEqual(['x']);
  });
  it('기기 전용 키와 계정 표시 키는 기록으로 보지 않습니다', () => {
    save('trips', []);
    localStorage.setItem('travel-lab:active-owner', '12345');
    localStorage.setItem('travel-lab:cloud', '{"enabled":true}');
    // 로그인 중에 비로그인 기록을 가져올 때 읽는 공간입니다(guestRecords)
    expect(records(null)).toEqual({ trips: [] });
    expect(['theme', 'cloud', 'sync-meta', 'conflict-backup', 'active-owner', '__proto__', 'account:a:trips'].every(isReserved)).toBe(true);
    expect(isReserved('trips')).toBe(false);
  });
});
