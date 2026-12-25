/**
 * 일정 예상 비용 합계
 *
 * 일정 항목마다 예상 비용(금액과 통화 코드)을 적을 수 있습니다. 예전 일정에는 비용이 없어도 그대로 읽힙니다.
 * 환율은 인터넷에서 받지 않습니다. 원화 합계는 사용자가 통화마다 직접 넣은 환율로만 계산합니다.
 * 여행지 통화(여행의 통화 이름이 JPY 같은 세 글자 코드일 때)의 환율은 지출 합계와 같은 여행의 rate 를 쓰고, 다른 통화의 환율은 rates 에 둡니다.
 */
import { KINDS, type Cost, type Kind, type Trip } from './trips';

/** 원화 통화 코드 */
export const HOME = 'KRW';
export const CURRENCY_RE = /^[A-Z]{3}$/;

/** 'jpy ' -> 'JPY'. 세 글자 영문이 아니면 null */
export function currencyCode(s: string): string | null {
  const c = s.trim().toUpperCase();
  return CURRENCY_RE.test(c) ? c : null;
}

/** 사용자가 적은 통화 코드를 확인합니다. 브라우저가 ISO 4217 통화 목록을 주면 그 목록으로도 확인합니다 */
export function isKnownCurrency(code: string): boolean {
  if (!CURRENCY_RE.test(code)) return false;
  try {
    const list = (Intl as { supportedValuesOf?: (key: string) => string[] }).supportedValuesOf?.('currency');
    return !list || list.includes(code);
  } catch {
    return true;
  }
}

/** 화면에 적은 금액과 통화를 비용으로 바꿉니다. 금액이 비면 비용을 지웁니다 */
export function parseCost(amountText: string, currencyText: string): { cost: Cost | undefined } | { error: string } {
  const raw = amountText.replace(/,/g, '').trim();
  if (!raw) return { cost: undefined };
  const amount = Number(raw);
  if (!Number.isFinite(amount) || amount < 0) return { error: '예상 비용은 0 이상의 숫자로 적어 주세요.' };
  const currency = currencyCode(currencyText);
  if (!currency || !isKnownCurrency(currency)) return { error: '통화는 KRW, JPY, EUR 같은 영문 세 글자 코드로 적어 주세요.' };
  return { cost: { amount, currency } };
}

/** 통화 1단위가 몇 원인지. 원화는 1이고 직접 넣은 환율이 없으면 null */
export function rateOf(t: Pick<Trip, 'currencyName' | 'rate' | 'rates'>, currency: string): number | null {
  if (currency === HOME) return 1;
  if (currency === currencyCode(t.currencyName)) return t.rate;
  const r = t.rates?.[currency];
  return typeof r === 'number' && Number.isFinite(r) && r > 0 ? r : null;
}

/** 직접 넣은 환율을 바꿉니다. 여행지 통화는 여행의 rate 를 바꾸고 다른 통화는 rates 를 바꿉니다. null 이면 지웁니다 */
export function withRate(t: Pick<Trip, 'currencyName' | 'rates'>, currency: string, rate: number | null): Partial<Trip> {
  if (currency === currencyCode(t.currencyName)) return { rate };
  const rates = { ...t.rates };
  if (rate === null) delete rates[currency];
  else rates[currency] = rate;
  return { rates };
}

export type Amounts = Record<string, number>;
export interface Group<K> {
  key: K;
  amounts: Amounts;
  /** 이 묶음의 통화에 모두 환율이 있으면 원화 합계, 아니면 null */
  won: number | null;
  count: number;
}

export interface PlanTotals {
  /** 원화를 먼저, 나머지는 알파벳 순 */
  currencies: string[];
  byCurrency: Amounts;
  /** 비용을 적은 날만 날짜 순서로 */
  byDay: Group<number>[];
  /** 비용을 적은 분류만 분류 순서로 */
  byKind: Group<Kind>[];
  won: number | null;
  /** 환율이 없는 통화 */
  missing: string[];
  costed: number;
  total: number;
}

export function toWon(amounts: Amounts, rate: (currency: string) => number | null): number | null {
  let sum = 0;
  for (const [c, n] of Object.entries(amounts)) {
    const r = rate(c);
    if (r === null) return null;
    sum += n * r;
  }
  return sum;
}

export function planTotals(t: Pick<Trip, 'stops' | 'currencyName' | 'rate' | 'rates'>): PlanTotals {
  const byCurrency: Amounts = {};
  const days = new Map<number, Group<number>>();
  const kinds = new Map<Kind, Group<Kind>>();
  const put = <K,>(m: Map<K, Group<K>>, key: K, c: Cost) => {
    const g = m.get(key) ?? { key, amounts: {}, won: null, count: 0 };
    g.amounts[c.currency] = (g.amounts[c.currency] ?? 0) + c.amount;
    g.count += 1;
    m.set(key, g);
  };
  let costed = 0;
  for (const s of t.stops) {
    if (!s.cost) continue;
    costed += 1;
    byCurrency[s.cost.currency] = (byCurrency[s.cost.currency] ?? 0) + s.cost.amount;
    put(days, s.day, s.cost);
    put(kinds, s.kind, s.cost);
  }
  const rate = (c: string) => rateOf(t, c);
  const finish = <K,>(g: Group<K>): Group<K> => ({ ...g, won: toWon(g.amounts, rate) });
  const currencies = Object.keys(byCurrency).sort((a, b) => (a === HOME ? -1 : b === HOME ? 1 : a.localeCompare(b)));
  return {
    currencies,
    byCurrency,
    byDay: [...days.values()].sort((a, b) => a.key - b.key).map(finish),
    byKind: KINDS.filter((k) => kinds.has(k)).map((k) => finish(kinds.get(k)!)),
    won: toWon(byCurrency, rate),
    missing: currencies.filter((c) => rate(c) === null),
    costed,
    total: t.stops.length,
  };
}

/** 원화는 '12,000원', 다른 통화는 '1,200 JPY' */
export function formatMoney(amount: number, currency: string): string {
  if (currency === HOME) return `${Math.round(amount).toLocaleString('ko-KR')}원`;
  return `${amount.toLocaleString('ko-KR', { maximumFractionDigits: 2 })} ${currency}`;
}

export const formatAmounts = (a: Amounts, order: string[]) =>
  order
    .filter((c) => a[c] !== undefined)
    .map((c) => formatMoney(a[c], c))
    .join(', ');

/** 일정 항목에 비용을 넣거나 지웁니다 */
export function withCost<T extends { cost?: Cost }>(s: T, cost: Cost | undefined): T {
  const next = { ...s };
  if (cost) next.cost = cost;
  else delete next.cost;
  return next;
}
