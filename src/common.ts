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

// ---------- 브라우저 저장 공간 ----------

/**
 * 같은 주소(https://pauly-archive.github.io)의 앱은 localStorage 를 함께 씁니다.
 * MDN 기준 주소마다 약 5 MiB 입니다. 정확한 한도는 브라우저마다 다릅니다.
 */
export const STORAGE_LIMIT_BYTES = 5 * 1024 * 1024;

export const KNOWN_APPS = ['music-lab', 'art-lab', 'cooking-lab', 'travel-lab', 'certdeck', 'great-scott-map'] as const;
const EXTRA_PREFIXES: Record<string, string> = { 'great-scott-theme': 'great-scott-map' };

export function appOfKey(key: string): string {
  for (const [p, app] of Object.entries(EXTRA_PREFIXES)) if (key === p || key.startsWith(p + ':')) return app;
  return KNOWN_APPS.find((a) => key.startsWith(a + ':') || key.startsWith(a + '-')) ?? '기타';
}

export interface UsageRow {
  app: string;
  bytes: number;
  keys: number;
}

/** 앱별로 키 수와 대략의 크기를 셉니다. 글자 하나를 2바이트(UTF-16)로 셉니다. */
export function storageUsage(storage: Pick<Storage, 'length' | 'key' | 'getItem'>): UsageRow[] {
  const rows = new Map<string, { bytes: number; keys: number }>();
  for (let i = 0; i < storage.length; i++) {
    const key = storage.key(i);
    if (key === null) continue;
    const value = storage.getItem(key) ?? '';
    const app = appOfKey(key);
    const row = rows.get(app) ?? { bytes: 0, keys: 0 };
    row.bytes += (key.length + value.length) * 2;
    row.keys += 1;
    rows.set(app, row);
  }
  return [...KNOWN_APPS, '기타'].map((app) => ({ app, ...(rows.get(app) ?? { bytes: 0, keys: 0 }) }));
}

export const totalBytes = (rows: UsageRow[]) => rows.reduce((s, r) => s + r.bytes, 0);

/** 1234 -> "1.2 KB", 1048576 -> "1.0 MB" */
export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`;
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

// ---------- 최근 문제 기록 ----------

/** storage: 저장 공간 부족, sync: 동기화 오류, conflict: 기록 충돌, auth: 로그인 만료나 거절, import: 가져오기 실패 */
export type StatusKind = 'storage' | 'sync' | 'conflict' | 'auth' | 'import';
export interface StatusEvent {
  at: number;
  kind: StatusKind;
  message: string;
}

export const STATUS_KIND_NAMES: Record<StatusKind, string> = {
  storage: '저장 공간',
  sync: '동기화',
  conflict: '충돌',
  auth: '로그인',
  import: '가져오기',
};

export const MAX_STATUS_EVENTS = 20;

/**
 * 최근 문제를 기기에만 남깁니다(동기화하지 않음). 키는 `<앱>:status-log` 이고 LOCAL_ONLY 에 넣습니다.
 * 저장 공간이 가득 차 쓰지 못하면 메모리에만 남겨 이 페이지가 열려 있는 동안 보여 줍니다.
 */
export function createStatusLog(key: string, storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null) {
  let memory: StatusEvent[] = read();
  const listeners = new Set<() => void>();
  function read(): StatusEvent[] {
    try {
      const raw = JSON.parse(storage?.getItem(key) ?? '[]') as unknown;
      return Array.isArray(raw)
        ? raw
            .filter((e): e is StatusEvent => isObj(e) && typeof e.at === 'number' && typeof e.kind === 'string' && e.kind in STATUS_KIND_NAMES && typeof e.message === 'string')
            .slice(-MAX_STATUS_EVENTS)
        : [];
    } catch {
      return [];
    }
  }
  function save() {
    try {
      storage?.setItem(key, JSON.stringify(memory));
    } catch {
      /* 가득 차면 메모리에만 둡니다 */
    }
    listeners.forEach((l) => l());
  }
  return {
    list: () => memory.slice().reverse(),
    /** 같은 종류와 내용이 1분 안에 다시 오면 시각만 바꿉니다. */
    add(kind: StatusKind, message: string, now = Date.now()) {
      const last = memory[memory.length - 1];
      if (last && last.kind === kind && last.message === message && now - last.at < 60_000) last.at = now;
      else memory = [...memory, { at: now, kind, message }].slice(-MAX_STATUS_EVENTS);
      save();
    },
    clear() {
      memory = [];
      try {
        storage?.removeItem(key);
      } catch {
        /* 무시 */
      }
      listeners.forEach((l) => l());
    },
    subscribe(l: () => void) {
      listeners.add(l);
      return () => {
        listeners.delete(l);
      };
    },
  };
}

// ---------- 로그인 남은 시간 ----------

/** ID 토큰 exp(초)로 남은 분을 셉니다. 토큰이 없거나 지났으면 null. */
export function minutesLeft(exp: number | null | undefined, now = Date.now()): number | null {
  if (!exp) return null;
  const ms = exp * 1000 - now;
  return ms > 0 ? Math.ceil(ms / 60_000) : null;
}
