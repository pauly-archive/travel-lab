import { act, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Layout } from './Layout';
import { Segmented, Tabs, tabPanelProps } from './ui';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function render(node: React.ReactNode) {
  const el = document.createElement('div');
  document.body.append(el);
  const root = createRoot(el);
  act(() => root.render(<MemoryRouter>{node}</MemoryRouter>));
  return el;
}
const key = (target: Element, k: string) => act(() => { target.dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true })); });

function Choice() {
  const [v, setV] = useState('a');
  return <Segmented label="종류" value={v} onChange={setV} options={[{ value: 'a', label: '가' }, { value: 'b', label: '나', disabled: true }, { value: 'c', label: '다' }]} />;
}
function TabsDemo() {
  const [v, setV] = useState<'x' | 'y' | 'z'>('x');
  return (
    <>
      <Tabs id="demo" label="보기" value={v} onChange={setV} tabs={[{ value: 'x', label: '하나' }, { value: 'y', label: '둘' }, { value: 'z', label: '셋' }]} />
      <div {...tabPanelProps('demo', v)}>{v}</div>
    </>
  );
}

describe('키보드와 화면 낭독기 규칙', () => {
  afterEach(() => { vi.restoreAllMocks(); document.body.replaceChildren(); localStorage.clear(); });

  it('선택 칩 묶음은 고른 칸만 Tab 으로 들어가고 방향키로 고르며 꺼진 칸은 건너뜁니다', () => {
    const el = render(<Choice />);
    const radios = () => [...el.querySelectorAll<HTMLButtonElement>('[role="radio"]')];
    expect(radios().map((r) => [r.getAttribute('aria-checked'), r.tabIndex, r.hasAttribute('aria-pressed')])).toEqual([['true', 0, false], ['false', -1, false], ['false', -1, false]]);
    key(radios()[0], 'ArrowRight');
    expect(radios().map((r) => r.getAttribute('aria-checked'))).toEqual(['false', 'false', 'true']);
    expect(document.activeElement).toBe(radios()[2]);
    key(radios()[2], 'ArrowRight');
    expect(radios()[0].getAttribute('aria-checked')).toBe('true');
    key(radios()[0], 'End');
    expect(radios()[2].tabIndex).toBe(0);
  });

  it('탭은 방향키와 Home, End 로 옮기고 탭 내용 영역과 이어집니다', () => {
    const el = render(<TabsDemo />);
    const tabs = () => [...el.querySelectorAll<HTMLButtonElement>('[role="tab"]')];
    const panel = () => el.querySelector('[role="tabpanel"]')!;
    expect(tabs().map((t) => t.tabIndex)).toEqual([0, -1, -1]);
    expect(panel().getAttribute('aria-labelledby')).toBe('demo-tab-x');
    expect(tabs()[0].getAttribute('aria-controls')).toBe(panel().id);
    key(tabs()[0], 'ArrowLeft');
    expect(document.activeElement).toBe(tabs()[2]);
    expect(panel().textContent).toBe('z');
    key(tabs()[2], 'Home');
    expect(tabs()[0].getAttribute('aria-selected')).toBe('true');
  });

  it('본문 건너뛰기 링크가 맨 앞에 있고 모바일 메뉴는 Esc 로 닫혀 초점이 메뉴 버튼으로 돌아옵니다', () => {
    vi.spyOn(window, 'matchMedia').mockReturnValue({ matches: false } as MediaQueryList);
    const el = render(<Layout title="Travel Lab" nav={[{ to: '/', label: '둘러보기' }]}><h1>제목</h1></Layout>);
    const skip = el.querySelector('a')!;
    expect(skip.textContent).toBe('본문으로 건너뛰기');
    act(() => skip.click());
    expect(document.activeElement?.id).toBe('main');
    const menu = [...el.querySelectorAll('button')].find((b) => b.textContent === '메뉴')!;
    act(() => menu.click());
    expect(menu.getAttribute('aria-expanded')).toBe('true');
    expect(el.querySelector('#mobile-nav')).not.toBeNull();
    key(document.body, 'Escape');
    expect(menu.getAttribute('aria-expanded')).toBe('false');
    expect(el.querySelector('#mobile-nav')).toBeNull();
    expect(document.activeElement).toBe(menu);
  });
});
