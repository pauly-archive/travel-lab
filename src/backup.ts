/**
 * 기록 파일 내보내기와 가져오기 (pauly-archive 공통 백업 형식)
 *
 * 파일 모양: { format: 'pauly-archive-backup', version: 1, app: 'travel-lab', kind, exportedAt, data }
 * - data 는 동기화가 서버에 올리는 것과 같은 기록입니다. 테마와 연결 정보 같은 기기 전용 값은 넣지 않습니다.
 * - 지금 보고 있는 저장 공간(로그인한 계정 공간 또는 로그인 전 공간)만 내보냅니다.
 * - 예전 내보내기 파일 { app: 'travel-lab', exportedAt, data } 와 예전 충돌 백업 sync-backup.json 도 계속 읽습니다.
 */
import { backupFileName, backupText, makeBackup, parseBackup } from './common';
import { APP, isObj, isReserved, markChanged, records, replaceLocal } from './store';
import { conflictBackup, LOCAL_ONLY, preserve } from './sync';
import { isTrip } from './trips';
import { statusLog } from './statusLog';

export interface BackupDownload {
  name: string;
  text: string;
}

/** 이 앱이 저장하는 기록 키와 항목 검사. 목록은 항목마다 검사해 틀린 항목만 버립니다 */
const ITEM_CHECKS: Record<string, (x: unknown) => boolean> = { trips: isTrip };

/** 예전 내보내기와 예전 충돌 백업 모양을 공통 data 로 바꿉니다 */
const legacyData = (raw: Record<string, unknown>) => (raw.app === APP && isObj(raw.data) ? raw.data : null);

export function exportAll(now = new Date()): string {
  return backupText(makeBackup(APP, records(), 'export', now));
}

export function exportFile(now = new Date()): BackupDownload {
  return { name: backupFileName(APP, 'export', now), text: exportAll(now) };
}

/** 기기 전용 키는 조용히 건너뛰고, 모르는 키와 모양이 틀린 항목은 버린 수로 셉니다 */
export function checkRecords(data: Record<string, unknown>): { data: Record<string, unknown>; dropped: number } {
  const out: Record<string, unknown> = {};
  let dropped = 0;
  for (const [key, value] of Object.entries(data)) {
    if (isReserved(key) || LOCAL_ONLY.has(key)) continue;
    const check = ITEM_CHECKS[key];
    if (!check || !Array.isArray(value)) {
      dropped += 1;
      continue;
    }
    const kept = value.filter(check);
    dropped += value.length - kept.length;
    out[key] = kept;
  }
  return { data: out, dropped };
}

export type ReadResult =
  | { ok: true; data: Record<string, unknown>; dropped: number; legacy: boolean; exportedAt: string | null }
  | { ok: false; error: string };

export function readBackup(text: string): ReadResult {
  const parsed = parseBackup(text, APP, legacyData);
  if (!parsed.ok) {
    // 예전 형식의 다른 앱 파일도 어느 앱 파일인지 알려 줍니다
    try {
      const raw = JSON.parse(text) as unknown;
      if (isObj(raw) && raw.format === undefined && typeof raw.app === 'string' && raw.app !== APP) return { ok: false, error: `다른 앱의 백업 파일입니다. (${raw.app})` };
    } catch {
      // 깨진 JSON 은 parseBackup 의 안내를 그대로 씁니다
    }
    return parsed;
  }
  const { data, dropped } = checkRecords(parsed.data);
  if (!Object.keys(data).length) return { ok: false, error: dropped ? `가져올 수 있는 기록이 없습니다. 모양이 맞지 않는 항목 ${dropped}개를 버렸습니다.` : '백업 파일에 기록이 없습니다.' };
  return { ok: true, data, dropped, legacy: parsed.legacy, exportedAt: parsed.exportedAt };
}

const tripCount = (data: Record<string, unknown>) => (Array.isArray(data.trips) ? data.trips.length : 0);

export function importQuestion(r: Extract<ReadResult, { ok: true }>): string {
  const hasCurrent = Object.keys(records()).length > 0;
  const lines = [
    `파일의 여행 ${tripCount(r.data)}개를 가져옵니다.${r.legacy ? ' 예전 형식 파일입니다.' : ''}${r.dropped ? ` 모양이 맞지 않는 항목 ${r.dropped}개는 버립니다.` : ''}`,
    hasCurrent
      ? '같은 항목은 파일 내용으로 바뀝니다. 지금 여행 목록은 파일의 여행 목록으로 바뀌고, 지금 기록은 충돌 사본으로 남깁니다.'
      : '지금 이 저장 공간에는 기록이 없어 사본을 만들지 않습니다.',
  ];
  if (hasCurrent && conflictBackup()) lines.push('이미 있는 충돌 사본은 새 사본으로 바뀝니다. 먼저 내려받으려면 취소해 주세요.');
  lines.push('가져올까요?');
  return lines.join('\n');
}

/**
 * 지금 기록을 충돌 사본으로 남긴 뒤 파일 기록을 키 단위로 합칩니다. 같은 키는 파일이 이기고 나머지 키는 그대로 둡니다.
 * 사본을 남기지 못하면 아무것도 바꾸지 않고 오류를 던집니다. 지금 기록이 비어 있으면 앞 사본을 지우지 않도록 새 사본을 만들지 않습니다.
 */
export function applyBackup(data: Record<string, unknown>) {
  const current = records();
  if (Object.keys(current).length) preserve(current);
  replaceLocal({ ...current, ...data }, LOCAL_ONLY);
  markChanged('import');
}

export type ImportOutcome = { ok: true; message: string; trips: number; dropped: number } | { ok: false; message: string; reason: 'invalid' | 'cancelled' | 'storage' };

/** 파일 글을 읽어 확인을 받은 뒤 가져옵니다. 로그인 중이면 평소 자동 동기화가 서버에 올립니다 */
export function importAll(text: string, ask: (question: string) => boolean = (q) => window.confirm(q)): ImportOutcome {
  const r = readBackup(text);
  if (!r.ok) {
    statusLog.add('import', r.error);
    return { ok: false, message: r.error, reason: 'invalid' };
  }
  if (!ask(importQuestion(r))) return { ok: false, message: '가져오기를 취소했습니다. 기록은 그대로입니다.', reason: 'cancelled' };
  try {
    applyBackup(r.data);
  } catch {
    const message = '브라우저 저장 공간이 부족해 가져오지 못했습니다. 지금 기록은 그대로입니다.';
    statusLog.add('storage', message);
    return { ok: false, message, reason: 'storage' };
  }
  const trips = tripCount(r.data);
  return { ok: true, trips, dropped: r.dropped, message: `여행 ${trips}개를 가져왔습니다.${r.dropped ? ` 모양이 맞지 않는 항목 ${r.dropped}개는 버렸습니다.` : ''}` };
}

/** 남겨 둔 충돌 사본을 공통 형식 파일로 돌려줍니다. 예전 형식으로 남은 사본도 바꿔 주고, 읽지 못하는 사본은 그대로 내려받게 합니다 */
export function conflictFile(): BackupDownload | null {
  const raw = conflictBackup();
  if (!raw) return null;
  const parsed = parseBackup(raw, APP, legacyData);
  const time = parsed.ok && parsed.exportedAt ? new Date(parsed.exportedAt) : new Date(NaN);
  const at = Number.isNaN(time.getTime()) ? new Date() : time;
  const name = backupFileName(APP, 'conflict-backup', at);
  return parsed.ok ? { name, text: backupText(makeBackup(APP, parsed.data, 'conflict-backup', at)) } : { name, text: raw };
}

export function downloadText({ name, text }: BackupDownload) {
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
