// pauly-archive 앱 공통: 백업 파일 형식, 브라우저 저장 공간 계산, 최근 문제 기록.
// 모든 앱이 같은 모양을 씁니다. 형식 이름과 필드 이름과 계산 방식을 바꾸면 다른 앱도 같이 바꿉니다.
// 기준본을 이 저장소의 말투와 파일 구조에 맞춰 옮겨 썼습니다.

// ---------- 백업 파일 ----------

export const BACKUP_FORMAT = 'pauly-archive-backup';
export const BACKUP_VERSION = 1;

/** export: 사용자가 내보낸 파일, conflict-backup: 충돌이나 가져오기 때 지금 기록을 남긴 사본 */
export type BackupKind = 'export' | 'conflict-backup';

export interface BackupFile {
  format: typeof BACKUP_FORMAT;
  version: typeof BACKUP_VERSION;
  app: string;
  kind: BackupKind;
  exportedAt: string;
  /** 동기화가 서버에 올리는 것과 같은 기록입니다. 키는 앱 접두사와 계정 접두사를 뺀 이름입니다. */
  data: Record<string, unknown>;
}

const isObj = (x: unknown): x is Record<string, unknown> => typeof x === 'object' && x !== null && !Array.isArray(x);
const BAD_KEYS = new Set(['__proto__', 'constructor', 'prototype']);

export function makeBackup(app: string, data: Record<string, unknown>, kind: BackupKind = 'export', now = new Date()): BackupFile {
  return { format: BACKUP_FORMAT, version: BACKUP_VERSION, app, kind, exportedAt: now.toISOString(), data };
}

export const backupText = (file: BackupFile) => JSON.stringify(file, null, 2);

/** 예: travel-lab-backup-2026-12-25.json, travel-lab-conflict-backup-2026-12-25.json */
export const backupFileName = (app: string, kind: BackupKind = 'export', now = new Date()) =>
  `${app}-${kind === 'export' ? 'backup' : 'conflict-backup'}-${now.toISOString().slice(0, 10)}.json`;

export type ParseResult =
  | { ok: true; data: Record<string, unknown>; legacy: boolean; exportedAt: string | null }
  | { ok: false; error: string };

/**
 * 백업 파일을 읽습니다. 공통 형식이 아니면 legacy 로 그 앱의 예전 형식을 공통 data 로 바꿔 봅니다.
 * 값의 모양 검사는 앱마다 따로 합니다(이 함수는 키만 거릅니다).
 */
export function parseBackup(text: string, app: string, legacy?: (raw: Record<string, unknown>) => Record<string, unknown> | null): ParseResult {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    return { ok: false, error: 'JSON 파일이 아닙니다.' };
  }
  if (!isObj(raw)) return { ok: false, error: '백업 파일 모양이 아닙니다.' };
  const exportedAt = typeof raw.exportedAt === 'string' ? raw.exportedAt : null;
  if (raw.format === BACKUP_FORMAT) {
    if (raw.version !== BACKUP_VERSION) return { ok: false, error: `지원하지 않는 백업 버전입니다. (${String(raw.version)})` };
    if (raw.app !== app) return { ok: false, error: `다른 앱의 백업 파일입니다. (${String(raw.app)})` };
    if (!isObj(raw.data)) return { ok: false, error: '백업 파일에 기록이 없습니다.' };
    return { ok: true, data: cleanKeys(raw.data), legacy: false, exportedAt };
  }
  const old = legacy?.(raw);
  if (old && isObj(old)) return { ok: true, data: cleanKeys(old), legacy: true, exportedAt };
  return { ok: false, error: '이 앱의 백업 파일이 아닙니다.' };
}

/** 빈 키, 객체 원형을 건드리는 키, 접두사가 섞인 키(콜론 포함)는 버립니다. */
export function cleanKeys(data: Record<string, unknown>): Record<string, unknown> {
  return Object.fromEntries(Object.entries(data).filter(([k]) => k !== '' && !BAD_KEYS.has(k) && !k.includes(':')));
}
