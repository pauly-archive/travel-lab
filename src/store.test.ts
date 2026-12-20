import { beforeEach, describe, expect, it } from 'vitest';
import { exportAll, importAll, isArrayOf, isStr, load, save } from './store';

describe('저장 도구', () => {
  beforeEach(() => localStorage.clear());
  it('저장한 값을 다시 읽고, 모양이 틀리면 기본값을 돌려줍니다', () => {
    save('list', ['a', 'b']);
    expect(load('list', [], isArrayOf(isStr))).toEqual(['a', 'b']);
    save('list', [1, 2]);
    expect(load('list', ['x'], isArrayOf(isStr))).toEqual(['x']);
  });
  it('내보낸 파일을 다시 불러오고 다른 앱 파일은 거부합니다', () => {
    save('a', { n: 1 });
    const text = exportAll();
    localStorage.clear();
    expect(importAll(text)).toBe(1);
    expect(load('a', null, (x): x is { n: number } => !!x)).toEqual({ n: 1 });
    expect(() => importAll(JSON.stringify({ app: 'other', data: {} }))).toThrow();
  });
});
