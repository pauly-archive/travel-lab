import { useEffect, useRef, useState } from 'react';
import { KV, Note, PageHeader, Section } from './ui';
import { API_BASE, deleteAccount, getToken, loadMeta, pull, push, renderGoogleButton, restore, saveMeta, setToken, signOut, snapshot, tokenExp, type SyncResult } from './sync';

const REASON: Record<Exclude<SyncResult, { ok: true }>['reason'], string> = {
  auth: '로그인이 만료되었습니다. 다시 로그인해 주세요.',
  conflict: '다른 기기에서 먼저 바뀐 기록이 서버에 있습니다. 받기로 서버 기록을 가져오거나, 이 브라우저 기록으로 덮어쓰기를 골라 주세요.',
  empty: '서버에 저장된 기록이 아직 없습니다. 먼저 올리기를 눌러 주세요.',
  network: '서버에 연결하지 못했습니다. 이 브라우저의 기록은 그대로 남아 있습니다. 잠시 뒤 다시 시도해 주세요.',
  server: '서버에서 오류가 났습니다. 이 브라우저의 기록은 그대로 남아 있습니다.',
};

const fmt = (iso: string | null) => (iso ? new Date(iso).toLocaleString('ko-KR') : '없음');

export function SyncPage() {
  const [token, setTok] = useState<string | null>(() => getToken());
  const [meta, setMeta] = useState(loadMeta);
  const [msg, setMsg] = useState<{ text: string; warn?: boolean } | null>(null);
  const [conflict, setConflict] = useState(false);
  const [busy, setBusy] = useState(false);
  const btn = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (token || !btn.current) return;
    renderGoogleButton(btn.current, (t) => {
      setToken(t);
      setTok(t);
      setMsg(null);
    }).catch(() => setMsg({ text: 'Google 로그인 버튼을 불러오지 못했습니다. 브라우저의 추적 차단 설정을 확인해 주세요.', warn: true }));
  }, [token]);

  const fail = (r: Exclude<SyncResult, { ok: true }>) => {
    if (r.reason === 'auth') {
      signOut();
      setTok(null);
    }
    setConflict(r.reason === 'conflict');
    setMsg({ text: REASON[r.reason], warn: true });
  };

  const upload = async (force = false) => {
    if (!token) return;
    if (force && !confirm('서버의 기록을 이 브라우저 기록으로 덮어씁니다. 계속할까요?')) return;
    setBusy(true);
    const r = await push(token, snapshot(), meta.version, force);
    setBusy(false);
    if (!r.ok) return fail(r);
    const m = { version: r.version, syncedAt: new Date().toISOString() };
    saveMeta(m);
    setMeta(m);
    setConflict(false);
    setMsg({ text: '서버에 올렸습니다.' });
  };

  const download = async () => {
    if (!token) return;
    setBusy(true);
    const r = await pull(token);
    setBusy(false);
    if (!r.ok) return fail(r);
    if (!confirm('이 브라우저의 기록을 서버 기록으로 바꿉니다. 계속할까요?')) return;
    restore(r.data ?? {});
    saveMeta({ version: r.version, syncedAt: new Date().toISOString() });
    setMsg({ text: '서버 기록을 받았습니다. 화면을 새로 고칩니다.' });
    setTimeout(() => location.reload(), 600);
  };

  const removeAccount = async () => {
    if (!token) return;
    if (!confirm('서버에서 내 계정과 모든 프로젝트의 기록을 지웁니다. 이 브라우저의 기록은 남습니다. 계속할까요?')) return;
    setBusy(true);
    const ok = await deleteAccount(token);
    setBusy(false);
    if (!ok) return setMsg({ text: '계정을 지우지 못했습니다. 잠시 뒤 다시 시도해 주세요.', warn: true });
    saveMeta({ version: null, syncedAt: null });
    setMeta({ version: null, syncedAt: null });
    signOut();
    setTok(null);
    setMsg({ text: '서버에서 계정과 기록을 지웠습니다.' });
  };

  const exp = token ? tokenExp(token) : null;

  return (
    <>
      <PageHeader title="동기화" desc="로그인하면 이 브라우저의 기록을 서버에 올리고 다른 기기에서 받을 수 있습니다. 로그인하지 않아도 모든 기능은 그대로 쓸 수 있습니다." />
      {!token ? (
        <Section title="로그인">
          <div ref={btn} />
          <p className="faint mt-2 text-xs">Google 계정으로 로그인합니다. 서버는 Google 이 주는 사용자 고유 번호만 저장하고 이메일과 이름은 저장하지 않습니다.</p>
        </Section>
      ) : (
        <Section
          title="내 기록"
          aside={
            <button
              type="button"
              className="btn btn-sm"
              onClick={() => {
                signOut();
                setTok(null);
              }}
            >
              로그아웃
            </button>
          }
        >
          <KV
            rows={[
              ['마지막 동기화', fmt(meta.syncedAt)],
              ['서버 버전', meta.version ?? '없음'],
              ['로그인 만료', exp ? new Date(exp * 1000).toLocaleTimeString('ko-KR') : '알 수 없음'],
            ]}
          />
          <div className="mt-3 flex flex-wrap gap-2">
            <button type="button" className="btn btn-primary" disabled={busy} onClick={() => void upload()}>
              올리기
            </button>
            <button type="button" className="btn" disabled={busy} onClick={() => void download()}>
              받기
            </button>
            {conflict ? (
              <button type="button" className="btn" disabled={busy} onClick={() => void upload(true)}>
                덮어쓰기
              </button>
            ) : null}
          </div>
        </Section>
      )}
      {msg ? <Note tone={msg.warn ? 'warn' : 'info'}>{msg.text}</Note> : null}
      <Section title="저장 위치와 삭제">
        <ul className="muted list-disc space-y-1 pl-5 text-sm">
          <li>로그인하지 않으면 기록은 이 브라우저에만 있습니다.</li>
          <li>올리기를 누르면 이 앱의 기록이 pauly-archive 공통 서버에 저장됩니다. 서버는 Cloudflare 에서 돌아갑니다.</li>
          <li>자동으로 올리거나 받지 않습니다. 올리기와 받기를 누를 때만 서버와 주고받습니다.</li>
          <li>서버가 멈춰도 이 브라우저의 기록과 화면은 그대로 동작합니다.</li>
        </ul>
        <button type="button" className="btn btn-sm mt-3" disabled={!token || busy} onClick={() => void removeAccount()}>
          서버에서 내 계정 지우기
        </button>
        <p className="faint mt-1 text-xs">로그인해야 누를 수 있습니다. 서버 주소: {API_BASE}</p>
      </Section>
    </>
  );
}
