import { useEffect, useRef, useState, type ReactNode } from 'react';
import { Link, NavLink } from 'react-router-dom';
import { cn } from './ui';
import { BackupButtons } from './BackupButtons';

export interface NavItem {
  to: string;
  label: string;
}

type Theme = 'system' | 'light' | 'dark';
const THEME_KEY = 'travel-lab:theme';

function applyTheme(t: Theme) {
  const dark = t === 'dark' || (t === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
}

export function Layout({ title, nav, children, footer }: { title: string; nav: NavItem[]; children: ReactNode; footer?: ReactNode }) {
  const [theme, setTheme] = useState<Theme>(() => (localStorage.getItem(THEME_KEY) as Theme) || 'system');
  const [open, setOpen] = useState(false);
  const menuButton = useRef<HTMLButtonElement>(null);
  // 모바일 메뉴는 Esc 로 닫고 초점을 메뉴 버튼으로 돌립니다
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setOpen(false);
      menuButton.current?.focus();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open]);
  useEffect(() => {
    localStorage.setItem(THEME_KEY, theme);
    applyTheme(theme);
  }, [theme]);

  return (
    <div className="flex min-h-screen flex-col">
      <a
        href="#main"
        className="skip-link"
        onClick={(e) => {
          e.preventDefault();
          document.getElementById('main')?.focus();
        }}
      >
        본문으로 건너뛰기
      </a>
      <header className="border-b border-[var(--border)]">
        <div className="container-ml flex h-14 items-center gap-4">
          <NavLink to="/" className="font-semibold whitespace-nowrap">
            {title}
          </NavLink>
          <nav className="hidden flex-1 gap-1 md:flex" aria-label="주 메뉴">
            {nav.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.to === '/'} className={({ isActive }) => cn('rounded-md px-2.5 py-1.5 text-sm', isActive ? 'font-medium text-[var(--fg)]' : 'text-[var(--fg-muted)] hover:text-[var(--fg)]')}>
                {n.label}
              </NavLink>
            ))}
          </nav>
          <span className="flex-1 md:hidden" />
          <select className="select !w-auto text-xs" aria-label="테마" value={theme} onChange={(e) => setTheme(e.target.value as Theme)}>
            <option value="system">시스템</option>
            <option value="light">라이트</option>
            <option value="dark">다크</option>
          </select>
          <button ref={menuButton} type="button" className="btn btn-sm md:hidden" aria-expanded={open} aria-controls="mobile-nav" onClick={() => setOpen((o) => !o)}>
            메뉴
          </button>
        </div>
        {open ? (
          <nav id="mobile-nav" className="container-ml flex flex-col pb-2 md:hidden" aria-label="주 메뉴">
            {nav.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.to === '/'} onClick={() => setOpen(false)} className={({ isActive }) => cn('py-2 text-sm', isActive ? 'font-medium' : 'text-[var(--fg-muted)]')}>
                {n.label}
              </NavLink>
            ))}
          </nav>
        ) : null}
      </header>
      <main id="main" tabIndex={-1} className="container-ml flex-1 py-6">
        {children}
      </main>
      <footer className="border-t border-[var(--border)]">
        <div className="container-ml space-y-2 py-4 text-xs text-[var(--fg-faint)]">
          {footer}
          <p>기록은 이 브라우저에 저장됩니다. 로그인하면 서버와 자동으로 맞추고, 로그인하지 않아도 파일로 내보내 백업할 수 있습니다.</p>
          <BackupButtons />
          <p>
            저장 공간과 동기화와 최근 문제는 <Link className="link" to="/storage">저장 상태</Link>에서 봅니다.
          </p>
          <p>
            개인 학습용 비영리 프로젝트입니다. <a className="link" href="https://github.com/pauly-archive/travel-lab">소스 코드</a>
          </p>
        </div>
      </footer>
    </div>
  );
}
