import raw from './data/catalog.json';
import { newId } from './store';
import type { Trip } from './trips';

export interface CataloguePlan {
  id: string;
  region: string;
  country: string;
  city: string;
  currency: string;
  title: string;
  source: string;
  days: string[][];
}
export const catalogue: CataloguePlan[] = raw;
export function isCataloguePlan(value: unknown): value is CataloguePlan {
  if (!value || typeof value !== 'object') return false;
  const p = value as Record<string, unknown>;
  const validString = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0;
  return ['id', 'region', 'country', 'city', 'currency', 'title', 'source'].every(k => validString(p[k]))
    && /^https:\/\//.test(String(p.source)) && Array.isArray(p.days) && p.days.length > 0 && p.days.length <= 30
    && p.days.every(d => Array.isArray(d) && d.length > 0 && d.every(validString));
}

/** 서버 자료가 늦게 배포되어도 내장 일정을 잃지 않습니다. */
export function mergeCatalogue(server: unknown): CataloguePlan[] {
  const entries = new Map(catalogue.map(p => [p.id, p]));
  if (Array.isArray(server)) for (const p of server) if (isCataloguePlan(p)) entries.set(p.id, p);
  return [...entries.values()];
}
// 기존 공식 관광 안내의 명칭과 위키데이터 표제가 다른 경우에만 확인된 항목을 연결합니다.
const planAliases: Record<string, string> = {
  '일본:금각사': 'Q270983', '대한민국:N서울타워': 'Q69134', '스페인:고딕 지구': 'Q17154',
  '일본:아사쿠사 센소지': 'Q615183', '일본:시부야 스크램블 교차로': 'Q21083961', '일본:교토 기온': 'Q926312',
  '프랑스:개선문': 'Q64436', '프랑스:샹젤리제': 'Q550', '영국:빅벤': 'Q41225',
  '싱가포르:불아사': 'Q839965', '싱가포르:머라이언 파크': 'Q6819812',
  '태국:왕궁': 'Q873769', '베트남:호찌민 묘소': 'Q874234', '미국:브루클린 브리지': 'Q125006',
  '멕시코:소칼로 광장': 'Q1348507', '멕시코:차풀테펙 성': 'Q1072510', '멕시코:국립인류학박물관': 'Q524249', '멕시코:프리다 칼로 박물관': 'Q2663377',
};
export function createTripFromPlan(plan: CataloguePlan, start: string, selected: string[][] = plan.days, places: HeritagePlace[] = []): Trip {
  const date = new Date(start + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== start) throw new Error('여행 시작일을 선택해 주세요.');
  date.setUTCDate(date.getUTCDate() + plan.days.length - 1);
  return {
    id: newId(), title: plan.title, place: plan.country + ' ' + plan.city, start,
    end: date.toISOString().slice(0, 10), currencyName: plan.currency, rate: null, budget: null,
    stops: selected.flatMap((names, day) => names.map(title => {
      const matches = places.filter(p => p.country === plan.country && (p.name === title || p.en === title || p.wikidata === planAliases[plan.country + ':' + title]));
      const p = matches.length === 1 ? matches[0] : undefined;
      return { id: newId(), day, time: '', title, kind: '관광' as const, memo: '추천 일정에서 가져왔습니다.', ...(p ? { location: { lat: p.lat, lng: p.lng, source: 'https://www.wikidata.org/wiki/' + p.wikidata } } : {}), source: plan.source };
    })),
    expenses: [], journal: [],
  };
}

/** 위키데이터 세계유산 대표 항목. public/data/places.json */
export interface HeritagePlace {
  id: string; wikidata: string; unesco: string; name: string; en: string; country: string; region: string; lat: number; lng: number;
  city?: string; currency?: string;
  image?: { url: string; source: string; author: string; license: string; licenseUrl: string };
}
export const isPlace = (x: unknown): x is HeritagePlace => {
  if (!x || typeof x !== 'object') return false;
  const p = x as Record<string, unknown>;
  return ['id', 'wikidata', 'unesco', 'name', 'en', 'country', 'region'].every((k) => typeof p[k] === 'string') && /^Q\d+$/.test(String(p.wikidata)) && typeof p.lat === 'number' && Number.isFinite(p.lat) && Math.abs(p.lat) <= 90 && typeof p.lng === 'number' && Number.isFinite(p.lng) && Math.abs(p.lng) <= 180
    && (p.city === undefined || typeof p.city === 'string') && (p.currency === undefined || typeof p.currency === 'string')
    && (p.image === undefined || isPlaceImage(p.image));
};

function isPlaceImage(x: unknown): boolean {
  if (!x || typeof x !== 'object') return false;
  const p = x as Record<string, unknown>;
  return typeof p.url === 'string' && /^https:\/\/(?:upload|thumb)\.wikimedia\.org\//.test(p.url)
    && typeof p.source === 'string' && /^https:\/\/commons\.wikimedia\.org\//.test(p.source)
    && typeof p.licenseUrl === 'string' && /^https:\/\/creativecommons\.org\//.test(p.licenseUrl)
    && typeof p.author === 'string' && typeof p.license === 'string';
}

/** 도시 자료와 세계유산에서 같은 국가의 같은 항목은 도시 자료에 합칩니다. */
export function mergePlaces(cityPlaces: HeritagePlace[], heritage: HeritagePlace[]): HeritagePlace[] {
  const keys = new Map(heritage.map(p => [p.country + ':' + p.wikidata, p]));
  const city = cityPlaces.map(p => { const old = keys.get(p.country + ':' + p.wikidata); keys.delete(p.country + ':' + p.wikidata); return old ? { ...p, unesco: old.unesco } : p; });
  return [...city, ...keys.values()];
}

/** 두 지점 사이 거리(km). 지구를 구로 본 근사값입니다. */
export function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = Math.PI / 180;
  const h = Math.sin(((b.lat - a.lat) * r) / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(((b.lng - a.lng) * r) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * 고른 장소를 가까운 순서로 이어 날짜별로 나눕니다.
 * 첫 장소에서 시작해 매번 가장 가까운 다음 장소로 가고, 날마다 거의 같은 수가 되도록 자릅니다.
 * 이동 시간이나 영업시간은 계산하지 않습니다.
 */
export function routeDays<T extends { lat: number; lng: number }>(places: T[], days: number): T[][] {
  const n = Math.max(1, Math.min(Math.floor(days) || 1, 30));
  const left = [...places];
  const order: T[] = [];
  let cur = left.shift();
  while (cur) {
    order.push(cur);
    if (!left.length) break;
    let best = 0;
    for (let i = 1; i < left.length; i++) if (distanceKm(cur, left[i]) < distanceKm(cur, left[best])) best = i;
    cur = left.splice(best, 1)[0];
  }
  const out: T[][] = Array.from({ length: n }, () => []);
  order.forEach((p, i) => out[Math.floor((i * n) / order.length)].push(p));
  return out;
}

export function createTripFromPlaces(country: string, places: HeritagePlace[], start: string, days: number): Trip {
  if (!places.length) throw new Error('장소를 하나 이상 골라 주세요.');
  if (places.some(p => p.country !== country)) throw new Error('한 국가의 장소만 선택해 주세요.');
  const plan = routeDays(places, days);
  const cities = [...new Set(places.map(p => p.city).filter(Boolean))];
  const city = cities.length === 1 && places.every(p => p.city === cities[0]) ? cities[0]! : '';
  const destination = city || country;
  const base: CataloguePlan = { id: 'heritage', region: places[0].region, country, city, currency: places.find(p => p.currency)?.currency || '', title: destination + ' ' + plan.length + '일', source: '', days: plan.map((d) => d.map((p) => p.name)) };
  const trip = createTripFromPlan(base, start, base.days);
  trip.place = city ? country + ' ' + city : country;
  trip.stops = plan.flatMap((d, day) => d.map((p) => ({
    id: newId(), day, time: '', title: p.name, kind: '관광' as const,
    memo: p.unesco ? '세계유산 ' + p.unesco : '',
    location: { lat: p.lat, lng: p.lng, source: 'https://www.wikidata.org/wiki/' + p.wikidata },
  })));
  return trip;
}
