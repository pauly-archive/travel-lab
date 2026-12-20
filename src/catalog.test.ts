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
