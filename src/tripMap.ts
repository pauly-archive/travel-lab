/**
 * 일정 지도 자료: 날짜마다 좌표가 있는 일정을 방문 순서대로 번호를 매기고, 좌표가 없는 일정은 따로 모읍니다.
 * 순서는 일정 탭과 같이 시각 순서이고 시각이 없으면 뒤에 둡니다. 번호는 날마다 1부터 셉니다.
 */
import type { Stop, Trip } from './trips';

export interface MapStop {
  stop: Stop;
  /** 그날 안에서의 순서. 1부터 */
  n: number;
  /** 지도 표시 글자. 하루만 볼 때는 '2', 전체를 볼 때는 '1-2' */
  label: string;
  lat: number;
  lng: number;
}

export interface MapDay {
  day: number;
  items: MapStop[];
}

export interface TripMapData {
  days: MapDay[];
  /** 좌표가 없는 일정. 날짜 순서 */
  noLocation: Stop[];
  located: number;
}

export const byVisit = (a: Stop, b: Stop) => (a.time || '99').localeCompare(b.time || '99');

/** day 가 null 이면 모든 날을 보여 줍니다 */
export function tripMapData(t: Pick<Trip, 'stops'>, dayCount: number, day: number | null): TripMapData {
  const days: MapDay[] = [];
  const noLocation: Stop[] = [];
  const last = Math.max(dayCount, ...t.stops.map((s) => s.day + 1));
  for (let d = 0; d < last; d++) {
    if (day !== null && d !== day) continue;
    const stops = t.stops.filter((s) => s.day === d).sort(byVisit);
    const items = stops
      .filter((s) => s.location)
      .map((s, i) => ({ stop: s, n: i + 1, label: day === null ? `${d + 1}-${i + 1}` : String(i + 1), lat: s.location!.lat, lng: s.location!.lng }));
    if (items.length) days.push({ day: d, items });
    noLocation.push(...stops.filter((s) => !s.location));
  }
  return { days, noLocation, located: days.reduce((n, d) => n + d.items.length, 0) };
}
