import type { KeyboardEvent, ReactNode } from 'react';
import { Link } from 'react-router-dom';

export function cn(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(' ');
}

export function PageHeader({ title, desc, actions }: { title: string; desc?: ReactNode; actions?: ReactNode }) {
  return (
    <header className="mb-5 flex flex-wrap items-end justify-between gap-3">
      <div className="min-w-0">
        <h1 className="page-title">{title}</h1>
        {desc ? <p className="page-desc max-w-3xl">{desc}</p> : null}
      </div>
      {actions ? <div className="flex flex-wrap gap-2">{actions}</div> : null}
    </header>
  );
}

export function Section({ title, children, aside, id }: { title?: string; children: ReactNode; aside?: ReactNode; id?: string }) {
  return (
    <section id={id} className="mt-6 first:mt-0">
      {title || aside ? (
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          {title ? <h2 className="h2">{title}</h2> : <span />}
          {aside}
        </div>
      ) : null}
      {children}
    </section>
  );
}

export function Segmented<T extends string | number>({
  value,
  options,
  onChange,
  label,
  size = 'md',
}: {
  value: T;
  options: { value: T; label: ReactNode; title?: string; disabled?: boolean }[];
  onChange: (v: T) => void;
  label?: string;
  size?: 'sm' | 'md';
}) {
  // 라디오 묶음 규칙: Tab 으로는 고른 칸 하나에만 들어가고 방향키와 Home, End 로 옮기며 고릅니다
  const enabled = options.filter((o) => !o.disabled);
  const focusValue = enabled.some((o) => o.value === value) ? value : enabled[0]?.value;
  const move = (e: KeyboardEvent<HTMLButtonElement>, from: T) => {
    const i = enabled.findIndex((o) => o.value === from);
    const next = { ArrowRight: i + 1, ArrowDown: i + 1, ArrowLeft: i - 1, ArrowUp: i - 1, Home: 0, End: enabled.length - 1 }[e.key];
    if (next === undefined || !enabled.length) return;
    e.preventDefault();
    const target = enabled[(next + enabled.length) % enabled.length];
    onChange(target.value);
    const buttons = e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button[role="radio"]');
    buttons?.[options.indexOf(target)]?.focus();
  };
  return (
    <div role="radiogroup" aria-label={label} className="inline-flex flex-wrap gap-1">
      {options.map((o) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={o.value === value}
          tabIndex={o.value === focusValue ? 0 : -1}
          title={o.title}
          disabled={o.disabled}
          className={cn('chip', size === 'sm' && 'min-h-7 px-1.5 text-xs', o.disabled && 'opacity-40')}
          onClick={() => onChange(o.value)}
          onKeyDown={(e) => move(e, o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Field({ label, children, className, group }: { label: string; children: ReactNode; className?: string; group?: boolean }) {
  // 입력 칸 하나면 label 로 감싸 이름을 연결하고, 버튼 묶음이면 group 으로 이름을 붙입니다
  if (group)
    return (
      <div className={className} role="group" aria-label={label}>
        <span className="label">{label}</span>
        {children}
      </div>
    );
  return (
    <label className={className ? `block ${className}` : 'block'}>
      <span className="label">{label}</span>
      {children}
    </label>
  );
}

/** 상세 설명은 필요할 때 펼쳐 보도록 */
export function More({ summary = '자세히', children, open }: { summary?: string; children: ReactNode; open?: boolean }) {
  return (
    <details className="more mt-3" open={open}>
      <summary>{summary}</summary>
      <div className="mt-2 text-sm leading-6">{children}</div>
    </details>
  );
}

export function Note({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'warn' }) {
  return (
    <div
      className={cn(
        'my-3 border-l-2 py-1 pl-3 text-sm leading-6',
        tone === 'warn' ? 'border-[var(--role-seventh)]' : 'border-[var(--accent)]',
      )}
    >
      {children}
    </div>
  );
}

export function Planned({ title, items, phase }: { title: string; items?: string[]; phase?: string }) {
  return (
    <div className="panel p-4">
      <p className="text-sm font-medium">{title}: 개발 예정</p>
      {phase ? <p className="faint mt-1 text-xs">{phase}</p> : null}
      {items && items.length ? (
        <ul className="muted mt-2 list-disc pl-5 text-sm">
          {items.map((i) => (
            <li key={i}>{i}</li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

export function KV({ rows }: { rows: [ReactNode, ReactNode][] }) {
  return (
    <dl className="grid grid-cols-[max-content_1fr] gap-x-4 gap-y-1 text-sm">
      {rows.map(([k, v], i) => (
        <div key={i} className="contents">
          <dt className="muted">{k}</dt>
          <dd className="min-w-0">{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function TextLink({ to, children }: { to: string; children: ReactNode }) {
  if (/^https?:/.test(to))
    return (
      <a href={to} target="_blank" rel="noreferrer noopener" className="link">
        {children}
      </a>
    );
  return (
    <Link to={to} className="link">
      {children}
    </Link>
  );
}

/** 탭 목록. 탭 내용은 tabPanelProps 를 붙인 요소에 둡니다. 방향키와 Home, End 로 탭을 옮깁니다 */
export function Tabs<T extends string>({
  value,
  tabs,
  onChange,
  id = 'tabs',
  label,
}: {
  value: T;
  tabs: { value: T; label: string }[];
  onChange: (v: T) => void;
  id?: string;
  label?: string;
}) {
  const move = (e: KeyboardEvent<HTMLButtonElement>, i: number) => {
    const next = { ArrowRight: i + 1, ArrowLeft: i - 1, Home: 0, End: tabs.length - 1 }[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const target = tabs[(next + tabs.length) % tabs.length];
    onChange(target.value);
    document.getElementById(`${id}-tab-${target.value}`)?.focus();
  };
  return (
    <div role="tablist" aria-label={label} className="mb-4 flex flex-wrap gap-x-1 border-b border-[var(--border)]">
      {tabs.map((t, i) => (
        <button
          key={t.value}
          id={`${id}-tab-${t.value}`}
          role="tab"
          type="button"
          aria-selected={t.value === value}
          aria-controls={`${id}-panel`}
          tabIndex={t.value === value ? 0 : -1}
          onClick={() => onChange(t.value)}
          onKeyDown={(e) => move(e, i)}
          className={cn(
            '-mb-px border-b-2 px-3 py-2 text-sm whitespace-nowrap',
            t.value === value
              ? 'border-[var(--accent)] font-medium text-[var(--fg)]'
              : 'border-transparent text-[var(--fg-muted)] hover:text-[var(--fg)]',
          )}
        >
          {t.label}
        </button>
      ))}
    </div>
  );
}

/** Tabs 와 짝을 이루는 탭 내용 영역의 속성 */
export const tabPanelProps = (id: string, value: string) => ({ role: 'tabpanel', id: `${id}-panel`, 'aria-labelledby': `${id}-tab-${value}` }) as const;

export type TagTone = 'sage' | 'sand' | 'sky' | 'clay' | 'lilac' | 'stone';

/** 둥근 태그. 분류, 난이도, 관련 항목처럼 짧은 낱말에 쓴다. */
export function Tag({ tone = 'stone', children, to }: { tone?: TagTone; children: ReactNode; to?: string }) {
  const cls = `tag tag-${tone}`;
  return to ? (
    <Link to={to} className={cls}>
      {children}
    </Link>
  ) : (
    <span className={cls}>{children}</span>
  );
}

export function TagList({ children }: { children: ReactNode }) {
  return <div className="flex flex-wrap gap-1.5">{children}</div>;
}
