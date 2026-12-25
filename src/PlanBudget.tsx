import { useEffect, useRef, useState } from 'react';
import { currencyCode, formatAmounts, formatMoney, HOME, parseCost, planTotals, rateOf, withRate, type Group } from './budget';
import type { Cost, Stop, Trip } from './trips';
import { Field, Section } from './ui';

const RATE_NOTE = '직접 넣은 환율로 계산합니다. 이 앱은 환율을 인터넷에서 받지 않습니다.';

/** 예산 탭의 일정 예상 비용 구역: 통화별, 날짜별, 분류별 합계와 직접 넣은 환율 */
export function PlanBudget({ t, days, update }: { t: Trip; days: string[]; update: (p: Partial<Trip>) => void }) {
  const sum = planTotals(t);
  const [msg, setMsg] = useState('');
  if (!sum.costed)
    return (
      <Section title="일정 예상 비용">
        <p className="faint text-sm">일정 탭에서 일정마다 예상 비용을 적으면 날짜별, 분류별, 통화별 합계를 여기에 보여 줍니다.</p>
      </Section>
    );
  const order = sum.currencies;
  const wonText = (won: number | null) => (won === null ? '환율 필요' : formatMoney(won, HOME));
  const groupRows = <K,>(groups: Group<K>[], label: (k: K) => string) =>
    groups.map((g) => (
      <tr key={String(g.key)}>
        <td>{label(g.key)}</td>
        <td>{formatAmounts(g.amounts, order)}</td>
        <td className="text-right tabular-nums">{wonText(g.won)}</td>
      </tr>
    ));
  return (
    <Section title="일정 예상 비용" aside={<span className="faint text-sm">일정 {sum.total}곳 가운데 {sum.costed}곳에 적었습니다</span>}>
      <div className="panel p-3">
        <p className="faint text-xs">원화로 합친 예상 비용{t.budget !== null ? ` / 예산 ${formatMoney(t.budget, HOME)}` : ''}</p>
        <p className="text-lg">{sum.won === null ? '환율이 없는 통화가 있습니다' : formatMoney(sum.won, HOME)}</p>
        <p className="faint mt-1 text-xs">
          {sum.won === null ? `${sum.missing.join(', ')} 환율을 아래 표에 직접 넣으면 원화로 합칩니다. 그 전에는 통화별 합계를 봅니다.` : RATE_NOTE}
        </p>
      </div>

      <h3 className="h3 mt-4 mb-1">통화별</h3>
      <table className="table-ml">
        <thead>
          <tr>
            <th scope="col">통화</th>
            <th scope="col" className="text-right">합계</th>
            <th scope="col">직접 넣은 환율 (1단위당 원)</th>
            <th scope="col" className="text-right">원화</th>
          </tr>
        </thead>
        <tbody>
          {order.map((c) => {
            const r = rateOf(t, c);
            return (
              <tr key={c}>
                <td>{c === HOME ? '원화 (KRW)' : c}</td>
                <td className="text-right tabular-nums">{formatMoney(sum.byCurrency[c], c)}</td>
                <td>
                  {c === HOME ? (
                    <span className="faint">환율 필요 없음</span>
                  ) : (
                    <RateInput
                      currency={c}
                      value={r}
                      shared={c === currencyCode(t.currencyName)}
                      onSave={(next) => {
                        update(withRate(t, c, next));
                        setMsg(next === null ? `${c} 환율을 지웠습니다.` : `${c} 1 = ${next.toLocaleString('ko-KR')}원으로 저장했습니다.`);
                      }}
                      onError={setMsg}
                    />
                  )}
                </td>
                <td className="text-right tabular-nums">{r === null ? '환율 필요' : formatMoney(sum.byCurrency[c] * r, HOME)}</td>
              </tr>
            );
          })}
        </tbody>
      </table>
      <p className="faint mt-1 text-xs">
        {RATE_NOTE} 은행이나 환전소에서 확인한 값을 넣어 주세요.
        {currencyCode(t.currencyName) && order.includes(currencyCode(t.currencyName)!) ? ` 여행지 통화 ${currencyCode(t.currencyName)} 의 환율은 지출 합계에도 같이 씁니다.` : ''}
      </p>
      <p className="mt-1 text-sm" role="status" aria-live="polite">
        {msg}
      </p>

      <h3 className="h3 mt-4 mb-1">날짜별</h3>
      <table className="table-ml">
        <thead>
          <tr>
            <th scope="col">날짜</th>
            <th scope="col">통화별 합계</th>
            <th scope="col" className="text-right">원화</th>
          </tr>
        </thead>
        <tbody>{groupRows(sum.byDay, (d) => `${d + 1}일차 ${days[d] ?? ''}`)}</tbody>
      </table>

      <h3 className="h3 mt-4 mb-1">분류별</h3>
      <table className="table-ml">
        <thead>
          <tr>
            <th scope="col">분류</th>
            <th scope="col">통화별 합계</th>
            <th scope="col" className="text-right">원화</th>
          </tr>
        </thead>
        <tbody>{groupRows(sum.byKind, (k) => k)}</tbody>
      </table>
    </Section>
  );
}

/** 칸을 벗어나거나 Enter 를 누르면 저장합니다. 비우면 그 통화의 환율을 지웁니다 */
function RateInput({ currency, value, shared, onSave, onError }: { currency: string; value: number | null; shared: boolean; onSave: (r: number | null) => void; onError: (m: string) => void }) {
  const [text, setText] = useState(value === null ? '' : String(value));
  const input = useRef<HTMLInputElement>(null);
  // 고치기 화면 같은 다른 곳에서 환율이 바뀌면 입력 중이 아닐 때만 칸을 맞춥니다
  useEffect(() => {
    if (document.activeElement !== input.current) setText(value === null ? '' : String(value));
  }, [value]);
  const commit = () => {
    const raw = text.replace(/,/g, '').trim();
    if (!raw) {
      if (value !== null) onSave(null);
      return;
    }
    const n = Number(raw);
    if (!Number.isFinite(n) || n <= 0) {
      onError(`${currency} 환율은 0보다 큰 숫자로 넣어 주세요.`);
      return;
    }
    if (n !== value) onSave(n);
  };
  return (
    <input
      ref={input}
      className="input max-w-32"
      inputMode="decimal"
      aria-label={`${currency} 1단위가 몇 원인지 직접 넣은 환율${shared ? '. 지출 합계에도 씁니다' : ''}`}
      placeholder="예: 9.5"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={commit}
      onKeyDown={(e) => {
        if (e.key === 'Enter') commit();
      }}
    />
  );
}

/** 일정 항목 하나의 예상 비용 고치기. Esc 로 닫고 닫으면 여는 버튼으로 초점을 돌려줍니다 */
export function CostEditor({ stop, defaultCurrency, suggestions, onSave, onClose }: { stop: Stop; defaultCurrency: string; suggestions: string[]; onSave: (c: Cost | undefined) => void; onClose: () => void }) {
  const [amount, setAmount] = useState(stop.cost ? String(stop.cost.amount) : '');
  const [currency, setCurrency] = useState(stop.cost?.currency ?? defaultCurrency);
  const [err, setErr] = useState('');
  const first = useRef<HTMLInputElement>(null);
  useEffect(() => first.current?.focus(), []);
  const listId = `cost-currencies-${stop.id}`;
  const save = () => {
    const r = parseCost(amount, currency);
    if ('error' in r) return setErr(r.error);
    onSave(r.cost);
    onClose();
  };
  return (
    <div
      className="panel-subtle mt-2 grid w-full gap-2 p-2 sm:grid-cols-[9rem_7rem_1fr]"
      onKeyDown={(e) => {
        if (e.key === 'Escape') {
          e.stopPropagation();
          onClose();
        }
      }}
    >
      <Field label="예상 비용">
        <input ref={first} className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
      </Field>
      <Field label="통화 코드">
        <input className="input uppercase" maxLength={3} autoCapitalize="characters" autoComplete="off" list={listId} value={currency} onChange={(e) => setCurrency(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && save()} />
      </Field>
      <datalist id={listId}>
        {suggestions.map((c) => (
          <option key={c} value={c} />
        ))}
      </datalist>
      <div className="flex flex-wrap items-end gap-2">
        <button type="button" className="btn btn-sm btn-primary" onClick={save}>
          저장
        </button>
        {stop.cost ? (
          <button
            type="button"
            className="btn btn-sm"
            onClick={() => {
              onSave(undefined);
              onClose();
            }}
          >
            비용 지우기
          </button>
        ) : null}
        <button type="button" className="btn btn-sm" onClick={onClose}>
          취소
        </button>
      </div>
      {err ? (
        <p className="text-sm text-[var(--bad)] sm:col-span-3" role="alert">
          {err}
        </p>
      ) : null}
    </div>
  );
}

/** 통화 칸의 추천 목록: 원화, 여행지 통화, 이 여행에서 이미 쓴 통화 */
export function currencySuggestions(t: Trip): string[] {
  const own = currencyCode(t.currencyName);
  return [...new Set([HOME, ...(own ? [own] : []), ...t.stops.flatMap((s) => (s.cost ? [s.cost.currency] : [])), ...Object.keys(t.rates ?? {})])];
}
