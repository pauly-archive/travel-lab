import { describe, expect, it } from 'vitest';
import { escapeText, foldLine, icsFileName, localDate, statusLabel, tripStatus, tripToIcs } from './calendar';
import type { Trip } from './trips';

const trip: Trip = {
  id: 't1',
  title: '도쿄 3일',
  place: '도쿄',
  start: '2026-12-30',
  end: '2027-01-01',
  currencyName: 'JPY',
  rate: null,
  budget: null,
  stops: [
    { id: 'a', day: 0, time: '14:00', title: '가미나리몬', kind: '관광', memo: '' },
    { id: 'b', day: 0, time: '10:00', title: '아사쿠사 센소지', kind: '관광', memo: '아침 일찍, 사람 적음' },
    { id: 'c', day: 0, time: '', title: '스미다강 산책', kind: '관광', memo: '' },
    { id: 'd', day: 2, time: '09:30', title: '가마쿠라', kind: '관광', memo: '' },
  ],
  expenses: [],
  journal: [],
};

describe('여행 상태', () => {
  it('출발 전과 여행 중과 지난 여행을 나눕니다', () => {
    expect(tripStatus(trip.start, trip.end, '2026-12-23')).toEqual({ kind: 'upcoming', days: 7 });
    expect(tripStatus(trip.start, trip.end, '2026-12-29')).toEqual({ kind: 'upcoming', days: 1 });
    expect(tripStatus(trip.start, trip.end, '2026-12-31')).toEqual({ kind: 'ongoing', day: 2, total: 3 });
    expect(tripStatus(trip.start, trip.end, '2027-01-02')).toEqual({ kind: 'past' });
    expect(tripStatus('2027-01-02', trip.end, '2026-12-23')).toBeNull();
  });
  it('화면 글자를 만듭니다', () => {
    expect(statusLabel({ kind: 'upcoming', days: 7 })).toBe('출발 7일 전');
    expect(statusLabel({ kind: 'upcoming', days: 1 })).toBe('내일 출발');
    expect(statusLabel({ kind: 'ongoing', day: 2, total: 3 })).toBe('여행 중 2일차');
    expect(statusLabel({ kind: 'past' })).toBe('지난 여행');
    expect(statusLabel(null)).toBe('');
  });
  it('오늘 날짜는 이 기기의 날짜로 만듭니다', () => {
    expect(localDate(new Date(2026, 0, 5, 23, 59))).toBe('2026-01-05');
  });
});

describe('캘린더 파일', () => {
  const ics = tripToIcs(trip, new Date(Date.UTC(2026, 11, 23, 1, 2, 3)))!;
  const lines = ics.split('\r\n');

  it('여행 전체와 장소가 있는 날마다 하루 종일 일정을 만듭니다', () => {
    expect(ics.startsWith('BEGIN:VCALENDAR\r\nVERSION:2.0\r\n')).toBe(true);
    expect(ics.endsWith('END:VCALENDAR\r\n')).toBe(true);
    expect(lines.filter((l) => l === 'BEGIN:VEVENT')).toHaveLength(3);
    expect(lines).toContain('DTSTART;VALUE=DATE:20261230');
    expect(lines).toContain('DTEND;VALUE=DATE:20270102');
    expect(lines).toContain('SUMMARY:도쿄 3일 1일차');
    expect(lines).toContain('SUMMARY:도쿄 3일 3일차');
    expect(lines.some((l) => l === 'SUMMARY:도쿄 3일 2일차')).toBe(false);
    expect(lines).toContain('DTSTAMP:20261223T010203Z');
    expect(lines).toContain('UID:t1-trip@travel-lab.pauly-archive.github.io');
  });

  it('하루 일정은 시각 순서로 적고 시각이 없는 장소는 뒤에 둡니다', () => {
    const unfolded = ics.replace(/\r\n /g, '');
    expect(unfolded).toContain('DESCRIPTION:10:00 아사쿠사 센소지 메모 아침 일찍\\, 사람 적음\\n14:00 가미나리몬\\n스미다강 산책');
  });

  it('한 줄은 75바이트를 넘지 않습니다', () => {
    const enc = new TextEncoder();
    expect(lines.every((l) => enc.encode(l).length <= 75)).toBe(true);
  });

  it('날짜가 틀린 여행은 만들지 않습니다', () => {
    expect(tripToIcs({ ...trip, end: '2026-01-01' })).toBeNull();
  });
});

describe('글자 처리', () => {
  it('특수 문자를 감쌉니다', () => {
    expect(escapeText('a,b;c\\d\ne')).toBe('a\\,b\\;c\\\\d\\ne');
  });
  it('긴 줄을 글자 단위로 접습니다', () => {
    const folded = foldLine('DESCRIPTION:' + '가'.repeat(40));
    const parts = folded.split('\r\n');
    expect(parts.length).toBeGreaterThan(1);
    expect(parts.slice(1).every((p) => p.startsWith(' '))).toBe(true);
    expect(folded.replace(/\r\n /g, '')).toBe('DESCRIPTION:' + '가'.repeat(40));
  });
  it('파일 이름은 앱 이름과 출발일로 짓습니다', () => {
    expect(icsFileName('2026-12-30')).toBe('travel-lab-2026-12-30.ics');
    expect(icsFileName('어제')).toBe('travel-lab.ics');
  });
});
