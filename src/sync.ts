/**
 * 공통 백엔드 pauly-api 와의 동기화
 *
 * - 로그인하지 않으면 아무 요청도 보내지 않습니다. 앱은 브라우저 저장만으로 동작합니다.
 * - 로그인은 Google Identity Services 로 ID 토큰을 받고, 토큰은 이 탭의 sessionStorage 에만 둡니다.
 * - 이 앱의 기록 전체를 records/data 한 건으로 올리고 받습니다. 테마 같은 화면 설정은 올리지 않습니다.
 * - 서버 버전을 기억해 두었다가 If-Match 로 보내 다른 기기의 변경을 덮어쓰지 않게 합니다.
 */
import { APP, PREFIX } from './store';

export const API_BASE: string = (import.meta.env.VITE_API_BASE as string | undefined) || 'https://pauly-api.pauly1234.workers.dev';
/** Music Lab 과 같은 공개 클라이언트 ID. 비밀값이 아닙니다 */
export const GOOGLE_CLIENT_ID = '297174594193-r6801jnhgkg6turee9nhutbdujpsqc5s.apps.googleusercontent.com';
const GSI_SRC = 'https://accounts.google.com/gsi/client';
const TOKEN_KEY = `${APP}:id-token`;
const META_KEY = 'sync-meta';
const RECORD_URL = `${API_BASE}/api/v1/projects/${APP}/records/data`;
/** 올리지 않는 로컬 전용 키 */
const LOCAL_ONLY = new Set(['theme', META_KEY]);

export interface SyncMeta {
  version: number | null;
  syncedAt: string | null;
}

/* ---------- 토큰 ---------- */

/** 서명 검증은 서버가 합니다. 여기서는 만료 시각만 읽어 화면 안내에 씁니다 */
export function tokenExp(token: string): number | null {
  try {
    const p = token.split('.')[1];
    const json = JSON.parse(atob(p.replace(/-/g, '+').replace(/_/g, '/'))) as { exp?: unknown };
    return typeof json.exp === 'number' ? json.exp : null;
  } catch {
    return null;
  }
}

export function getToken(now = Date.now()): string | null {
  const t = sessionStorage.getItem(TOKEN_KEY);
  if (!t) return null;
  const exp = tokenExp(t);
  if (!exp || exp * 1000 < now + 30_000) {
    sessionStorage.removeItem(TOKEN_KEY);
    return null;
  }
  return t;
}
export const setToken = (t: string) => sessionStorage.setItem(TOKEN_KEY, t);
export const clearToken = () => sessionStorage.removeItem(TOKEN_KEY);

/* ---------- 로컬 기록 묶음 ---------- */

export function snapshot(): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k || !k.startsWith(PREFIX)) continue;
    const name = k.slice(PREFIX.length);
    if (LOCAL_ONLY.has(name)) continue;
    try {
      out[name] = JSON.parse(localStorage.getItem(k) ?? 'null');
    } catch {
      // 읽지 못한 값은 올리지 않습니다
    }
  }
  return out;
}

/** 받은 기록으로 이 앱의 로컬 기록을 바꿉니다. 화면 설정은 그대로 둡니다 */
export function restore(data: Record<string, unknown>) {
  const remove: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(PREFIX) && !LOCAL_ONLY.has(k.slice(PREFIX.length))) remove.push(k);
  }
  remove.forEach((k) => localStorage.removeItem(k));
  for (const [k, v] of Object.entries(data)) if (!LOCAL_ONLY.has(k)) localStorage.setItem(PREFIX + k, JSON.stringify(v));
}

export function loadMeta(): SyncMeta {
  try {
    const m = JSON.parse(localStorage.getItem(PREFIX + META_KEY) ?? 'null') as SyncMeta | null;
    if (m && (m.version === null || typeof m.version === 'number')) return m;
  } catch {
    // 아래 기본값을 씁니다
  }
  return { version: null, syncedAt: null };
}
export const saveMeta = (m: SyncMeta) => localStorage.setItem(PREFIX + META_KEY, JSON.stringify(m));

/* ---------- 서버 요청 ---------- */

export type SyncResult =
  | { ok: true; version: number; data?: Record<string, unknown>; savedAt?: string }
  | { ok: false; reason: 'auth' | 'conflict' | 'empty' | 'network' | 'server'; currentVersion?: number | null };

async function call(path: string, init: RequestInit, token: string, fetcher: typeof fetch): Promise<Response | null> {
  try {
    return await fetcher(path, { ...init, headers: { ...(init.headers as Record<string, string>), Authorization: `Bearer ${token}` } });
  } catch {
    return null;
  }
}

/** 서버 기록 받기 */
export async function pull(token: string, fetcher: typeof fetch = fetch): Promise<SyncResult> {
  const res = await call(RECORD_URL, { method: 'GET' }, token, fetcher);
  if (!res) return { ok: false, reason: 'network' };
  if (res.status === 401) return { ok: false, reason: 'auth' };
  if (res.status === 404) return { ok: false, reason: 'empty' };
  if (!res.ok) return { ok: false, reason: 'server' };
  const body = (await res.json()) as { data: { value: { data?: Record<string, unknown>; savedAt?: string }; version: number } };
  return { ok: true, version: body.data.version, data: body.data.value.data ?? {}, savedAt: body.data.value.savedAt };
}

/**
 * 서버에 올리기. baseVersion 이 있으면 그 버전일 때만 덮어씁니다.
 * force 이면 버전을 확인하지 않고 덮어씁니다. 사용자가 고른 경우에만 씁니다.
 */
export async function push(
  token: string,
  data: Record<string, unknown>,
  baseVersion: number | null,
  force = false,
  fetcher: typeof fetch = fetch,
): Promise<SyncResult> {
  const headers: Record<string, string> = { 'Content-Type': 'application/json' };
  if (!force && baseVersion !== null) headers['If-Match'] = `"${baseVersion}"`;
  const body = JSON.stringify({ app: APP, savedAt: new Date().toISOString(), data });
  const res = await call(RECORD_URL, { method: 'PUT', headers, body }, token, fetcher);
  if (!res) return { ok: false, reason: 'network' };
  if (res.status === 401) return { ok: false, reason: 'auth' };
  if (res.status === 409) {
    const j = (await res.json().catch(() => ({}))) as { currentVersion?: number | null };
    return { ok: false, reason: 'conflict', currentVersion: j.currentVersion ?? null };
  }
  if (!res.ok) return { ok: false, reason: 'server' };
  const j = (await res.json()) as { data: { version: number } };
  return { ok: true, version: j.data.version };
}

/** 서버에서 내 계정과 모든 프로젝트 기록 지우기 */
export async function deleteAccount(token: string, fetcher: typeof fetch = fetch): Promise<boolean> {
  const res = await call(`${API_BASE}/api/v1/me`, { method: 'DELETE' }, token, fetcher);
  return !!res && res.status === 204;
}

/* ---------- Google 로그인 버튼 ---------- */

interface GsiId {
  initialize: (o: { client_id: string; callback: (r: { credential?: string }) => void; auto_select?: boolean }) => void;
  renderButton: (el: HTMLElement, o: Record<string, unknown>) => void;
  disableAutoSelect: () => void;
}
declare global {
  interface Window {
    google?: { accounts?: { id?: GsiId } };
  }
}

let loading: Promise<GsiId> | null = null;
export function loadGsi(): Promise<GsiId> {
  if (window.google?.accounts?.id) return Promise.resolve(window.google.accounts.id);
  if (!loading) {
    loading = new Promise((resolve, reject) => {
      const s = document.createElement('script');
      s.src = GSI_SRC;
      s.async = true;
      s.onload = () => (window.google?.accounts?.id ? resolve(window.google.accounts.id) : reject(new Error('gsi')));
      s.onerror = () => {
        loading = null;
        reject(new Error('gsi'));
      };
      document.head.appendChild(s);
    });
  }
  return loading;
}

export async function renderGoogleButton(el: HTMLElement, onToken: (t: string) => void) {
  const id = await loadGsi();
  id.initialize({ client_id: GOOGLE_CLIENT_ID, callback: (r) => r.credential && onToken(r.credential) });
  id.renderButton(el, { type: 'standard', theme: 'outline', size: 'medium', text: 'signin_with', locale: 'ko' });
}

export function signOut() {
  clearToken();
  window.google?.accounts?.id?.disableAutoSelect();
}
