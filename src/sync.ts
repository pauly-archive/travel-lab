import { createSession } from './session.ts';
/**
 * 구글 로그인과 기록 자동 동기화 (Music Lab 의 로그인 기능과 같은 흐름)
 *
 * 저장 위치: Music Lab 은 구글 드라이브에 저장하지만, 이 앱은 pauly-archive 공통 서버 pauly-api 에 저장합니다.
 * - 로그인하지 않으면 서버로 아무 요청도 보내지 않습니다.

 *   다시 방문해도 그 계정의 기록을 보여 주지만, 서버와 다시 맞추려면 사용자가 다시 연결 버튼을 눌러야 합니다.
 * - Google 쿠키로 자동 다시 로그인하지 않습니다(One Tap 자동 선택을 쓰지 않음). 이 앱 코드는 쿠키를 만들지 않습니다.
 *   로그인 버튼을 그릴 때 Google 로그인 도구가 화면 상태용 g_state 쿠키를 남기지만 로그인 토큰이 아닙니다.
 * - 연결 여부, 화면에 보일 이메일과 이름, 마지막으로 맞춘 버전은 이 브라우저의 LocalStorage 에만 둡니다.
 *   서버는 Google 사용자 고유 번호만 저장하고 이메일과 이름은 저장하지 않습니다.
 * 동기화 흐름:
 * 1. 로그인하면 서버로 사용자 ID를 확인하고 기록을 계정별로 분리합니다. 충돌 시 자동 덮어쓰지 않습니다.
 * 2. 그 뒤 기록이 바뀌면 몇 초 기다렸다가 같은 과정을 자동으로 합니다. 토큰이 있으면 탭으로 돌아올 때도 합니다.
 * 3. 토큰이 만료되거나 탭을 닫으면 다시 연결 상태로 바뀌고, 사용자가 버튼을 눌러야 다시 이어집니다.
 */
import { useSyncExternalStore } from 'react';
import { APP, OWNER_KEY, onLocalChange, replaceLocal, owner, recordPrefix, records, selectOwner } from './store';
import { backupText, makeBackup, type StatusKind } from './common';
import { isQuotaError, statusLog } from './statusLog';

export const API_BASE: string = (import.meta.env.VITE_API_BASE as string | undefined) || 'https://pauly-api.pauly1234.workers.dev';
const session = createSession(API_BASE);
/** Music Lab 과 같은 공개 클라이언트 ID. 비밀값이 아닙니다 */
export const GOOGLE_CLIENT_ID = '297174594193-r6801jnhgkg6turee9nhutbdujpsqc5s.apps.googleusercontent.com';
const GSI_SRC = 'https://accounts.google.com/gsi/client?hl=ko';
const TOKEN_KEY = `${APP}:id-token`;
const CLOUD_KEY = 'cloud';
const RECORD_URL = `${API_BASE}/api/v1/projects/${APP}/records/data`;
/** 올리지 않는 이 브라우저 전용 키 */
export const LOCAL_ONLY = new Set(['theme', CLOUD_KEY, 'sync-meta', 'status-log']);

export type Data = Record<string, unknown>;
export type CloudStatus = 'off' | 'reconnect' | 'syncing' | 'synced' | 'error' | 'conflict' | 'pending';

export interface CloudState {
  enabled: boolean;
  email: string;
  name: string;
  lastRev: number | null;
  lastFingerprint: string | null;
  lastSyncedAt: number | null;
  status: CloudStatus;
  error: string;
}

/* ---------- 순수 함수 ---------- */

/** 서명 검증은 서버가 합니다. 여기서는 화면 안내용 값만 읽습니다 */
export function readClaims(token: string): { exp: number | null; email: string; name: string } {
  try {
    const p = token.split('.')[1];
    const bin = atob(p.replace(/-/g, '+').replace(/_/g, '/'));
    const json = JSON.parse(new TextDecoder().decode(Uint8Array.from(bin, (c) => c.charCodeAt(0)))) as Record<string, unknown>;
    return {
      exp: typeof json.exp === 'number' ? json.exp : null,
      email: typeof json.email === 'string' ? json.email : '',
      name: typeof json.name === 'string' ? json.name : '',
    };
  } catch {
    return { exp: null, email: '', name: '' };
  }
}

const isIdItem = (x: unknown): x is { id: string | number } =>
  !!x && typeof x === 'object' && !Array.isArray(x) && (typeof (x as { id?: unknown }).id === 'string' || typeof (x as { id?: unknown }).id === 'number');

/**
 * 두 기기의 기록을 합칩니다.
 * - 같은 키가 둘 다 id 가 있는 항목 목록이면 id 기준 합집합. 같은 id 는 이 기기 것이 이깁니다.
 * - 그 밖의 값은 이 기기 것을 씁니다. 이 기기에 없는 키는 다른 기기 것을 가져옵니다.
 * 한쪽에서 지운 항목은 다른 쪽에 남아 있으면 되살아납니다. 그래서 병합은 두 기기가 동시에 바뀐 경우에만 씁니다.
 */
export function mergeData(local: Data, remote: Data): Data {
  const out: Data = { ...remote, ...local };
  for (const k of Object.keys(local)) {
    const a = local[k];
    const b = remote[k];
    if (Array.isArray(a) && Array.isArray(b) && a.every(isIdItem) && b.every(isIdItem)) {
      const seen = new Set(a.map((x) => String(x.id)));
      out[k] = [...a, ...b.filter((x) => !seen.has(String(x.id)))];
    }
  }
  return out;
}

export const sameData = (a: Data, b: Data) => JSON.stringify(sortKeys(a)) === JSON.stringify(sortKeys(b));
const sortKeys = (o: Data) => Object.fromEntries(Object.entries(o).sort(([x], [y]) => (x < y ? -1 : x > y ? 1 : 0)));

export type SyncPlan = { action: 'upload' | 'download' | 'none' | 'conflict'; data: Data };
/** 충돌 시 어느 쪽도 자동으로 덮어쓰지 않습니다. 마지막 동기화 내용과 비교합니다. */
export function planSync(local: Data, remote: { version: number; data: Data } | null, lastRev: number | null, unchanged = false): SyncPlan {
  if (!remote) return { action: lastRev === null ? 'upload' : 'conflict', data: local };
  if (sameData(local, remote.data)) return { action: 'none', data: local };
  if (lastRev === remote.version) return { action: 'upload', data: local };
  if (unchanged || (lastRev === null && Object.keys(local).length === 0)) return { action: 'download', data: remote.data };
  return { action: 'conflict', data: local };
}
async function fingerprint(data: Data): Promise<string> {
  const value = JSON.stringify(sortKeys(data));
  if (!crypto.subtle) return value;
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest), (b) => b.toString(16).padStart(2, '0')).join('');
}
export const snapshot = () => records();

/* ---------- 서버 요청 ---------- */

export class AuthExpired extends Error {}

async function api(token: string, init: RequestInit & { ifMatch?: number; createOnly?: boolean }, fetcher: typeof fetch) {
  const headers: Record<string, string> = { Authorization: `Bearer ${token}` };
  if (init.body) headers['Content-Type'] = 'application/json';
  if (init.ifMatch !== undefined) headers['If-Match'] = `"${init.ifMatch}"`;
  if (init.createOnly) headers['If-None-Match'] = '*';
  let res: Response;
  try {
    res = await session.request(token, RECORD_URL, { method: init.method, body: init.body, headers }, fetcher);
  } catch {
    throw new Error('서버에 연결하지 못했습니다. 이 브라우저의 기록은 그대로 남아 있습니다.');
  }
  if (res.status === 401) throw new AuthExpired('로그인이 만료되었습니다. 다시 연결해 주세요.');
  return res;
}

export async function readRemote(token: string, fetcher: typeof fetch = fetch): Promise<{ version: number; data: Data } | null> {
  const res = await api(token, { method: 'GET' }, fetcher);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error('서버에서 기록을 읽지 못했습니다.');
  const j = (await res.json()) as { data: { version: number; value: { data?: Data } } };
  return { version: j.data.version, data: j.data.value?.data ?? {} };
}

/** 성공하면 새 버전, 다른 기기가 먼저 올렸으면 null */
export async function writeRemote(token: string, data: Data, baseVersion: number | null, fetcher: typeof fetch = fetch): Promise<number | null> {
  const body = JSON.stringify({ app: APP, savedAt: new Date().toISOString(), data });
  const res = await api(token, { method: 'PUT', body, ifMatch: baseVersion ?? undefined, createOnly: baseVersion === null }, fetcher);
  if (res.status === 409) return null;
  if (!res.ok) throw new Error(res.status === 413 ? '기록이 너무 커서 올리지 못했습니다.' : '서버에 기록을 올리지 못했습니다.');
  return ((await res.json()) as { data: { version: number } }).data.version;
}

/* ---------- 상태 저장소 ---------- */

const OFF: CloudState = { enabled: false, email: '', name: '', lastRev: null, lastFingerprint: null, lastSyncedAt: null, status: 'off', error: '' };

function loadToken(): string | null {
  if (session.supported() && session.signal()) return session.peek(owner())?.accessToken ?? null;
  try {
    const raw = sessionStorage.getItem(TOKEN_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { token?: string; owner?: string } | null;
    if (!saved?.token || !owner() || saved.owner !== owner()) return null;
    const t = saved.token;
    const { exp } = readClaims(t);
    if (!exp || exp * 1000 < Date.now() + 30_000) {
      sessionStorage.removeItem(TOKEN_KEY);
      return null;
    }
    return t;
  } catch {
    return null;
  }
}
function saveToken(t: string | null) {
  try {
    if (t) sessionStorage.setItem(TOKEN_KEY, JSON.stringify({ token: t, owner: owner() }));
    else sessionStorage.removeItem(TOKEN_KEY);
  } catch {
    // 저장소를 쓸 수 없는 환경에서는 메모리에만 둡니다
  }
}

function loadState(): CloudState {
  try {
    const p = JSON.parse(localStorage.getItem(recordPrefix() + CLOUD_KEY) ?? 'null') as Partial<CloudState> | null;
    if (!p?.enabled) return OFF;
    return {
      ...OFF,
      enabled: true,
      email: String(p.email ?? ''),
      name: String(p.name ?? ''),
      lastRev: typeof p.lastRev === 'number' ? p.lastRev : null,
      lastFingerprint: typeof p.lastFingerprint === 'string' ? p.lastFingerprint : null,
      lastSyncedAt: typeof p.lastSyncedAt === 'number' ? p.lastSyncedAt : null,
      status: loadToken() ? 'synced' : 'reconnect',
    };
  } catch {
    return OFF;
  }
}

let state: CloudState = typeof localStorage === 'undefined' ? OFF : loadState();
let stateOwner = typeof localStorage === 'undefined' ? null : owner();
const listeners = new Set<() => void>();
function set(patch: Partial<CloudState>) {
  if (stateOwner !== owner()) return;
  state = { ...state, ...patch };
  const { enabled, email, name, lastRev, lastFingerprint, lastSyncedAt } = state;
  try {
    if (enabled) localStorage.setItem(recordPrefix() + CLOUD_KEY, JSON.stringify({ enabled, email, name, lastRev, lastFingerprint, lastSyncedAt }));
    else localStorage.removeItem(recordPrefix() + CLOUD_KEY);
  } catch {
    // 저장 공간을 쓸 수 없으면 이번 화면에서만 유지합니다
  }
  listeners.forEach((l) => l());
}

export function useCloud(): CloudState {
  return useSyncExternalStore(
    (l) => {
      listeners.add(l);
      return () => listeners.delete(l);
    },
    () => state,
  );
}
export const getCloud = () => state;

function validToken(): string | null {
  if (stateOwner !== owner()) return null;
  const t = loadToken();
  if (!t && state.enabled && state.status !== 'reconnect') {
    set({ status: 'reconnect' });
    statusLog.add('auth', '로그인한 지 1시간이 지나 로그인이 풀렸습니다. 로그인 화면에서 다시 연결해 주세요.');
  }
  return t;
}

/** 지금 탭의 로그인 토큰 만료 시각(초). 저장 상태 화면의 로그인 남은 시간에 씁니다 */
export function tokenExpiry(): number | null {
  if (session.supported() && session.signal()) return session.peek(owner())?.expires ?? null;

  const t = stateOwner === owner() ? loadToken() : null;
  return t ? readClaims(t).exp : null;
}

const STORAGE_FULL = '브라우저 저장 공간이 부족합니다. 기록을 내보내고 공간을 확인해 주세요.';
/** 오류를 최근 문제 기록의 종류와 안내 문장으로 바꿉니다 */
function problem(e: unknown, fallback: string): { kind: StatusKind; message: string } {
  if (e instanceof AuthExpired) return { kind: 'auth', message: e.message };
  if (isQuotaError(e)) return { kind: 'storage', message: STORAGE_FULL };
  return { kind: 'sync', message: e instanceof Error ? e.message : fallback };
}

let running: Promise<void> | null = null;
let pending = false;
let generation = 0;
let connecting = false;
const CONFLICT = '두 기기의 기록이 다릅니다. 어느 쪽을 사용할지 로그인 화면에서 선택해 주세요. 기존 기록은 자동으로 덮어쓰지 않습니다.';
const backupKey = () => recordPrefix() + 'conflict-backup';
function markConflict() {
  set({ status: 'conflict', error: CONFLICT });
  statusLog.add('conflict', '두 기기의 기록이 달라 동기화를 멈췄습니다. 로그인 화면에서 쓸 기록을 골라 주세요.');
}
/** 충돌을 고르거나 파일을 가져오기 전에 지금 기록을 공통 백업 형식(kind: conflict-backup)으로 한 벌 남깁니다. 칸은 하나라 새 사본이 앞 사본을 바꿉니다 */
export function preserve(data: Data) {
  localStorage.setItem(backupKey(), backupText(makeBackup(APP, data, 'conflict-backup')));
}
export const conflictBackup = () => localStorage.getItem(backupKey());

async function syncOnce(fetcher: typeof fetch, choice?: 'local' | 'server') {
  const token = validToken();
  if (!token || !owner() || connecting) return;
  const epoch = generation, currentOwner = owner();
  const active = () => generation === epoch && currentOwner === owner();
  set({ status: 'syncing', error: '' });
  try {
    for (let attempt = 0; attempt < 3; attempt++) {
      const remote = await readRemote(token, fetcher);
      if (!active()) return;
      const local = snapshot();
      const unchanged = state.lastFingerprint !== null && (await fingerprint(local)) === state.lastFingerprint;
      if (!active()) return;
      let plan = planSync(local, remote, state.lastRev, unchanged);
      if (choice === 'server') { preserve(local); plan = { action: 'download', data: remote?.data ?? {} }; }
      if (choice === 'local') { if (remote) preserve(remote.data); plan = { action: 'upload', data: local }; }
      if (plan.action === 'conflict') { markConflict(); return; }
      const hash = await fingerprint(plan.data);
      if (!active()) return;
      if (!sameData(snapshot(), local)) { pending = true; return; }
      if (plan.action === 'download') replaceLocal(plan.data, LOCAL_ONLY);
      let version = remote?.version ?? null;
      if (plan.action === 'upload') {
        version = await writeRemote(token, plan.data, remote?.version ?? null, fetcher);
        if (!active()) return;
        if (version === null) {
          if (choice) { markConflict(); return; }
          continue;
        }
      }
      set({ lastRev: version, lastFingerprint: hash, lastSyncedAt: Date.now(), status: 'synced' });
      return;
    }
    markConflict();
  } catch (e) {
    if (!active()) return;
    const p = problem(e, '동기화하지 못했습니다.');
    if (e instanceof AuthExpired) saveToken(null);
    set({ status: e instanceof AuthExpired ? 'reconnect' : 'error', error: p.message });
    statusLog.add(p.kind, p.message);
  }
}
export function syncNow(fetcher: typeof fetch = fetch, choice?: 'local' | 'server'): Promise<void> {
  if (running) { pending = true; return running; }
  running = (async () => {
    do {
      pending = false;
      await syncOnce(fetcher, choice);
      choice = undefined;
    } while (pending && !connecting);
  })().finally(() => { running = null; });
  return running;
}
export function resolveConflict(choice: 'local' | 'server') { return syncNow(fetch, choice); }
export const guestRecords = () => records(null);
export async function importGuest() {
  if (!owner()) return;
  replaceLocal(mergeData(snapshot(), guestRecords()), LOCAL_ONLY);
  await syncNow();
}

/** 계정 ID 는 Google 토큰의 표시용 이메일 대신 인증된 /me 응답으로 확인합니다. */
export async function connect(credential: string, fetcher: typeof fetch = fetch) {
  const epoch = ++generation;
  connecting = true;
  const { email, name } = readClaims(credential);
  try {
    const response = session.supported()
      ? await session.exchange(credential, () => generation === epoch)
      : await fetcher(`${API_BASE}/api/v1/me`, { headers: { Authorization: `Bearer ${credential}` } });
    if (response.status === 401) throw new AuthExpired('로그인을 확인하지 못했습니다. 다시 연결해 주세요.');
    if (!response.ok) throw new Error('서버에서 계정을 확인하지 못했습니다. 기록은 이 브라우저에 남아 있습니다.');
    const body = (await response.json()) as { data?: { userId?: string } };
    const id = body.data?.userId;
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,100}$/.test(id)) throw new Error('계정 정보를 확인하지 못했습니다.');
    if (generation !== epoch) return;
    const legacy = !owner() && stateOwner === null && state.enabled && state.email === email ? state : null;
    const legacyData = legacy ? guestRecords() : {};
    selectOwner(id);
    stateOwner = id;
    const saved = loadState();
    // 이전 버전에서 같은 계정으로 연결했던 기록만 새 계정 저장 공간에 옮깁니다.
    if (legacy && Object.keys(snapshot()).length === 0) {
      replaceLocal(legacyData, LOCAL_ONLY);
      // 기존 비로그인 자료는 삭제하지 않습니다. 이전 버전의 연결 상태만 정리합니다.
      localStorage.removeItem(recordPrefix(null) + CLOUD_KEY);
    }
    saveToken(session.supported() ? null : credential);
    set({ ...(legacy && !saved.enabled ? legacy : saved), enabled: true, email, name, status: 'syncing', error: '' });
    connecting = false;
    await syncNow(fetcher);
  } catch (e) {
    if (generation !== epoch) return;
    const p = problem(e, '계정을 확인하지 못했습니다.');
    set({ status: state.enabled ? 'reconnect' : 'off', error: p.message });
    statusLog.add(p.kind, p.message);
  } finally { if (generation === epoch) connecting = false; }
}
export function disconnect() {
  session.logout();
  generation++;
  connecting = false;
  saveToken(null);
  selectOwner(null);
  stateOwner = null;
  state = { ...OFF };
  listeners.forEach((l) => l());
}

/** 탈퇴는 실행하던 동기화가 끝난 다음 명시적으로 요청합니다. */
export async function withdraw(opts: { clearLocal?: boolean } = {}, fetcher: typeof fetch = fetch) {
  const token = validToken();
  if (!token) throw new Error('로그인이 만료되었습니다. 위에서 다시 연결한 뒤 탈퇴해 주세요.');
  const currentOwner = owner();
  const epoch = ++generation;
  connecting = true;
  try {
    await running;
    if (generation !== epoch || currentOwner !== owner()) throw new Error('계정이 변경되었습니다.');
    const res = await session.request(token, `${API_BASE}/api/v1/me`, { method: 'DELETE', headers: { Authorization: `Bearer ${token}` } }, fetcher);
    if (res.status !== 204) throw new Error('탈퇴하지 못했습니다. 잠시 뒤 다시 해 주세요.');
    if (generation !== epoch || currentOwner !== owner()) return;
    if (opts.clearLocal) { replaceLocal({}, LOCAL_ONLY); localStorage.removeItem(backupKey()); }
    localStorage.removeItem(recordPrefix() + CLOUD_KEY);
    disconnect();
  } finally { if (generation === epoch) connecting = false; }
}

/** 다른 탭에서 로그인하거나 로그아웃하면 이 탭의 계정 상태도 맞춥니다. */
export function reloadAccount() {
  generation++;
  stateOwner = owner();
  if (!loadToken()) saveToken(null);
  state = loadState();
  listeners.forEach((l) => l());
}

export function startAutoSync(delayMs = 1000): () => void {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  const restore = async () => {
    if (stopped || connecting || !session.supported() || !session.signal()) return;
    const epoch = generation;
    try {
      const id = await session.restore();
      if (stopped || epoch !== generation || connecting) return;
      if (!id) {
        if (session.signal() === 'off' && owner()) {
          generation++;
          selectOwner(null);
          stateOwner = null;
          state = { ...OFF };
          listeners.forEach(l => l());
        }
        return;
      }
      if (!session.peek(id)) return;
      if (id !== stateOwner || id !== owner() || !state.enabled) {
        generation++;
        stateOwner = id;
        selectOwner(id);
        set({ ...loadState(), enabled:true, status:'syncing', error:'' });
      }
      if (state.status !== 'conflict') await syncNow();
    } catch {
      if (!stopped && generation === epoch && state.enabled && state.status !== 'conflict')
        set({ status:'error', error:'로그인 연결을 다시 시도합니다. 이 기기의 기록은 유지됩니다.' });
    }
  };
  const resume = () => { void restore(); };
  const trigger = () => {
    if (session.supported() && session.signal()) { resume(); return; }
    if (!state.enabled || connecting) return;
    if (!validToken()) return;
    if (!owner()) { const token = loadToken(); if (token) void connect(token); return; }
    void syncNow();
  };
  const off = onLocalChange(() => {
    if (state.enabled && state.status !== 'conflict' && state.status !== 'syncing' && validToken()) set({ status: 'pending' });
    clearTimeout(timer);
    timer = setTimeout(trigger, delayMs);
  });
  // 같은 계정의 다른 탭에서 수정한 기록도 확인합니다.
  const onStorage = (e: StorageEvent) => {
    if (e.key === session.key && session.supported()) {
      generation++;
      connecting = false;
      if (!session.peek(owner()) && owner()) {
        if (session.signal() === "off") selectOwner(null);
        stateOwner = null;
        state = { ...OFF };
        listeners.forEach(l => l());
      }
      resume();
      return;
    }
    if (e.key === OWNER_KEY) { if (session.signal() && !session.peek(owner())) queueMicrotask(resume); reloadAccount(); window.dispatchEvent(new Event(APP + ':replaced')); return; }
    if (e.key?.startsWith(recordPrefix()) && !LOCAL_ONLY.has(e.key.slice(recordPrefix().length)) && !e.key.endsWith('conflict-backup')) {
      clearTimeout(timer);
      timer = setTimeout(trigger, delayMs);
    }
  };

  const onFocus = () => {
    if (document.visibilityState !== 'visible') return;
    trigger();
  };
  const onStorageError = () => {
    set({ status: 'error', error: STORAGE_FULL });
    statusLog.add('storage', STORAGE_FULL);
  };
  window.addEventListener('storage', onStorage);
  window.addEventListener(APP + ':storage-error', onStorageError);
  document.addEventListener('visibilitychange', onFocus);
  const refreshTimer = session.supported() ? setInterval(() => {
    if (document.visibilityState !== 'visible') return;
    const token = session.peek(owner());
    if (!token || token.accessUntil <= Date.now()/1000 + 45) resume();
  }, 30000) : undefined;
  window.addEventListener('online', resume);
  onFocus();
  return () => {
    stopped = true;
    clearInterval(refreshTimer);
    window.removeEventListener('online', resume);
    off(); clearTimeout(timer);
    window.removeEventListener('storage', onStorage);
    window.removeEventListener(APP + ':storage-error', onStorageError);
    document.removeEventListener('visibilitychange', onFocus);
  };
}

/* ---------- Google 로그인 버튼 ---------- */

/** 사용자가 누르는 로그인 버튼만 씁니다. One Tap 창(prompt)과 자동 선택은 쓰지 않습니다. */
interface GsiId {
  initialize: (o: { client_id: string; callback: (r: { credential?: string }) => void }) => void;
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
}
declare global {
  interface Window {
    google?: { accounts?: { id?: GsiId } };
  }
}

let loading: Promise<GsiId> | null = null;
export function loadGsi(): Promise<GsiId> {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  loading ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = GSI_SRC;
    s.async = true;
    s.onload = () => (window.google?.accounts?.id ? resolve(window.google.accounts.id) : reject(new Error('gsi')));
    s.onerror = () => {
      loading = null;
      reject(new Error('구글 로그인 도구를 불러오지 못했습니다. 네트워크나 광고 차단 설정을 확인하세요.'));
    };
    document.head.appendChild(s);
  });
  return loading;
}

export async function renderGoogleButton(el: HTMLElement, onCredential: (t: string) => void, hint?: string) {
  const id = await loadGsi();
  id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: (r) => r.credential && onCredential(r.credential) });
  el.replaceChildren();
  id.renderButton(el, { type: 'standard', theme: 'outline', size: 'large', text: 'signin_with', locale: 'ko', ...(hint ? { login_hint: hint } : {}) });
}
