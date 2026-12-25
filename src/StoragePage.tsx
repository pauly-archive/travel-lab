import { useEffect, useState } from 'react';
import { BackupButtons } from './BackupButtons';
import { formatBytes, minutesLeft, STATUS_KIND_NAMES, STORAGE_LIMIT_BYTES, storageUsage, totalBytes, type StatusEvent, type UsageRow } from './common';
import { statusLog } from './statusLog';
import { APP, onLocalChange, onReplaced } from './store';
import { syncNow, tokenExpiry, useCloud, type CloudStatus } from './sync';
import { KV, PageHeader, Section, Tag, TextLink } from './ui';

const SYNC_TEXT: Record<CloudStatus, string> = {
  off: '로그인하지 않았습니다. 기록은 이 브라우저에만 있습니다.',
  reconnect: '로그인이 풀렸습니다. 로그인 화면에서 다시 연결해 주세요.',
  syncing: '동기화 중입니다.',
  pending: '이 브라우저에 저장했습니다. 서버 동기화를 기다립니다.',
  synced: '동기화되어 있습니다.',
  error: '동기화하지 못했습니다.',
  conflict: '기록 충돌을 확인해 주세요. 로그인 화면에서 쓸 기록을 고릅니다.',
};

function readUsage(): UsageRow[] | null {
  try {
    return storageUsage(localStorage);
  } catch {
    return null;
  }
}

/** 저장 상태: 브라우저 저장 공간, 동기화, 최근 문제, 기록 파일을 한곳에서 봅니다 */
export function StoragePage() {
  const [, setTick] = useState(0);
  // 기록이 바뀌거나 다른 탭이 바꾸면 다시 셉니다. 로그인 남은 시간은 30초마다 다시 셉니다
  useEffect(() => {
    const bump = () => setTick((n) => n + 1);
    const offReplaced = onReplaced(bump);
    const offChange = onLocalChange(bump);
    const off = statusLog.subscribe(bump);
    window.addEventListener('storage', bump);
    const timer = setInterval(bump, 30_000);
    return () => {
      offReplaced();
      offChange();
      off();
      window.removeEventListener('storage', bump);
      clearInterval(timer);
    };
  }, []);
  return (
    <div className="max-w-3xl">
      <PageHeader title="저장 상태" desc="이 브라우저에 저장된 기록과 동기화 상태와 최근 문제를 한곳에서 봅니다." />
      <UsageSection rows={readUsage()} />
      <SyncSection />
      <ProblemsSection events={statusLog.list()} />
      <Section title="기록 파일">
        <p className="muted mb-2 text-sm">지금 보고 있는 저장 공간의 기록을 pauly-archive 공통 백업 형식 파일로 내보내거나 가져옵니다. 가져오기 전 기록은 충돌 사본으로 남깁니다.</p>
        <BackupButtons withConflict />
      </Section>
    </div>
  );
}

function UsageSection({ rows }: { rows: UsageRow[] | null }) {
  if (!rows)
    return (
      <Section title="브라우저 저장 공간">
        <p className="muted text-sm">이 브라우저의 저장 공간을 읽지 못했습니다. 사생활 보호 설정이 저장을 막고 있을 수 있습니다.</p>
      </Section>
    );
  const total = totalBytes(rows);
  const pct = (total / STORAGE_LIMIT_BYTES) * 100;
  return (
    <Section title="브라우저 저장 공간">
      <p className="muted mb-2 text-sm">같은 주소의 앱들이 브라우저 저장 공간을 함께 씁니다. 보통 주소마다 약 5 MiB 입니다. 정확한 한도는 브라우저마다 다릅니다.</p>
      <table className="table-ml max-w-xl">
        <caption className="sr-only">pauly-archive.github.io 의 앱별 브라우저 저장 공간 사용량</caption>
        <thead>
          <tr>
            <th scope="col">앱</th>
            <th scope="col" className="text-right">키 수</th>
            <th scope="col" className="text-right">크기</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.app} className={r.app === APP ? 'bg-[var(--accent-soft)] font-medium' : undefined}>
              <td>
                {r.app}
                {r.app === APP ? ' (이 앱)' : ''}
              </td>
              <td className="text-right tabular-nums">{r.keys}</td>
              <td className="text-right tabular-nums">{formatBytes(r.bytes)}</td>
            </tr>
          ))}
        </tbody>
        <tfoot>
          <tr className="font-medium">
            <td>합계</td>
            <td className="text-right tabular-nums">{rows.reduce((s, r) => s + r.keys, 0)}</td>
            <td className="text-right tabular-nums">{formatBytes(total)}</td>
          </tr>
        </tfoot>
      </table>
      <p className="mt-2 text-sm">약 5 MiB 가운데 {total > 0 && pct < 0.1 ? '0.1% 미만' : `${pct.toFixed(1)}%`}를 씁니다.</p>
      <p className="faint mt-1 text-xs">다른 앱의 기록은 여기서 보기만 하고 지우지 않습니다. 크기는 글자 하나를 2바이트로 센 어림값입니다.</p>
    </Section>
  );
}

function SyncSection() {
  const cloud = useCloud();
  const left = minutesLeft(tokenExpiry());
  const loggedIn = cloud.enabled && left !== null;
  return (
    <Section title="동기화">
      <KV
        rows={[
          ['상태', cloud.enabled ? SYNC_TEXT[cloud.status] : SYNC_TEXT.off],
          ['연결된 계정', cloud.enabled ? cloud.email || '이메일을 읽지 못했습니다' : '없음'],
          ['마지막 동기화', cloud.lastSyncedAt ? new Date(cloud.lastSyncedAt).toLocaleString('ko-KR') : '아직 없음'],
          ['로그인 남은 시간', loggedIn ? `약 ${left}분` : cloud.enabled ? '로그인이 풀렸습니다' : '로그인하지 않았습니다'],
        ]}
      />
      {cloud.error ? <p className="mt-2 text-sm text-[var(--bad)]">{cloud.error}</p> : null}
      <div className="mt-3 flex flex-wrap items-center gap-2">
        {loggedIn ? (
          <button type="button" className="btn btn-sm" disabled={cloud.status === 'syncing'} onClick={() => void syncNow()}>
            지금 동기화
          </button>
        ) : null}
        <span className="text-sm">
          로그인과 로그아웃과 충돌 선택은 <TextLink to="/login">로그인 화면</TextLink>에서 합니다.
        </span>
      </div>
      <p className="faint mt-1 text-xs">로그인은 그 탭에서 로그인하고 1시간까지 유지됩니다. 탭을 닫거나 1시간이 지나면 다시 연결해야 합니다.</p>
    </Section>
  );
}

function ProblemsSection({ events }: { events: StatusEvent[] }) {
  return (
    <Section
      title="최근 문제"
      aside={
        <button type="button" className="btn btn-sm" disabled={!events.length} onClick={() => statusLog.clear()}>
          비우기
        </button>
      }
    >
      <p className="faint mb-2 text-xs">저장 공간 부족, 동기화 오류, 충돌, 로그인 만료나 거절, 가져오기 실패를 이 기기에만 최근 20개까지 남깁니다. 서버에 올리지 않습니다.</p>
      {events.length ? (
        <ul className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
          {events.map((e, i) => (
            <li key={`${e.at}:${i}`} className="flex flex-wrap items-start gap-2 py-2 text-sm">
              <span className="faint w-full shrink-0 text-xs whitespace-nowrap tabular-nums sm:w-44">{new Date(e.at).toLocaleString('ko-KR')}</span>
              <Tag>{STATUS_KIND_NAMES[e.kind]}</Tag>
              <span className="min-w-0 flex-1">{e.message}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="faint text-sm">최근 문제가 없습니다.</p>
      )}
    </Section>
  );
}
