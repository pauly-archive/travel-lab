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
export function createTripFromPlan(plan: CataloguePlan, start: string, selected: string[][] = plan.days): Trip {
  const date = new Date(start + 'T00:00:00Z');
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== start) throw new Error('여행 시작일을 선택해 주세요.');
  date.setUTCDate(date.getUTCDate() + plan.days.length - 1);
  return {
    id: newId(), title: plan.title, place: plan.country + ' ' + plan.city, start,
    end: date.toISOString().slice(0, 10), currencyName: plan.currency, rate: null, budget: null,
    stops: selected.flatMap((names, day) => names.map(title => ({ id: newId(), day, time: '', title, kind: '관광' as const, memo: '추천 일정에서 가져왔습니다. ' + plan.source }))),
    expenses: [], journal: [],
  };
}

/** 위키데이터 세계유산 대표 항목. public/data/places.json */
export interface HeritagePlace {
  id: string; wikidata: string; unesco: string; name: string; en: string; country: string; region: string; lat: number; lng: number;
}
export const isPlace = (x: unknown): x is HeritagePlace => {
  if (!x || typeof x !== 'object') return false;
  const p = x as Record<string, unknown>;
  return ['id', 'wikidata', 'unesco', 'name', 'en', 'country', 'region'].every((k) => typeof p[k] === 'string') && typeof p.lat === 'number' && typeof p.lng === 'number';
};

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
  const plan = routeDays(places, days);
  const base: CataloguePlan = { id: 'heritage', region: places[0].region, country, city: '', currency: '', title: country + ' ' + plan.length + '일', source: '', days: plan.map((d) => d.map((p) => p.name)) };
  const trip = createTripFromPlan(base, start, base.days);
  trip.place = country;
  trip.stops = plan.flatMap((d, day) => d.map((p) => ({
    id: newId(), day, time: '', title: p.name, kind: '관광' as const,
    memo: '세계유산 ' + p.unesco + (p.en && p.en !== p.name ? ' / ' + p.en : '') + ' / https://www.wikidata.org/wiki/' + p.wikidata,
  })));
  return trip;
}
