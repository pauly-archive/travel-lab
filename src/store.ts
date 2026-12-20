/**
 * 브라우저 LocalStorage 저장 도구
 *
 * 사용자의 기록은 이 브라우저에만 저장합니다. 서버로 보내지 않습니다.
 * 공통 백엔드(pauly-api)가 준비되면 같은 자료 모양으로 동기화할 수 있게 키마다 버전을 둡니다.
 */
import { useEffect, useState, type SetStateAction } from 'react';

export const APP = 'travel-lab';
export const PREFIX = `${APP}:`;

// 계정 자료는 검증된 서버 사용자 ID 별로 분리합니다.
// 활성 계정은 LocalStorage 에 두어 새 탭이나 다시 방문했을 때도 같은 계정 기록을 보여 줍니다.
// 로그아웃하면 지우므로 다음 사용자는 비로그인 기록만 봅니다.
export const OWNER_KEY = PREFIX + 'active-owner';
const CHANGED = `${APP}:changed`;
const REPLACED = `${APP}:replaced`;
export function owner(): string | null {
  try {
    const legacy = sessionStorage.getItem(OWNER_KEY);
    if (legacy) {
      // 이전 버전은 탭 저장소에만 두어 새 탭에서 로그아웃된 것처럼 보였습니다.
      localStorage.setItem(OWNER_KEY, legacy);
      sessionStorage.removeItem(OWNER_KEY);
    }
    return localStorage.getItem(OWNER_KEY);
  } catch { return null; }
}
export const recordPrefix = (id: string | null = owner()) => id ? PREFIX + 'account:' + encodeURIComponent(id) + ':' : PREFIX;
const reserved = (key: string) => key.includes(':') || ['theme', 'cloud', 'sync-meta', 'conflict-backup', '__proto__', 'constructor', 'prototype'].includes(key);
export function selectOwner(id: string | null) {
  sessionStorage.removeItem(OWNER_KEY);
  if (id) localStorage.setItem(OWNER_KEY, id);
  else localStorage.removeItem(OWNER_KEY);
  window.dispatchEvent(new Event(REPLACED));
}
export function records(id: string | null = owner()): Record<string, unknown> {
  const prefix = recordPrefix(id);
  const out: Record<string, unknown> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (!k?.startsWith(prefix)) continue;
    const name = k.slice(prefix.length);
    if (reserved(name)) continue;
    try { out[name] = JSON.parse(localStorage.getItem(k) ?? 'null'); } catch { /* 읽지 못한 자료는 유지합니다. */ }
  }
  return out;
}
export function load<T>(key: string, fallback: T, isValid: (x: unknown) => x is T): T {
  try {
    const raw = localStorage.getItem(recordPrefix() + key);
    if (!raw) return fallback;
    const data: unknown = JSON.parse(raw);
    return isValid(data) ? data : fallback;
  } catch { return fallback; }
}
export function save<T>(key: string, value: T) {
  const next = JSON.stringify(value);
  const k = recordPrefix() + key;
  if (localStorage.getItem(k) === next) return;
  localStorage.setItem(k, next);
  window.dispatchEvent(new CustomEvent(CHANGED, { detail: key }));
}
export function onLocalChange(fn: (key: string) => void): () => void {
  const h = (e: Event) => fn(String((e as CustomEvent).detail));
  window.addEventListener(CHANGED, h);
  return () => window.removeEventListener(CHANGED, h);
}
// 먼저 모든 새 자료를 써서 저장 오류가 발생하면 기존 내용을 지우지 않습니다.
export function replaceLocal(data: Record<string, unknown>, keep: Set<string> = new Set()) {
  const prefix = recordPrefix();
  const old = records();
  try {
    for (const [k, v] of Object.entries(data)) if (!reserved(k) && !keep.has(k)) localStorage.setItem(prefix + k, JSON.stringify(v));
  } catch (e) {
    for (const k of Object.keys(data)) if (!(k in old) && !reserved(k)) localStorage.removeItem(prefix + k);
    for (const [k, v] of Object.entries(old)) localStorage.setItem(prefix + k, JSON.stringify(v));
    throw e;
  }
  for (const k of Object.keys(old)) if (!(k in data) && !keep.has(k)) localStorage.removeItem(prefix + k);
  window.dispatchEvent(new Event(REPLACED));
}
export function useStored<T>(key: string, fallback: T, isValid: (x: unknown) => x is T) {
  const [entry, setEntry] = useState(() => ({ scope: recordPrefix(), value: load(key, fallback, isValid), dirty: false }));
  useEffect(() => {
    if (entry.dirty && entry.scope === recordPrefix()) {
      try { save(key, entry.value); }
      catch { window.dispatchEvent(new Event(APP + ':storage-error')); }
    }
  }, [key, entry]);
  useEffect(() => {
    const reload = () => setEntry({ scope: recordPrefix(), value: load(key, fallback, isValid), dirty: false });
    const external = (e: StorageEvent) => { if (e.key === recordPrefix() + key || e.key === null) reload(); };
    window.addEventListener(REPLACED, reload);
    window.addEventListener('storage', external);
    return () => { window.removeEventListener(REPLACED, reload); window.removeEventListener('storage', external); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  const renderedScope = recordPrefix();
  const setValue = (next: SetStateAction<T>) => {
    const scope = recordPrefix();
    if (scope !== renderedScope) return;
    setEntry((prev) => {
      if (scope !== recordPrefix()) return prev;
      const value = prev.scope === scope ? prev.value : load(key, fallback, isValid);
      return { scope, value: typeof next === 'function' ? (next as (x: T) => T)(value) : next, dirty: true };
    });
  };
  return [entry.scope === recordPrefix() ? entry.value : load(key, fallback, isValid), setValue] as const;
}
export const newId = () => crypto.randomUUID();
export function exportAll(): string {
  return JSON.stringify({ app: APP, exportedAt: new Date().toISOString(), data: records() }, null, 2);
}
export function importAll(text: string): number {
  const parsed = JSON.parse(text) as { app?: string; data?: Record<string, unknown> };
  if (parsed.app !== APP || !isObj(parsed.data)) throw new Error('다른 앱의 파일입니다.');
  const valid = Object.entries(parsed.data).filter(([k]) => !reserved(k));
  replaceLocal({ ...records(), ...Object.fromEntries(valid) });
  window.dispatchEvent(new CustomEvent(CHANGED, { detail: 'import' }));
  return valid.length;
}

export const isArrayOf =
  <T,>(item: (x: unknown) => x is T) =>
  (x: unknown): x is T[] =>
    Array.isArray(x) && x.every(item);

export const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
export const isStr = (x: unknown): x is string => typeof x === 'string';
export const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
