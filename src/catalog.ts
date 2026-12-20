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
