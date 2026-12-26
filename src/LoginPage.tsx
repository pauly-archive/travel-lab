import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Note, PageHeader, Section, Segmented, TextLink } from './ui';
import { checkEmail, checkPassword, PASSWORD_MIN } from './policy';
import { API_BASE, connect, disconnect, renderGoogleButton, syncNow, useCloud, withdraw, guestRecords, importGuest, resolveConflict, conflictBackup } from './sync';
import { conflictFile, downloadText } from './backup';

/** Music Lab 의 로그인 화면과 같은 구성: 구글 계정, 이메일 계정, 회원 탈퇴 */
export function LoginPage() {
  return (
    <div className="max-w-xl">
      <PageHeader title="로그인" desc="로그인하면 기록을 다른 기기에서도 이어서 볼 수 있습니다. 로그인하지 않아도 모든 기능을 쓸 수 있습니다." />
      <p className="muted mb-4 text-sm">
        저장 공간 사용량과 로그인 남은 시간과 최근 문제는 <TextLink to="/storage">저장 상태</TextLink> 화면에서 봅니다.
      </p>
      <GoogleBox />
      <EmailBox />
      <WithdrawSection />
    </div>
  );
}

const STATUS: Record<string, string> = {
  syncing: '동기화 중입니다.',
  pending: '이 브라우저에 저장했습니다. 서버 동기화를 기다립니다.',
  synced: '동기화되어 있습니다. 기록이 바뀌면 몇 초 뒤 자동으로 올립니다.',
  reconnect: '로그인이 풀렸습니다. 아래 버튼으로 다시 연결해 주세요.',
  error: '동기화하지 못했습니다.',
  conflict: '기록 충돌을 확인해 주세요.',
};

function GoogleBox() {
  const { enabled, email, name, status, error, lastSyncedAt } = useCloud();
  const btn = useRef<HTMLDivElement>(null);
  const [loadErr, setLoadErr] = useState('');
  const needButton = !enabled || status === 'reconnect';

  useEffect(() => {
    if (!needButton || !btn.current) return;
    renderGoogleButton(btn.current, (t) => void connect(t), email || undefined).catch((e: unknown) =>
      setLoadErr(e instanceof Error ? e.message : '구글 로그인 도구를 불러오지 못했습니다.'),
    );
  }, [needButton, email]);

  return (
    <Section title="구글 계정">
      {enabled ? (
        <>
          <p className="text-sm">
            {name ? `${name}, ` : ''}
            {email} 계정으로 연결되어 있습니다.
          </p>
          <p className="faint mt-1 text-xs" role="status" aria-live="polite">
            {STATUS[status] ?? ''} {lastSyncedAt ? `마지막 동기화 ${new Date(lastSyncedAt).toLocaleString('ko-KR')}` : ''}
          </p>
          <p className="faint mt-1 text-xs">로그인은 이 탭에서만 유지됩니다. 로그인하고 1시간이 지나거나 탭을 닫으면 풀리고, 자동으로 다시 로그인하지 않습니다. 기록은 이 브라우저에 그대로 남습니다.</p>
          <div className="mt-3 flex gap-2">
            <button type="button" className="btn btn-sm" disabled={status === 'syncing' || status === 'reconnect'} onClick={() => void syncNow()}>
              지금 동기화
            </button>
            <button type="button" className="btn btn-sm" onClick={disconnect}>
              로그아웃
            </button>
          </div>
        </>
      ) : null}
      {enabled && status === 'conflict' ? (
        <div className="mt-3 space-y-2">
          <Note tone="warn">두 기기의 변경이 겹쳤습니다. 선택하기 전까지 어느 쪽도 자동으로 덮어쓰지 않습니다. 선택하지 않은 기록은 이 브라우저에 백업합니다.</Note>
          <div className="flex flex-wrap gap-2">
            <button type="button" className="btn" onClick={() => { if (window.confirm('서버 기록으로 바꿀까요?')) void resolveConflict('server'); }}>서버 기록 사용</button>
            <button type="button" className="btn" onClick={() => { if (window.confirm('이 기기의 기록을 서버에 올릴까요?')) void resolveConflict('local'); }}>이 기기 기록 사용</button>
          </div>
        </div>
      ) : null}
      {enabled && Object.keys(guestRecords()).length > 0 ? (
        <div className="mt-3">
          <p className="faint text-xs">비로그인 기록은 다른 계정으로 자동 전송하지 않습니다. 내 기록이 맞으면 가져올 수 있습니다.</p>
          <button type="button" className="btn btn-sm mt-1" disabled={status === 'syncing' || status === 'reconnect'} onClick={() => { if (window.confirm('이 브라우저의 비로그인 기록을 현재 계정으로 복사할까요?')) void importGuest(); }}>비로그인 기록 가져오기</button>
        </div>
      ) : null}
      {enabled && conflictBackup() ? (
        <button type="button" className="btn btn-sm mt-2" onClick={() => {
          const file = conflictFile();
          if (file) downloadText(file);
        }}>충돌 사본 내려받기</button>
      ) : null}
      {needButton ? <div ref={btn} className={enabled ? 'mt-3' : ''} /> : null}
      {!enabled ? (
        <p className="faint mt-2 text-xs">
          기록은 pauly-archive 공통 서버에 저장됩니다. 서버는 구글이 주는 사용자 고유 번호만 저장하고 이메일과 이름은 저장하지 않습니다. 이메일과 이름은 이 브라우저 화면에 보여 주는 데에만 씁니다.
        </p>
      ) : null}
      {error ? <p className="mt-2 text-sm text-[var(--bad)]" role="alert">{error}</p> : null}
      {loadErr ? <p className="mt-2 text-sm text-[var(--bad)]">{loadErr}</p> : null}
    </Section>
  );
}

type Mode = 'login' | 'signup';

/** Music Lab 과 같은 이메일 가입 양식. 이메일 계정 서버가 아직 없어 입력 규칙 확인까지만 됩니다 */
function EmailBox() {
  const [mode, setMode] = useState<Mode>('login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [password2, setPassword2] = useState('');
  const emailCheck = email ? checkEmail(email) : null;
  const pwCheck = mode === 'signup' && password ? checkPassword(password, emailCheck?.ok ? emailCheck.email : '') : null;
  const mismatch = mode === 'signup' && password2.length > 0 && password !== password2;
  const submit = (e: FormEvent) => e.preventDefault();

  return (
    <Section title="이메일 계정">
      <div className="mb-3">
        <Segmented
          label="이메일 계정"
          value={mode}
          onChange={setMode}
          options={[
            { value: 'login', label: '로그인' },
            { value: 'signup', label: '회원가입' },
          ]}
        />
      </div>
      <div className="mb-3">
        <Note tone="warn">이메일 계정 서버는 아직 연결되지 않았습니다. 지금은 입력 규칙만 확인할 수 있고, 로그인은 구글 계정으로 해 주세요.</Note>
      </div>
      <form onSubmit={submit} className="space-y-3" noValidate>
        <label className="block">
          <span className="label">이메일</span>
          <input type="email" className="input" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={emailCheck ? !emailCheck.ok : undefined} />
          {emailCheck && !emailCheck.ok ? <span className="mt-1 block text-xs text-[var(--bad)]">{emailCheck.reason}</span> : null}
          {mode === 'signup' && !email ? (
            <span className="faint mt-1 block text-xs">스팸 가입을 막기 위해 Gmail, 네이버, 카카오, 다음, 네이트, iCloud, Outlook, Yahoo, Proton 메일만 받습니다.</span>
          ) : null}
        </label>
        <label className="block">
          <span className="label">비밀번호</span>
          <input
            type="password"
            className="input"
            autoComplete={mode === 'signup' ? 'new-password' : 'current-password'}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
          />
          {pwCheck && !pwCheck.ok ? <span className="mt-1 block text-xs text-[var(--bad)]">{pwCheck.reason}</span> : null}
          {mode === 'signup' && !password ? (
            <span className="faint mt-1 block text-xs">{PASSWORD_MIN}자 이상으로 정해 주세요. 기억하기 쉬운 긴 문장이 짧고 복잡한 비밀번호보다 안전합니다.</span>
          ) : null}
        </label>
        {mode === 'signup' ? (
          <label className="block">
            <span className="label">비밀번호 확인</span>
            <input type="password" className="input" autoComplete="new-password" value={password2} onChange={(e) => setPassword2(e.target.value)} />
            {mismatch ? <span className="mt-1 block text-xs text-[var(--bad)]">비밀번호가 서로 다릅니다.</span> : null}
          </label>
        ) : null}
        <button type="submit" className="btn btn-primary" disabled>
          {mode === 'signup' ? '가입하기' : '로그인'}
        </button>
      </form>
    </Section>
  );
}

function WithdrawSection() {
  const { enabled, email } = useCloud();
  const [clearLocal, setClearLocal] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  if (!enabled) return null;

  const run = async () => {
    if (!window.confirm(`${email} 구글 연결을 탈퇴할까요? 서버에 저장된 이 계정의 모든 프로젝트 기록을 지웁니다.`)) return;
    setBusy(true);
    setError('');
    try {
      await withdraw({ clearLocal });
    } catch (e) {
      setError(e instanceof Error ? e.message : '탈퇴하지 못했습니다. 잠시 뒤 다시 해 주세요.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title="회원 탈퇴">
      <div id="withdraw" className="space-y-2">
        <p className="muted text-sm">탈퇴하면 서버가 보관하던 기록을 지우고 로그인 연결을 끊습니다. 지운 기록은 되살릴 수 없습니다.</p>
        <p className="faint text-xs">구글 계정 자체는 지워지지 않습니다. pauly-archive 공통 서버의 계정과 art-lab, cooking-lab, travel-lab 기록이 함께 지워집니다.</p>
        <label className="flex items-center gap-2 text-sm">
          <input type="checkbox" checked={clearLocal} onChange={(e) => setClearLocal(e.target.checked)} />이 브라우저의 기록도 지우기
        </label>
        <button type="button" className="btn" disabled={busy} onClick={() => void run()}>
          {busy ? '처리 중' : '구글 연결 탈퇴'}
        </button>
        {error ? <p className="text-sm text-[var(--bad)]" role="alert">{error}</p> : null}
        <p className="faint text-xs">서버 주소: {API_BASE}</p>
      </div>
    </Section>
  );
}
