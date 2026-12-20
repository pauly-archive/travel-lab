/**
 * 브라우저 LocalStorage 저장 도구
 *
 * 사용자의 기록은 이 브라우저에만 저장합니다. 서버로 보내지 않습니다.
 * 공통 백엔드(pauly-api)가 준비되면 같은 자료 모양으로 동기화할 수 있게 키마다 버전을 둡니다.
 */
import { useEffect, useState } from 'react';

export const APP = 'travel-lab';
export const PREFIX = `${APP}:`;

export function load<T>(key: string, fallback: T, isValid: (x: unknown) => x is T): T {
  try {
    const raw = localStorage.getItem(PREFIX + key);
    if (!raw) return fallback;
    const data: unknown = JSON.parse(raw);
    return isValid(data) ? data : fallback;
  } catch {
    return fallback;
  }
}

const CHANGED = `${APP}:changed`;
const REPLACED = `${APP}:replaced`;

export function save<T>(key: string, value: T) {
  try {
    const next = JSON.stringify(value);
    if (localStorage.getItem(PREFIX + key) === next) return;
    localStorage.setItem(PREFIX + key, next);
    window.dispatchEvent(new CustomEvent(CHANGED, { detail: key }));
  } catch {
    // 저장 공간을 쓸 수 없으면 이번 화면에서만 유지합니다
  }
}

/** 기록이 바뀔 때마다 부릅니다. 자동 동기화가 씁니다 */
export function onLocalChange(fn: (key: string) => void): () => void {
  const h = (e: Event) => fn(String((e as CustomEvent).detail));
  window.addEventListener(CHANGED, h);
  return () => window.removeEventListener(CHANGED, h);
}

/**
 * 이 앱의 기록을 통째로 바꿉니다. keep 에 든 키(테마 같은 화면 설정)는 그대로 둡니다.
 * 바꾼 뒤 열려 있는 화면이 새 값을 다시 읽도록 알립니다. 이때는 자동 동기화를 다시 부르지 않습니다.
 */
export function replaceLocal(data: Record<string, unknown>, keep: Set<string>) {
  const remove: string[] = [];
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(PREFIX) && !keep.has(k.slice(PREFIX.length))) remove.push(k);
  }
  remove.forEach((k) => localStorage.removeItem(k));
  for (const [k, v] of Object.entries(data)) if (!keep.has(k)) localStorage.setItem(PREFIX + k, JSON.stringify(v));
  window.dispatchEvent(new Event(REPLACED));
}

/** useState 와 같지만 값이 바뀔 때마다 LocalStorage 에 저장합니다 */
export function useStored<T>(key: string, fallback: T, isValid: (x: unknown) => x is T) {
  const [value, setValue] = useState<T>(() => load(key, fallback, isValid));
  useEffect(() => save(key, value), [key, value]);
  useEffect(() => {
    const reload = () => setValue(load(key, fallback, isValid));
    window.addEventListener(REPLACED, reload);
    return () => window.removeEventListener(REPLACED, reload);
    // fallback 과 isValid 는 호출하는 쪽에서 바뀌지 않는 값입니다
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key]);
  return [value, setValue] as const;
}

export const newId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** 이 앱이 저장한 모든 값을 JSON 한 덩어리로 내보냅니다 */
export function exportAll(): string {
  const out: Record<string, unknown> = {};
  for (let i = 0; i < localStorage.length; i++) {
    const k = localStorage.key(i);
    if (k && k.startsWith(PREFIX)) {
      try {
        out[k.slice(PREFIX.length)] = JSON.parse(localStorage.getItem(k) ?? 'null');
      } catch {
        // 읽지 못한 값은 건너뜁니다
      }
    }
  }
  return JSON.stringify({ app: 'cooking-lab', exportedAt: new Date().toISOString(), data: out }, null, 2);
}

/** exportAll 로 만든 파일을 다시 불러옵니다. 성공하면 불러온 키 수를 돌려줍니다 */
export function importAll(text: string): number {
  const parsed = JSON.parse(text) as { app?: string; data?: Record<string, unknown> };
  if (parsed.app !== 'cooking-lab' || !parsed.data || typeof parsed.data !== 'object') throw new Error('다른 앱의 파일입니다.');
  let n = 0;
  for (const [k, v] of Object.entries(parsed.data)) {
    localStorage.setItem(PREFIX + k, JSON.stringify(v));
    n += 1;
  }
  return n;
}

export const isArrayOf =
  <T,>(item: (x: unknown) => x is T) =>
  (x: unknown): x is T[] =>
    Array.isArray(x) && x.every(item);

export const isObj = (x: unknown): x is Record<string, unknown> => !!x && typeof x === 'object' && !Array.isArray(x);
export const isStr = (x: unknown): x is string => typeof x === 'string';
export const isNum = (x: unknown): x is number => typeof x === 'number' && Number.isFinite(x);
