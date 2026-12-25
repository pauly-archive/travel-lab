import { describe, expect, it } from 'vitest';
import { formatAmounts, formatMoney, parseCost, planTotals, rateOf, withRate } from './budget';
import { isTrip, type Stop, type Trip } from './trips';

const stop = (id: string, day: number, kind: Stop['kind'], cost?: Stop['cost']): Stop => ({ id, day, time: '', title: id, kind, memo: '', ...(cost ? { cost } : {}) });
const base: Trip = { id: 't', title: '시험', place: '오사카', start: '2026-12-30', end: '2027-01-01', currencyName: 'JPY', rate: null, budget: null, stops: [], expenses: [], journal: [] };

describe('일정 예상 비용', () => {
  it('비용이 없는 예전 일정도 그대로 읽고 새 비용과 환율 모양을 검사합니다', () => {
    expect(isTrip({ ...base, stops: [stop('a', 0, '관광')] })).toBe(true);
    expect(isTrip({ ...base, stops: [stop('a', 0, '관광', { amount: 1200, currency: 'JPY' })], rates: { EUR: 1500 } })).toBe(true);
    expect(isTrip({ ...base, stops: [stop('a', 0, '관광', { amount: -1, currency: 'JPY' })] })).toBe(false);
    expect(isTrip({ ...base, stops: [stop('a', 0, '관광', { amount: 1, currency: '엔' })] })).toBe(false);
    expect(isTrip({ ...base, rates: { EUR: 0 } })).toBe(false);
  });

  it('통화별과 날짜별과 분류별로 합치고 환율이 없으면 원화 합계를 내지 않습니다', () => {
    const t: Trip = { ...base, stops: [stop('a', 0, '관광', { amount: 1200, currency: 'JPY' }), stop('b', 0, '식당', { amount: 30000, currency: 'KRW' }), stop('c', 1, '관광', { amount: 800, currency: 'JPY' }), stop('d', 2, '숙소', { amount: 50, currency: 'EUR' }), stop('e', 2, '기타')] };
    const sum = planTotals(t);
    expect(sum.currencies).toEqual(['KRW', 'EUR', 'JPY']);
    expect(sum.byCurrency).toEqual({ JPY: 2000, KRW: 30000, EUR: 50 });
    expect(sum.byDay.map((d) => [d.key, d.amounts, d.won])).toEqual([[0, { JPY: 1200, KRW: 30000 }, null], [1, { JPY: 800 }, null], [2, { EUR: 50 }, null]]);
    expect(sum.byKind.map((k) => [k.key, k.amounts])).toEqual([['관광', { JPY: 2000 }], ['식당', { KRW: 30000 }], ['숙소', { EUR: 50 }]]);
    expect(sum.won).toBeNull();
    expect(sum.missing).toEqual(['EUR', 'JPY']);
    expect([sum.costed, sum.total]).toEqual([4, 5]);
    // 여행지 통화는 여행의 환율을, 다른 통화는 직접 넣은 통화별 환율을 씁니다
    const withRates = { ...t, ...withRate(t, 'JPY', 9.5), ...withRate(t, 'EUR', 1500) };
    expect(withRates.rate).toBe(9.5);
    expect(withRates.rates).toEqual({ EUR: 1500 });
    const done = planTotals(withRates);
    expect(done.won).toBe(2000 * 9.5 + 30000 + 50 * 1500);
    expect(done.byDay.map((d) => d.won)).toEqual([1200 * 9.5 + 30000, 800 * 9.5, 75000]);
    expect(done.missing).toEqual([]);
    expect(withRate(withRates, 'EUR', null).rates).toEqual({});
    expect(rateOf(withRates, 'KRW')).toBe(1);
  });

  it('입력한 금액과 통화를 확인하고 금액이 비면 비용을 지웁니다', () => {
    expect(parseCost('1,200', ' jpy')).toEqual({ cost: { amount: 1200, currency: 'JPY' } });
    expect(parseCost('', 'JPY')).toEqual({ cost: undefined });
    expect(parseCost('-3', 'JPY')).toHaveProperty('error');
    expect(parseCost('3', '엔화')).toHaveProperty('error');
    expect(parseCost('3', 'ZZZ')).toHaveProperty('error');
    expect(formatMoney(12000.4, 'KRW')).toBe('12,000원');
    expect(formatMoney(1234.567, 'EUR')).toBe('1,234.57 EUR');
    expect(formatAmounts({ JPY: 100, KRW: 5000 }, ['KRW', 'JPY'])).toBe('5,000원, 100 JPY');
  });
});
