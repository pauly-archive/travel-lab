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

export function save<T>(key: string, value: T) {
  try {
    localStorage.setItem(PREFIX + key, JSON.stringify(value));
  } catch {
    // 저장 공간을 쓸 수 없으면 이번 화면에서만 유지합니다
  }
}

/** useState 와 같지만 값이 바뀔 때마다 LocalStorage 에 저장합니다 */
export function useStored<T>(key: string, fallback: T, isValid: (x: unknown) => x is T) {
  const [value, setValue] = useState<T>(() => load(key, fallback, isValid));
  useEffect(() => save(key, value), [key, value]);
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
  return JSON.stringify({ app: 'travel-lab', exportedAt: new Date().toISOString(), data: out }, null, 2);
}

/** exportAll 로 만든 파일을 다시 불러옵니다. 성공하면 불러온 키 수를 돌려줍니다 */
export function importAll(text: string): number {
  const parsed = JSON.parse(text) as { app?: string; data?: Record<string, unknown> };
  if (parsed.app !== 'travel-lab' || !parsed.data || typeof parsed.data !== 'object') throw new Error('다른 앱의 파일입니다.');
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
