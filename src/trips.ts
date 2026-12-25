/**
 * 여행 자료 모양과 계산 도구
 *
 * 환율은 사용자가 직접 적은 값만 씁니다. 이 앱은 환율을 어디서도 받아 오지 않습니다.
 */
import { isArrayOf, isNum, isObj, isStr } from './store';

export const KINDS = ['관광', '식당', '숙소', '이동', '기타'] as const;
export type Kind = (typeof KINDS)[number];

/** 일정 항목의 예상 비용. 통화는 ISO 4217 세 글자 코드이고 원화는 KRW 입니다 */
export interface Cost {
  amount: number;
  currency: string;
}

export interface Stop {
  id: string;
  day: number;
  time: string;
  title: string;
  kind: Kind;
  memo: string;
  location?: { lat: number; lng: number; source: string };
  source?: string;
  /** 선택 항목. 예전 일정에는 없습니다 */
  cost?: Cost;
}

export interface Expense {
  id: string;
  day: number;
  label: string;
  amount: number;
  /** local 은 여행지 통화, home 은 원화 */
  currency: 'local' | 'home';
  kind: Kind;
}

export interface Journal {
  id: string;
  day: number;
  text: string;
}

export interface Trip {
  id: string;
  title: string;
  place: string;
  start: string;
  end: string;
  /** 여행지 통화 이름. 예: JPY */
  currencyName: string;
  /** 여행지 통화 1단위가 몇 원인지. 사용자가 적은 값 */
  rate: number | null;
  budget: number | null;
  /** 사용자가 직접 넣은 통화별 환율. 통화 1단위가 몇 원인지. 여행지 통화는 rate 를 씁니다. 선택 항목입니다 */
  rates?: Record<string, number>;
  stops: Stop[];
  expenses: Expense[];
  journal: Journal[];
}

const isKind = (x: unknown): x is Kind => (KINDS as readonly unknown[]).includes(x);
const CODE = /^[A-Z]{3}$/;
// 저장된 값은 브라우저마다 다른 통화 목록이 아니라 모양만 봅니다. 틀린 값 하나가 여행 목록 전체를 버리게 하지 않도록 화면에서 넣는 값과 같은 규칙만 씁니다
const isCost = (x: unknown): x is Cost => isObj(x) && isNum(x.amount) && x.amount >= 0 && isStr(x.currency) && CODE.test(x.currency);
const isRates = (x: unknown): x is Record<string, number> => isObj(x) && Object.entries(x).every(([k, v]) => CODE.test(k) && isNum(v) && v > 0);
const isStop = (x: unknown): x is Stop => isObj(x) && isStr(x.id) && isNum(x.day) && isStr(x.time) && isStr(x.title) && isKind(x.kind) && isStr(x.memo)
  && (x.location === undefined || (isObj(x.location) && isNum(x.location.lat) && Math.abs(x.location.lat) <= 90 && isNum(x.location.lng) && Math.abs(x.location.lng) <= 180 && isStr(x.location.source) && /^https:\/\/www\.wikidata\.org\/wiki\/Q\d+$/.test(x.location.source)))
  && (x.source === undefined || (isStr(x.source) && /^https:\/\//.test(x.source)))
  && (x.cost === undefined || isCost(x.cost));
const isExpense = (x: unknown): x is Expense =>
  isObj(x) && isStr(x.id) && isNum(x.day) && isStr(x.label) && isNum(x.amount) && (x.currency === 'local' || x.currency === 'home') && isKind(x.kind);
const isJournal = (x: unknown): x is Journal => isObj(x) && isStr(x.id) && isNum(x.day) && isStr(x.text);
const isNumOrNull = (x: unknown) => x === null || isNum(x);

export const isTrip = (x: unknown): x is Trip =>
  isObj(x) &&
  isStr(x.id) &&
  isStr(x.title) &&
  isStr(x.place) &&
  isStr(x.start) &&
  isStr(x.end) &&
  isStr(x.currencyName) &&
  isNumOrNull(x.rate) &&
  isNumOrNull(x.budget) &&
  (x.rates === undefined || isRates(x.rates)) &&
  isArrayOf(isStop)(x.stops) &&
  isArrayOf(isExpense)(x.expenses) &&
  isArrayOf(isJournal)(x.journal);

/** 시작일부터 종료일까지 날짜 목록. 형식이 틀리거나 순서가 거꾸로면 빈 목록 */
export function tripDays(start: string, end: string): string[] {
  const re = /^\d{4}-\d{2}-\d{2}$/;
  if (!re.test(start) || !re.test(end)) return [];
  const a = Date.parse(start + 'T00:00:00Z');
  const b = Date.parse(end + 'T00:00:00Z');
  if (Number.isNaN(a) || Number.isNaN(b) || b < a) return [];
  const out: string[] = [];
  for (let t = a; t <= b && out.length < 366; t += 86400000) out.push(new Date(t).toISOString().slice(0, 10));
  return out;
}

/** 지출 하나를 원화로. 여행지 통화인데 환율이 없으면 null */
export function toHome(e: Expense, rate: number | null): number | null {
  if (e.currency === 'home') return e.amount;
  return rate === null ? null : e.amount * rate;
}

export interface Totals {
  home: number;
  local: number;
  /** 환율이 있으면 모두 원화로 합친 값 */
  allInHome: number | null;
  byKind: Record<Kind, number>;
}

export function totals(t: Pick<Trip, 'expenses' | 'rate'>): Totals {
  const byKind = Object.fromEntries(KINDS.map((k) => [k, 0])) as Record<Kind, number>;
  let home = 0;
  let local = 0;
  for (const e of t.expenses) {
    if (e.currency === 'home') home += e.amount;
    else local += e.amount;
    const h = toHome(e, t.rate);
    if (h !== null) byKind[e.kind] += h;
  }
  const allInHome = local === 0 ? home : t.rate === null ? null : home + local * t.rate;
  return { home, local, allInHome, byKind };
}

/** Google 지도 검색 링크. 공식 Maps URLs 형식을 씁니다 */
export function mapLink(query: string): string {
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export const won = (n: number) => `${Math.round(n).toLocaleString('ko-KR')}원`;
