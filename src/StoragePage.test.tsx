import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { StoragePage } from './StoragePage';
import { statusLog } from './statusLog';
import { records } from './store';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function render() {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  act(() => root.render(<MemoryRouter><StoragePage /></MemoryRouter>));
  return { el, unmount: () => act(() => root.unmount()) };
}

describe('저장 상태 화면', () => {
  beforeEach(() => { localStorage.clear(); statusLog.clear(); });
  afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); });

  it('앱별 사용량과 합계를 보여 주고 이 앱 줄을 표시합니다', () => {
    localStorage.setItem('travel-lab:trips', '[]');
    localStorage.setItem('art-lab:theme', 'dark');
    const { el, unmount } = render();
    expect(el.querySelectorAll('h1').length).toBe(1);
    expect(el.querySelector('h1')?.textContent).toBe('저장 상태');
    const rows = [...el.querySelectorAll('tbody tr')].map((r) => r.textContent ?? '');
    expect(rows.find((r) => r.startsWith('travel-lab'))).toContain('(이 앱)');
    expect(rows.find((r) => r.startsWith('art-lab'))).toContain('1');
    expect(el.textContent).toContain('같은 주소의 앱들이 브라우저 저장 공간을 함께 씁니다. 보통 주소마다 약 5 MiB 입니다.');
    expect(el.textContent).toContain('최근 문제가 없습니다.');
    expect([...el.querySelectorAll('button')].some((b) => b.textContent === '지금 동기화')).toBe(false);
    unmount();
  });

  it('저장 공간이 가득 차도 화면이 깨지지 않고 문제를 보여 준 뒤 비웁니다', () => {
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new DOMException('가득 참', 'QuotaExceededError'); });
    statusLog.add('storage', '브라우저 저장 공간이 부족합니다.');
    const { el, unmount } = render();
    expect(el.querySelector('h1')?.textContent).toBe('저장 상태');
    expect(el.textContent).toContain('브라우저 저장 공간이 부족합니다.');
    const clear = [...el.querySelectorAll('button')].find((b) => b.textContent === '비우기');
    act(() => clear?.click());
    expect(el.textContent).toContain('최근 문제가 없습니다.');
    expect(records()).toEqual({});
    unmount();
  });
});
