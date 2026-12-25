import { useEffect, useState, type ReactNode } from 'react';
import { NavLink } from 'react-router-dom';
import { cn } from './ui';
import { downloadText, exportFile, importAll } from './backup';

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
  const [msg, setMsg] = useState('');
  useEffect(() => {
    localStorage.setItem(THEME_KEY, theme);
    applyTheme(theme);
  }, [theme]);

  const download = () => {
    downloadText(exportFile());
    setMsg('지금 보고 있는 기록을 파일로 내보냈습니다.');
  };
  const upload = async (input: HTMLInputElement) => {
    const file = input.files?.[0];
    input.value = '';
    if (!file) return;
    let text = '';
    try {
      text = await file.text();
    } catch {
      setMsg('파일을 읽지 못했습니다.');
      return;
    }
    setMsg(importAll(text).message);
  };

  return (
    <div className="flex min-h-screen flex-col">
      <header className="border-b border-[var(--border)]">
        <div className="container-ml flex h-14 items-center gap-4">
          <NavLink to="/" className="font-semibold whitespace-nowrap">
            {title}
          </NavLink>
          <nav className="hidden flex-1 gap-1 md:flex">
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
          <button type="button" className="btn btn-sm md:hidden" aria-expanded={open} onClick={() => setOpen((o) => !o)}>
            메뉴
          </button>
        </div>
        {open ? (
          <nav className="container-ml flex flex-col pb-2 md:hidden">
            {nav.map((n) => (
              <NavLink key={n.to} to={n.to} end={n.to === '/'} onClick={() => setOpen(false)} className={({ isActive }) => cn('py-2 text-sm', isActive ? 'font-medium' : 'text-[var(--fg-muted)]')}>
                {n.label}
              </NavLink>
            ))}
          </nav>
        ) : null}
      </header>
      <main className="container-ml flex-1 py-6">{children}</main>
      <footer className="border-t border-[var(--border)]">
        <div className="container-ml space-y-2 py-4 text-xs text-[var(--fg-faint)]">
          {footer}
          <p>기록은 이 브라우저에 저장됩니다. 로그인하면 서버와 자동으로 맞추고, 로그인하지 않아도 파일로 내보내 백업할 수 있습니다.</p>
          <div className="flex flex-wrap items-center gap-2">
            <button type="button" className="btn btn-sm" onClick={download}>
              기록 내보내기
            </button>
            <label className="btn btn-sm cursor-pointer">
              기록 가져오기
              <input type="file" accept="application/json,.json" className="hidden" onChange={(e) => void upload(e.currentTarget)} />
            </label>
            <span role="status" aria-live="polite">{msg}</span>
          </div>
          <p>
            개인 학습용 비영리 프로젝트입니다. <a className="link" href="https://github.com/pauly-archive/travel-lab">소스 코드</a>
          </p>
        </div>
      </footer>
    </div>
  );
}
