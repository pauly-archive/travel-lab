/**
 * 여행 일정을 캘린더 파일로 내보내고 출발까지 남은 날을 계산합니다.
 *
 * 캘린더 파일은 RFC 5545 iCalendar 형식입니다. 여행지와 사용자의 시간대가 다를 수 있어
 * 시각이 있는 일정도 하루 종일 일정으로 만들고 시각은 설명 글에 적습니다.
 * 그래서 어느 캘린더 앱으로 가져와도 날짜가 밀리지 않습니다.
 */
import { tripDays, type Trip } from './trips';

/** 이 기기의 시간대 기준 오늘 날짜 YYYY-MM-DD */
export function localDate(d: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export type TripStatus = { kind: 'upcoming'; days: number } | { kind: 'ongoing'; day: number; total: number } | { kind: 'past' };

/** 오늘 기준 여행 상태. 날짜가 틀리면 null */
export function tripStatus(start: string, end: string, today: string): TripStatus | null {
  const days = tripDays(start, end);
  if (!days.length || !/^\d{4}-\d{2}-\d{2}$/.test(today) || Number.isNaN(Date.parse(today + 'T00:00:00Z'))) return null;
  if (today < start) return { kind: 'upcoming', days: Math.round((Date.parse(start + 'T00:00:00Z') - Date.parse(today + 'T00:00:00Z')) / 86400000) };
  if (today > end) return { kind: 'past' };
  return { kind: 'ongoing', day: days.indexOf(today) + 1, total: days.length };
}

export function statusLabel(s: TripStatus | null): string {
  if (!s) return '';
  if (s.kind === 'upcoming') return s.days === 1 ? '내일 출발' : `출발 ${s.days}일 전`;
  if (s.kind === 'ongoing') return `여행 중 ${s.day}일차`;
  return '지난 여행';
}

/** 쉼표와 세미콜론과 역슬래시와 줄바꿈을 iCalendar 규칙대로 감쌉니다 */
export function escapeText(s: string): string {
  return s.replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\r?\n/g, '\\n');
}

/** 한 줄이 75바이트를 넘으면 다음 줄을 공백으로 시작해 이어 씁니다. 한글 글자를 중간에서 자르지 않습니다 */
export function foldLine(line: string): string {
  const enc = new TextEncoder();
  const out: string[] = [];
  let cur = '';
  let size = 0;
  for (const ch of line) {
    const n = enc.encode(ch).length;
    const limit = out.length ? 74 : 75;
    if (size + n > limit) {
      out.push(cur);
      cur = '';
      size = 0;
    }
    cur += ch;
    size += n;
  }
  out.push(cur);
  return out.join('\r\n ');
}

const compact = (date: string) => date.replace(/-/g, '');
const nextDay = (date: string) => new Date(Date.parse(date + 'T00:00:00Z') + 86400000).toISOString().slice(0, 10);
const stamp = (d: Date) => d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}/, '');

/**
 * 여행 전체를 하루 종일 일정 하나로 만들고 장소가 있는 날마다 하루 종일 일정을 하나씩 더합니다.
 * 날짜가 틀린 여행이면 null 을 돌려줍니다.
 */
export function tripToIcs(t: Trip, now: Date = new Date()): string | null {
  const days = tripDays(t.start, t.end);
  if (!days.length) return null;
  const uid = (part: string) => `${t.id}-${part}@travel-lab.pauly-archive.github.io`;
  const event = (part: string, start: string, end: string, summary: string, description: string) => [
    'BEGIN:VEVENT',
    `UID:${uid(part)}`,
    `DTSTAMP:${stamp(now)}`,
    `DTSTART;VALUE=DATE:${compact(start)}`,
    `DTEND;VALUE=DATE:${compact(nextDay(end))}`,
    `SUMMARY:${escapeText(summary)}`,
    ...(description ? [`DESCRIPTION:${escapeText(description)}`] : []),
    ...(t.place ? [`LOCATION:${escapeText(t.place)}`] : []),
    'END:VEVENT',
  ];
  const lines = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//pauly-archive//Travel Lab//KO', 'CALSCALE:GREGORIAN'];
  lines.push(...event('trip', t.start, t.end, t.title, `${t.place} ${days.length}일 여행`.trim()));
  days.forEach((date, i) => {
    const stops = t.stops.filter((s) => s.day === i).sort((a, b) => (a.time || '99:99').localeCompare(b.time || '99:99'));
    if (!stops.length) return;
    const text = stops.map((s) => [s.time, s.title, s.memo ? `메모 ${s.memo}` : ''].filter(Boolean).join(' ')).join('\n');
    lines.push(...event(`day${i + 1}`, date, date, `${t.title} ${i + 1}일차`, text));
  });
  lines.push('END:VCALENDAR');
  return lines.map(foldLine).join('\r\n') + '\r\n';
}

/**
 * 내려받을 파일 이름. 기록 내보내기 파일처럼 앱 이름과 날짜로 짓습니다.
 * 운영체제와 언어 설정에 따라 한글 파일 이름이 download 로 바뀌는 브라우저가 있어 영문과 숫자만 씁니다.
 */
export function icsFileName(start: string): string {
  return /^\d{4}-\d{2}-\d{2}$/.test(start) ? `travel-lab-${start}.ics` : 'travel-lab.ics';
}
