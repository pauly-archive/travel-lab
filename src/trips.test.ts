import { describe, expect, it } from 'vitest';
import { isTrip, mapLink, totals, tripDays, type Expense } from './trips';

const e = (amount: number, currency: Expense['currency'], kind: Expense['kind'] = '식당'): Expense => ({ id: String(amount), day: 0, label: '', amount, currency, kind });

describe('여행 날짜', () => {
  it('시작일부터 종료일까지 날마다 하나씩 만듭니다', () => {
    expect(tripDays('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });
  it('순서가 거꾸로거나 형식이 틀리면 비웁니다', () => {
    expect(tripDays('2026-12-30', '2026-12-29')).toEqual([]);
    expect(tripDays('어제', '2026-12-29')).toEqual([]);
  });
});

describe('예산 합계', () => {
  it('환율이 있으면 원화로 합칩니다', () => {
    const t = totals({ rate: 9.5, expenses: [e(1000, 'local'), e(5000, 'home', '숙소')] });
    expect(t.local).toBe(1000);
    expect(t.home).toBe(5000);
    expect(t.allInHome).toBe(14500);
    expect(t.byKind['식당']).toBe(9500);
  });
  it('환율이 없으면 여행지 통화를 원화로 바꾸지 않습니다', () => {
    const t = totals({ rate: null, expenses: [e(1000, 'local'), e(5000, 'home')] });
    expect(t.allInHome).toBeNull();
    expect(totals({ rate: null, expenses: [e(5000, 'home')] }).allInHome).toBe(5000);
  });
});

describe('기타', () => {
  it('지도 링크는 검색어를 인코딩합니다', () => {
    expect(mapLink('서울역 맛집')).toBe('https://www.google.com/maps/search/?api=1&query=%EC%84%9C%EC%9A%B8%EC%97%AD%20%EB%A7%9B%EC%A7%91');
  });
  it('모양이 틀린 여행 자료는 거부합니다', () => {
    expect(isTrip({ id: 'a' })).toBe(false);
  });
});
