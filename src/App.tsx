import { useEffect, useState } from 'react';
import { Link, Navigate, Route, Routes, useNavigate, useParams } from 'react-router-dom';
import { Layout } from './Layout';
import { LoginPage } from './LoginPage';
import { ExplorePage } from './ExplorePage';
import { StoragePage } from './StoragePage';
import { CostEditor, currencySuggestions, PlanBudget } from './PlanBudget';
import { currencyCode, formatAmounts, formatMoney, parseCost, planTotals, withCost } from './budget';
import { TripMapView } from './TripMapView';
import { startAutoSync } from './sync';
import { isArrayOf, newId, useStored } from './store';
import { icsFileName, localDate, statusLabel, tripStatus, tripToIcs } from './calendar';
import { Field, Note, PageHeader, Planned, Section, Segmented, Tabs, Tag, TextLink, tabPanelProps } from './ui';
import { isTrip, KINDS, mapLink, totals, toHome, tripDays, won, type Kind, type Trip } from './trips';

const NAV = [
  { to: '/', label: '여행지 둘러보기' },
  { to: '/trips', label: '내 여행' },
  { to: '/new', label: '새 여행' },
  { to: '/login', label: '로그인' },
  { to: '/about', label: '안내' },
];

const KIND_TONE = { 관광: 'sky', 식당: 'clay', 숙소: 'lilac', 이동: 'sand', 기타: 'stone' } as const;

export function App() {
  useEffect(() => startAutoSync(), []);
  const [trips, setTrips] = useStored<Trip[]>('trips', [], isArrayOf(isTrip));
  const upsert = (t: Trip) => setTrips((list) => (list.some((x) => x.id === t.id) ? list.map((x) => (x.id === t.id ? t : x)) : [t, ...list]));
  const remove = (id: string) => setTrips((list) => list.filter((x) => x.id !== id));
  return (
    <Layout title="Travel Lab" nav={NAV}>
      <Routes>
        <Route path="/" element={<ExplorePage onSave={upsert} />} />
        <Route path="/trips" element={<TripList trips={trips} />} />
        <Route path="/new" element={<TripForm onSave={upsert} />} />
        <Route path="/t/:id" element={<TripDetail trips={trips} onSave={upsert} remove={remove} />} />
        <Route path="/t/:id/edit" element={<EditRoute trips={trips} onSave={upsert} />} />
        <Route path="/login" element={<LoginPage />} />
        <Route path="/storage" element={<StoragePage />} />
        <Route path="/sync" element={<Navigate to="/login" replace />} />
        <Route path="/about" element={<About />} />
        <Route
          path="*"
          element={
            <>
              <h1 className="page-title">없는 화면입니다</h1>
              <p className="muted mt-2">
                주소를 확인해 주세요. <TextLink to="/trips">내 여행으로</TextLink>
              </p>
            </>
          }
        />
      </Routes>
    </Layout>
  );
}

function TripList({ trips }: { trips: Trip[] }) {
  const sorted = [...trips].sort((a, b) => b.start.localeCompare(a.start));
  const today = localDate();
  return (
    <>
      <PageHeader
        title="내 여행"
        desc="여행마다 날짜별 일정, 장소, 예산, 기록을 정리합니다. 로그인하면 내 여행이 서버에 자동 저장됩니다."
        actions={
          <Link to="/new" className="btn btn-primary">
            새 여행
          </Link>
        }
      />
      {sorted.length === 0 ? (
        <div className="panel p-4 text-sm">
          <p>아직 만든 여행이 없습니다.</p>
          <ol className="muted mt-2 list-decimal pl-5">
            <li>새 여행에서 이름, 여행지, 날짜를 적습니다.</li>
            <li>일정 탭에서 날마다 갈 곳을 적습니다.</li>
            <li>예산 탭에서 쓴 돈을 적습니다. 환율은 직접 적어야 원화로 합쳐집니다.</li>
          </ol>
        </div>
      ) : (
        <ul className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
          {sorted.map((t) => {
            const days = tripDays(t.start, t.end).length;
            const sum = totals(t).allInHome;
            return (
              <li key={t.id} className="flex flex-wrap items-center gap-3 py-2.5">
                <div className="min-w-0 flex-1">
                  <Link to={`/t/${t.id}`} className="font-medium hover:underline">
                    {t.title}
                  </Link>
                  <p className="faint text-xs">
                    {t.place} {t.start} ~ {t.end} ({days}일)
                  </p>
                  {statusLabel(tripStatus(t.start, t.end, today)) ? <p className="muted text-xs">{statusLabel(tripStatus(t.start, t.end, today))}</p> : null}
                </div>
                <span className="muted text-sm">일정 {t.stops.length}곳</span>
                <span className="muted text-sm">{sum === null ? '환율 필요' : won(sum)}</span>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}

function EditRoute({ trips, onSave }: { trips: Trip[]; onSave: (t: Trip) => void }) {
  const { id } = useParams();
  const t = trips.find((x) => x.id === id);
  return t ? <TripForm initial={t} onSave={onSave} /> : <NotFound />;
}

function NotFound() {
  return (
    <p className="muted">
      여행을 찾지 못했습니다. <TextLink to="/trips">내 여행으로</TextLink>
    </p>
  );
}

const numOrNull = (s: string) => {
  if (!s.trim()) return null;
  const n = Number(s.replace(/,/g, ''));
  return Number.isFinite(n) && n >= 0 ? n : NaN;
};

function TripForm({ initial, onSave }: { initial?: Trip; onSave: (t: Trip) => void }) {
  const nav = useNavigate();
  const [title, setTitle] = useState(initial?.title ?? '');
  const [place, setPlace] = useState(initial?.place ?? '');
  const [start, setStart] = useState(initial?.start ?? '');
  const [end, setEnd] = useState(initial?.end ?? '');
  const [currencyName, setCurrencyName] = useState(initial?.currencyName ?? '');
  const [rate, setRate] = useState(initial?.rate == null ? '' : String(initial.rate));
  const [budget, setBudget] = useState(initial?.budget == null ? '' : String(initial.budget));
  const [err, setErr] = useState('');

  const submit = () => {
    if (!title.trim()) return setErr('여행 이름을 적어 주세요.');
    const days = tripDays(start, end);
    if (!days.length) return setErr('시작일과 종료일을 바르게 골라 주세요. 종료일은 시작일과 같거나 뒤여야 합니다.');
    const r = numOrNull(rate);
    const b = numOrNull(budget);
    if (Number.isNaN(r) || Number.isNaN(b)) return setErr('환율과 예산은 0 이상의 숫자로 적어 주세요.');
    const last = days.length - 1;
    const clamp = <T extends { day: number }>(xs: T[]) => xs.map((x) => (x.day > last ? { ...x, day: last } : x));
    const t: Trip = {
      id: initial?.id ?? newId(),
      title: title.trim(),
      place: place.trim(),
      start,
      end,
      currencyName: currencyName.trim(),
      rate: r,
      budget: b,
      // 직접 넣은 통화별 환율은 고치기 화면에 없으므로 그대로 둡니다
      ...(initial?.rates ? { rates: initial.rates } : {}),
      stops: clamp(initial?.stops ?? []),
      expenses: clamp(initial?.expenses ?? []),
      journal: clamp(initial?.journal ?? []),
    };
    onSave(t);
    nav(`/t/${t.id}`);
  };

  return (
    <>
      <PageHeader title={initial ? '여행 고치기' : '새 여행'} desc="날짜를 줄이면 넘치는 날의 일정은 마지막 날로 옮겨집니다." />
      <div className="grid max-w-2xl gap-3 sm:grid-cols-2">
        <Field label="여행 이름">
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="예: 겨울 오사카" />
        </Field>
        <Field label="여행지">
          <input className="input" value={place} onChange={(e) => setPlace(e.target.value)} placeholder="예: 오사카" />
        </Field>
        <Field label="시작일">
          <input className="input" type="date" value={start} onChange={(e) => setStart(e.target.value)} />
        </Field>
        <Field label="종료일">
          <input className="input" type="date" value={end} onChange={(e) => setEnd(e.target.value)} />
        </Field>
        <Field label="여행지 통화 이름 (선택)">
          <input className="input" value={currencyName} onChange={(e) => setCurrencyName(e.target.value)} placeholder="예: JPY" />
        </Field>
        <Field label="통화 1단위가 몇 원인지 (선택)">
          <input className="input" inputMode="decimal" value={rate} onChange={(e) => setRate(e.target.value)} placeholder="은행이나 환전소에서 확인한 값" />
        </Field>
        <Field label="전체 예산 원화 (선택)">
          <input className="input" inputMode="numeric" value={budget} onChange={(e) => setBudget(e.target.value)} />
        </Field>
      </div>
      <Note>환율은 이 앱이 가져오지 않습니다. 직접 확인한 값을 적어 주세요. 비워 두면 여행지 통화 지출은 원화로 합치지 않습니다.</Note>
      <div role="alert">{err ? <Note tone="warn">{err}</Note> : null}</div>
      <div className="flex gap-2">
        <button type="button" className="btn btn-primary" onClick={submit}>
          저장
        </button>
        <button type="button" className="btn" onClick={() => nav(-1)}>
          취소
        </button>
      </div>
    </>
  );
}

type TabKey = 'plan' | 'map' | 'places' | 'money' | 'journal';

function TripDetail({ trips, onSave, remove }: { trips: Trip[]; onSave: (t: Trip) => void; remove: (id: string) => void }) {
  const { id } = useParams();
  const nav = useNavigate();
  const [tab, setTab] = useState<TabKey>('plan');
  const t = trips.find((x) => x.id === id);
  if (!t) return <NotFound />;
  const days = tripDays(t.start, t.end);
  const update = (patch: Partial<Trip>) => onSave({ ...t, ...patch });

  return (
    <>
      <PageHeader
        title={t.title}
        desc={`${t.place} ${t.start} ~ ${t.end} (${days.length}일)`}
        actions={
          <>
            <button
              type="button"
              className="btn"
              disabled={!days.length}
              title="날짜마다 장소를 적은 하루 종일 일정 파일을 내려받습니다"
              onClick={() => {
                const ics = tripToIcs(t);
                if (!ics) return;
                const url = URL.createObjectURL(new Blob([ics], { type: 'text/calendar;charset=utf-8' }));
                const a = document.createElement('a');
                a.href = url;
                a.download = icsFileName(t.start);
                a.click();
                setTimeout(() => URL.revokeObjectURL(url), 1000);
              }}
            >
              캘린더 파일
            </button>
            <Link to={`/t/${t.id}/edit`} className="btn">
              고치기
            </Link>
            <button
              type="button"
              className="btn"
              onClick={() => {
                if (confirm('이 여행의 일정, 예산, 기록을 모두 지울까요?')) {
                  remove(t.id);
                  nav('/trips');
                }
              }}
            >
              지우기
            </button>
          </>
        }
      />
      <Tabs
        id="trip"
        label="여행 내용"
        value={tab}
        onChange={setTab}
        tabs={[
          { value: 'plan', label: '일정' },
          { value: 'map', label: '지도' },
          { value: 'places', label: '장소' },
          { value: 'money', label: '예산' },
          { value: 'journal', label: '기록' },
        ]}
      />
      <div {...tabPanelProps('trip', tab)}>
      {tab === 'plan' ? <PlanTab t={t} days={days} update={update} onShowMap={() => setTab('map')} /> : null}
      {tab === 'map' ? <TripMapView t={t} days={days} /> : null}
      {tab === 'places' ? <PlacesTab t={t} days={days} /> : null}
      {tab === 'money' ? <MoneyTab t={t} days={days} update={update} /> : null}
      {tab === 'journal' ? <JournalTab t={t} days={days} update={update} /> : null}
      </div>
    </>
  );
}

const dayLabel = (days: string[], i: number) => `${i + 1}일차 ${days[i] ?? ''}`;

function DaySelect({ days, value, onChange }: { days: string[]; value: number; onChange: (n: number) => void }) {
  return (
    <select className="select" value={value} onChange={(e) => onChange(Number(e.target.value))}>
      {days.map((_, i) => (
        <option key={i} value={i}>
          {dayLabel(days, i)}
        </option>
      ))}
    </select>
  );
}

function PlanTab({ t, days, update, onShowMap }: { t: Trip; days: string[]; update: (p: Partial<Trip>) => void; onShowMap: () => void }) {
  const [day, setDay] = useState(0);
  const [time, setTime] = useState('');
  const [title, setTitle] = useState('');
  const [kind, setKind] = useState<Kind>('관광');
  const [memo, setMemo] = useState('');
  const [costAmount, setCostAmount] = useState('');
  const [costCurrency, setCostCurrency] = useState(() => currencyCode(t.currencyName) ?? 'KRW');
  const [err, setErr] = useState('');
  const [editing, setEditing] = useState<string | null>(null);
  const suggestions = currencySuggestions(t);
  const dayCosts = new Map(planTotals(t).byDay.map((g) => [g.key, g.amounts]));
  const order = planTotals(t).currencies;
  const add = () => {
    if (!title.trim()) return setErr('갈 곳이나 할 일을 적어 주세요.');
    const c = parseCost(costAmount, costCurrency);
    if ('error' in c) return setErr(c.error);
    update({ stops: [...t.stops, { id: newId(), day, time, title: title.trim(), kind, memo: memo.trim(), ...(c.cost ? { cost: c.cost } : {}) }] });
    setTitle('');
    setMemo('');
    setTime('');
    setCostAmount('');
    setErr('');
  };
  const located = t.stops.filter((s) => s.location).length;
  return (
    <>
      {located ? (
        <p className="muted text-sm">
          좌표가 있는 일정 {located}곳은{' '}
          <button type="button" className="link" onClick={onShowMap}>
            지도 탭
          </button>
          에서 날짜별 번호와 선으로 봅니다.
        </p>
      ) : null}
      <div className="panel grid gap-3 p-3 sm:grid-cols-[auto_auto_1fr] mt-4">
        <Field label="날짜">
          <DaySelect days={days} value={day} onChange={setDay} />
        </Field>
        <Field label="시간 (선택)">
          <input className="input" type="time" value={time} onChange={(e) => setTime(e.target.value)} />
        </Field>
        <Field label="갈 곳이나 할 일">
          <input className="input" value={title} onChange={(e) => setTitle(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        </Field>
        <Field label="종류" className="sm:col-span-2" group>
          <Segmented size="sm" value={kind} onChange={setKind} options={KINDS.map((k) => ({ value: k, label: k }))} />
        </Field>
        <Field label="메모 (선택)">
          <input className="input" value={memo} onChange={(e) => setMemo(e.target.value)} />
        </Field>
        <Field label="예상 비용 (선택)">
          <input className="input" inputMode="decimal" value={costAmount} onChange={(e) => setCostAmount(e.target.value)} placeholder="예: 1500" />
        </Field>
        <Field label="통화 코드">
          <input className="input uppercase" maxLength={3} autoCapitalize="characters" autoComplete="off" list="plan-currencies" value={costCurrency} onChange={(e) => setCostCurrency(e.target.value)} />
        </Field>
        <datalist id="plan-currencies">
          {suggestions.map((c) => (
            <option key={c} value={c} />
          ))}
        </datalist>
        <p className="faint self-end text-xs">KRW, JPY, EUR 같은 세 글자 코드로 적습니다. 원화 합계에 쓰는 환율은 예산 탭에서 직접 넣습니다.</p>
        {err ? (
          <p className="text-sm text-[var(--bad)] sm:col-span-3" role="alert">
            {err}
          </p>
        ) : null}
        <div className="sm:col-span-3">
          <button type="button" className="btn btn-primary" onClick={add}>
            일정 추가
          </button>
        </div>
      </div>
      {days.map((d, i) => {
        const items = t.stops.filter((s) => s.day === i).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
        return (
          <Section key={d} title={dayLabel(days, i)} aside={dayCosts.has(i) ? <span className="faint text-xs">예상 {formatAmounts(dayCosts.get(i)!, order)}</span> : undefined}>
            {items.length === 0 ? (
              <p className="faint text-sm">일정이 없습니다.</p>
            ) : (
              <ul className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
                {items.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                    <span className="faint w-12">{s.time || '시간 미정'}</span>
                    <Tag tone={KIND_TONE[s.kind]}>{s.kind}</Tag>
                    {/* 좁은 화면에서는 이름 칸이 10rem 보다 좁아지지 않도록 비용과 버튼을 다음 줄로 넘깁니다 */}
                    <span className="min-w-0 flex-1 basis-40">
                      {s.title}
                      {s.memo ? <span className="muted">, {s.memo}</span> : null}
                      {s.location ? <a className="link text-xs ml-2" href={s.location.source} target="_blank" rel="noreferrer">장소 출처</a> : null}
                      {s.source ? <a className="link text-xs ml-2" href={s.source} target="_blank" rel="noreferrer">일정 출처</a> : null}
                    </span>
                    <span className="ml-auto flex items-center gap-2">
                    {s.cost ? <span className="text-xs tabular-nums">예상 {formatMoney(s.cost.amount, s.cost.currency)}</span> : null}
                    <button type="button" id={`cost-${s.id}`} className="btn btn-sm" aria-expanded={editing === s.id} aria-label={`비용 ${s.cost ? '고치기' : '넣기'}, ${s.title}`} onClick={() => setEditing(editing === s.id ? null : s.id)}>
                      비용
                    </button>
                    <a className="link text-xs" href={mapLink(s.location ? s.location.lat+','+s.location.lng : `${s.title} ${t.place}`)} target="_blank" rel="noreferrer noopener" aria-label={`지도 검색, ${s.title}`}>
                      지도
                    </a>
                    <button type="button" className="btn btn-sm" aria-label={`지우기, ${s.title}`} onClick={() => update({ stops: t.stops.filter((x) => x.id !== s.id) })}>
                      지우기
                    </button>
                    </span>
                    {editing === s.id ? (
                      <CostEditor
                        stop={s}
                        defaultCurrency={currencyCode(t.currencyName) ?? 'KRW'}
                        suggestions={suggestions}
                        onSave={(cost) => update({ stops: t.stops.map((x) => (x.id === s.id ? withCost(x, cost) : x)) })}
                        onClose={() => {
                          setEditing(null);
                          setTimeout(() => document.getElementById(`cost-${s.id}`)?.focus(), 0);
                        }}
                      />
                    ) : null}
                  </li>
                ))}
              </ul>
            )}
          </Section>
        );
      })}
    </>
  );
}

function PlacesTab({ t, days }: { t: Trip; days: string[] }) {
  const [kind, setKind] = useState<Kind | ''>('');
  const items = t.stops.filter((s) => (!kind || s.kind === kind) && s.kind !== '이동');
  return (
    <>
      <p className="muted mb-3 text-sm">일정에 적은 장소를 종류별로 모았습니다. 좌표가 확인된 장소는 일정 지도에서 볼 수 있습니다. 외부 지도 검색도 가능합니다.</p>
      <Segmented size="sm" value={kind} onChange={setKind} options={[{ value: '', label: '전체' }, ...KINDS.filter((k) => k !== '이동').map((k) => ({ value: k, label: k }))]} />
      {items.length === 0 ? (
        <p className="faint mt-3 text-sm">장소가 없습니다. 일정 탭에서 추가해 주세요.</p>
      ) : (
        <ul className="mt-3 divide-y divide-[var(--border)] border-y border-[var(--border)]">
          {items.map((s) => (
            <li key={s.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
              <Tag tone={KIND_TONE[s.kind]}>{s.kind}</Tag>
              <span className="min-w-0 flex-1">{s.title}</span>
              <span className="faint text-xs">{dayLabel(days, s.day)}</span>
              <a className="link text-xs" href={mapLink(s.location ? s.location.lat+','+s.location.lng : `${s.title} ${t.place}`)} target="_blank" rel="noreferrer noopener">
                지도
              </a>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

function MoneyTab({ t, days, update }: { t: Trip; days: string[]; update: (p: Partial<Trip>) => void }) {
  const [day, setDay] = useState(0);
  const [label, setLabel] = useState('');
  const [amount, setAmount] = useState('');
  const [currency, setCurrency] = useState<'local' | 'home'>(t.currencyName ? 'local' : 'home');
  const [kind, setKind] = useState<Kind>('식당');
  const sum = totals(t);
  const cur = t.currencyName || '여행지 통화';
  const add = () => {
    const n = Number(amount.replace(/,/g, ''));
    if (!label.trim() || !Number.isFinite(n) || n < 0) return;
    update({ expenses: [...t.expenses, { id: newId(), day, label: label.trim(), amount: n, currency, kind }] });
    setLabel('');
    setAmount('');
  };
  return (
    <>
      <PlanBudget t={t} days={days} update={update} />
      <Section title="지출">
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="panel p-3">
          <p className="faint text-xs">원화 지출</p>
          <p className="text-lg">{won(sum.home)}</p>
        </div>
        <div className="panel p-3">
          <p className="faint text-xs">{cur} 지출</p>
          <p className="text-lg">{sum.local.toLocaleString('ko-KR')}</p>
        </div>
        <div className="panel p-3">
          <p className="faint text-xs">원화로 합친 값{t.budget !== null ? ` / 예산 ${won(t.budget)}` : ''}</p>
          <p className="text-lg">{sum.allInHome === null ? '환율을 적어 주세요' : won(sum.allInHome)}</p>
        </div>
      </div>
      {t.rate !== null ? (
        <p className="faint mt-2 text-xs">
          적어 둔 환율: {cur} 1 = {t.rate}원. 바꾸려면 고치기를 눌러 주세요.
        </p>
      ) : null}
      <div className="panel mt-4 grid gap-3 p-3 sm:grid-cols-[auto_1fr_8rem]">
        <Field label="날짜">
          <DaySelect days={days} value={day} onChange={setDay} />
        </Field>
        <Field label="내용">
          <input className="input" value={label} onChange={(e) => setLabel(e.target.value)} />
        </Field>
        <Field label="금액">
          <input className="input" inputMode="decimal" value={amount} onChange={(e) => setAmount(e.target.value)} onKeyDown={(e) => e.key === 'Enter' && add()} />
        </Field>
        <Field label="통화" group>
          <Segmented size="sm" value={currency} onChange={setCurrency} options={[{ value: 'local', label: cur }, { value: 'home', label: '원화' }]} />
        </Field>
        <Field label="종류" className="sm:col-span-2" group>
          <Segmented size="sm" value={kind} onChange={setKind} options={KINDS.map((k) => ({ value: k, label: k }))} />
        </Field>
        <div className="sm:col-span-3">
          <button type="button" className="btn btn-primary" onClick={add}>
            지출 추가
          </button>
        </div>
      </div>
      </Section>
      {t.expenses.length ? (
        <>
          <Section title="종류별 (원화)">
            <ul className="grid gap-1 text-sm sm:grid-cols-5">
              {KINDS.map((k) => (
                <li key={k} className="flex justify-between gap-2 border-b border-[var(--border)] py-1">
                  <span className="muted">{k}</span>
                  <span>{won(sum.byKind[k])}</span>
                </li>
              ))}
            </ul>
            {sum.allInHome === null ? <p className="faint mt-1 text-xs">환율이 없어서 {cur} 지출은 빠져 있습니다.</p> : null}
          </Section>
          <Section title="지출 목록">
            <ul className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
              {[...t.expenses]
                .sort((a, b) => a.day - b.day)
                .map((e) => {
                  const h = toHome(e, t.rate);
                  return (
                    <li key={e.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                      <span className="faint w-14 text-xs">{e.day + 1}일차</span>
                      <Tag tone={KIND_TONE[e.kind]}>{e.kind}</Tag>
                      <span className="min-w-0 flex-1">{e.label}</span>
                      <span>{e.currency === 'home' ? won(e.amount) : `${e.amount.toLocaleString('ko-KR')} ${cur}`}</span>
                      {e.currency === 'local' && h !== null ? <span className="faint text-xs">{won(h)}</span> : null}
                      <button type="button" className="btn btn-sm" onClick={() => update({ expenses: t.expenses.filter((x) => x.id !== e.id) })}>
                        지우기
                      </button>
                    </li>
                  );
                })}
            </ul>
          </Section>
        </>
      ) : null}
    </>
  );
}

function JournalTab({ t, days, update }: { t: Trip; days: string[]; update: (p: Partial<Trip>) => void }) {
  const [day, setDay] = useState(0);
  const [text, setText] = useState('');
  const add = () => {
    if (!text.trim()) return;
    update({ journal: [...t.journal, { id: newId(), day, text: text.trim() }] });
    setText('');
  };
  return (
    <>
      <div className="panel grid gap-3 p-3">
        <Field label="날짜">
          <DaySelect days={days} value={day} onChange={setDay} />
        </Field>
        <Field label="기록">
          <textarea className="input min-h-24" value={text} onChange={(e) => setText(e.target.value)} placeholder="오늘 본 것, 먹은 것, 다음에 다시 하고 싶은 것" />
        </Field>
        <div>
          <button type="button" className="btn btn-primary" onClick={add}>
            기록 추가
          </button>
        </div>
      </div>
      {days.map((d, i) => {
        const items = t.journal.filter((j) => j.day === i);
        if (!items.length) return null;
        return (
          <Section key={d} title={dayLabel(days, i)}>
            {items.map((j) => (
              <div key={j.id} className="flex items-start gap-2 border-b border-[var(--border)] py-2 text-sm">
                <p className="min-w-0 flex-1 leading-6 whitespace-pre-wrap">{j.text}</p>
                <button type="button" className="btn btn-sm" onClick={() => update({ journal: t.journal.filter((x) => x.id !== j.id) })}>
                  지우기
                </button>
              </div>
            ))}
          </Section>
        );
      })}
    </>
  );
}

function About() {
  return (
    <>
      <PageHeader title="안내" desc="Travel Lab 이 지금 하는 일과 앞으로 할 일입니다." />
      <Section title="지금 되는 것">
        <ul className="list-disc space-y-1 pl-5 text-sm">
          <li>여행 만들기와 날짜별 일정</li>
          <li>관광지, 식당, 숙소 장소 모아 보기와 Google 지도 검색 링크</li>
          <li>지출 기록과 원화 합계. 환율은 직접 적은 값만 씁니다</li>
          <li>날짜별 여행 기록</li>
          <li>출발까지 남은 날 표시와 캘린더 파일 내보내기</li>
          <li>기록 파일로 내보내기와 불러오기</li>
          <li>구글 로그인과 자동 동기화, 회원 탈퇴. 로그인하지 않아도 모든 기능이 동작합니다</li>
        </ul>
      </Section>
      <Section title="앞으로">
        <Planned title="이메일 계정" phase="이메일 계정 서버 연결 뒤" items={['이메일 회원가입과 로그인', '가입 확인 메일']} />
      </Section>
    </>
  );
}
