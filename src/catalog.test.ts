import { expect, it } from 'vitest';
import { catalogue, createTripFromPlan } from './catalog';
import { isTrip } from './trips';
it('9개 공식 관광 출처 기반 계획에서 선택한 여행지를 내 여행으로 복사합니다', () => {
  expect(catalogue.length).toBe(9);
  expect(new Set(catalogue.map(p=>p.region)).size).toBe(4);
  const plan = catalogue[0];
  const trip = createTripFromPlan(plan,'2027-01-02',[[plan.days[0][0]],[],[]]);
  expect(isTrip(trip)).toBe(true);
  expect(trip.end).toBe('2027-01-04');
  expect(trip.stops.length).toBe(1);
  expect(trip.stops[0].title).toBe(plan.days[0][0]);
});

it('고른 세계유산을 가까운 순서로 날짜별로 나눕니다', async () => {
  const { routeDays, createTripFromPlaces } = await import('./catalog');
  const p = (id: string, lat: number, lng: number) => ({ id, wikidata: 'Q' + id, unesco: id, name: id, en: '', country: '대한민국', region: '동아시아', lat, lng });
  const seoul = p('seoul', 37.57, 126.98), suwon = p('suwon', 37.29, 127.01), busan = p('busan', 35.1, 129.04), gyeongju = p('gyeongju', 35.84, 129.21);
  const days = routeDays([seoul, busan, suwon, gyeongju], 2);
  expect(days.map((d) => d.map((x) => x.id))).toEqual([['seoul', 'suwon'], ['gyeongju', 'busan']]);
  expect(routeDays([seoul], 3).map((d) => d.length)).toEqual([1, 0, 0]);
  const trip = createTripFromPlaces('대한민국', [seoul, busan, suwon, gyeongju], '2027-03-01', 2);
  expect(isTrip(trip)).toBe(true);
  expect(trip.end).toBe('2027-03-02');
  expect(trip.stops.map((s) => s.day)).toEqual([0, 0, 1, 1]);
  expect(() => createTripFromPlaces('대한민국', [], '2027-03-01', 2)).toThrow();
});
