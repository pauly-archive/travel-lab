import { describe, expect, it } from 'vitest';
import { tripMapData } from './tripMap';
import type { Stop } from './trips';

const at = (lat: number, lng: number) => ({ lat, lng, source: 'https://www.wikidata.org/wiki/Q1' });
const s = (id: string, day: number, time: string, location?: Stop['location']): Stop => ({ id, day, time, title: id, kind: '관광', memo: '', ...(location ? { location } : {}) });
const stops = [s('c', 0, '15:00', at(1, 1)), s('a', 0, '09:00', at(2, 2)), s('x', 0, '', undefined), s('b', 0, '', at(3, 3)), s('d', 1, '10:00', at(4, 4)), s('y', 2, '08:00')];

describe('일정 지도 자료', () => {
  it('날마다 시각 순서로 1부터 번호를 매기고 전체 보기에는 날짜를 붙입니다', () => {
    const all = tripMapData({ stops }, 3, null);
    expect(all.days.map((d) => [d.day, d.items.map((i) => `${i.label}:${i.stop.id}`)])).toEqual([[0, ['1-1:a', '1-2:c', '1-3:b']], [1, ['2-1:d']]]);
    expect(all.noLocation.map((x) => x.id)).toEqual(['x', 'y']);
    expect(all.located).toBe(4);
  });
  it('하루만 고르면 그날만 번호를 매깁니다', () => {
    const one = tripMapData({ stops }, 3, 0);
    expect(one.days.map((d) => d.items.map((i) => `${i.label}:${i.stop.id}`))).toEqual([['1:a', '2:c', '3:b']]);
    expect(one.noLocation.map((x) => x.id)).toEqual(['x']);
    expect(tripMapData({ stops }, 3, 2)).toEqual({ days: [], noLocation: [stops[5]], located: 0 });
  });
  it('좌표가 없는 예전 일정만 있어도 깨지지 않습니다', () => {
    expect(tripMapData({ stops: [s('old', 0, '')] }, 1, null)).toEqual({ days: [], noLocation: [s('old', 0, '')], located: 0 });
    expect(tripMapData({ stops: [] }, 0, null)).toEqual({ days: [], noLocation: [], located: 0 });
  });
});
