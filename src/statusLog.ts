/**
 * 최근 문제 기록(저장 상태 화면의 최근 문제 구역)
 *
 * 앱 전체에 하나만 두고 계정 공간에 넣지 않습니다. 키 travel-lab:status-log 는 LOCAL_ONLY 와 예약 키라 동기화하거나 내보내지 않습니다.
 */
import { createStatusLog } from './common';
import { APP } from './store';

export const STATUS_LOG_KEY = `${APP}:status-log`;

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage;
  } catch {
    return null;
  }
}

export const statusLog = createStatusLog(STATUS_LOG_KEY, storage());

/** 브라우저 저장 공간이 가득 찼을 때 나는 오류인지 봅니다 */
export const isQuotaError = (e: unknown) => e instanceof DOMException && (e.name === 'QuotaExceededError' || e.name === 'NS_ERROR_DOM_QUOTA_REACHED');
