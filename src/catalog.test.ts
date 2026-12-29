import { expect, it } from 'vitest';
import { catalogue, createTripFromPlan, createTripFromPlaces, isPlace, isCataloguePlan, mergeCatalogue, mergePlaces } from './catalog';
import { isTrip } from './trips';
import { isArrayOf, load, save, selectOwner } from './store';
import citySnapshot from '../public/data/destinations.json';
import heritageSnapshot from '../public/data/places.json';
it('27개 공식 관광 출처 기반 계획에서 선택한 여행지를 내 여행으로 복사합니다', () => {
  expect(catalogue.length).toBe(27);
  expect(new Set(catalogue.map(p=>p.region)).size).toBe(7);
  const plan = catalogue[0];
  const trip = createTripFromPlan(plan,'2027-01-02',[[plan.days[0][0]],[],[]]);
  expect(isTrip(trip)).toBe(true);
  expect(trip.end).toBe('2027-01-04');
  expect(trip.stops.length).toBe(1);
  expect(trip.stops[0].title).toBe(plan.days[0][0]);
});

it('고른 세계유산을 가까운 순서로 날짜별로 나눕니다', async () => {
  const { routeDays } = await import('./catalog');
  const p = (id: string, lat: number, lng: number) => ({ id, wikidata: 'Q' + ({seoul:1,suwon:2,busan:3,gyeongju:4} as Record<string,number>)[id], unesco: id, name: id, en: '', country: '대한민국', region: '동아시아', lat, lng });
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


it('도시 공개 자료와 기존 세계유산을 검증하고 같은 항목을 중복 표시하지 않습니다', () => {
  const city = citySnapshot.places as unknown[];
  const heritage = heritageSnapshot.places as unknown[];
  const c = city.filter(isPlace), h = heritage.filter(isPlace);
  expect(c).toHaveLength(city.length);
  expect(h).toHaveLength(heritage.length);
  expect(c.length).toBeGreaterThanOrEqual(80);
  expect(new Set(c.map(p=>p.city)).size).toBe(14);
  expect(c.filter(p=>p.image).length).toBeGreaterThanOrEqual(70);
  const merged = mergePlaces(c,h);
  expect(new Set(merged.map(p=>p.country+':'+p.wikidata)).size).toBe(merged.length);
  expect(merged.filter(p=>p.unesco).length).toBe(h.length);
  expect(isPlace({...c[0],lat:Infinity})).toBe(false);
  expect(isPlace({...c[0],image:{...c.find(p=>p.image)!.image,url:'https://example.org/image.jpg'}})).toBe(false);
});

it('도시 일정의 좌표와 출처를 저장하고 기존 일정도 유지하며 다른 계정에는 표시하지 않습니다', () => {
  localStorage.clear();
  const places = (citySnapshot.places as unknown[]).filter(isPlace).filter(p=>p.city==='도쿄');
  const trip = createTripFromPlaces('일본',places.slice(0,3),'2027-01-01',2);
  expect(trip.place).toBe('일본 도쿄');
  expect(trip.currencyName).toBe('JPY');
  expect(trip.stops.every(s=>s.location?.source.startsWith('https://www.wikidata.org/wiki/Q'))).toBe(true);
  const old = {...trip,id:'old',stops:trip.stops.map(({location: _location,...p})=>p)};
  expect(isTrip(old)).toBe(true);
  selectOwner('test-account-a');
  save('trips',[trip,old]);
  selectOwner('test-account-b');
  expect(load('trips',[],isArrayOf(isTrip))).toEqual([]);
  selectOwner('test-account-a');
  expect(load('trips',[],isArrayOf(isTrip))).toEqual([trip,old]);
  expect(isTrip({...trip,stops:[{...trip.stops[0],location:{lat:999,lng:0,source:'https://www.wikidata.org/wiki/Q1'}}]})).toBe(false);
  selectOwner(null);
  localStorage.clear();
});


it('기존 추천 일정의 다른 표제는 확인된 위키데이터 항목으로만 연결합니다', () => {
  const places = (citySnapshot.places as unknown[]).filter(isPlace);
  const trip = createTripFromPlan(catalogue[0],'2027-01-01',undefined,places);
  expect(trip.stops.find(s=>s.title==='아사쿠사 센소지')?.location?.source).toBe('https://www.wikidata.org/wiki/Q615183');
  expect(trip.stops.find(s=>s.title==='가미나리몬')?.location).toBeUndefined();
});

it('확장 일정과 유효한 서버 일정은 함께 표시하고 잘못된 자료는 제외합니다', () => {
  expect(catalogue.every(isCataloguePlan)).toBe(true);
  expect(new Set(catalogue.map(p => p.id)).size).toBe(27);
  expect(mergeCatalogue(catalogue.slice(0,19))).toHaveLength(27);
  expect(mergeCatalogue([{...catalogue[0], days: [null]}, {...catalogue[0], source: 'javascript:alert(1)'}])).toEqual(catalogue);
  expect(mergeCatalogue([{...catalogue[0], id: 'more'}])).toHaveLength(28);
  for (const plan of catalogue) expect(isTrip(createTripFromPlan(plan,'2027-01-01'))).toBe(true);
});

it('아프리카와 아시아 새 일정은 공용 서버가 비어도 날짜와 통화를 보존합니다', () => {
  for (const id of ['marrakesh','rabat','kigali','amman','jaipur']) {
    const plan=mergeCatalogue([]).find(p=>p.id===id)!;
    expect(isCataloguePlan(plan)).toBe(true);
    const trip=createTripFromPlan(plan,'2027-01-31',plan.days);
    expect(isTrip(trip)).toBe(true);
    expect(trip.end).toBe('2027-02-01');
    expect(trip.currencyName).toBe(plan.currency);
    expect(trip.stops.every(s=>s.source===plan.source)).toBe(true);
  }
});
