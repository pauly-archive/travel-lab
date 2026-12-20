import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { catalogue, createTripFromPlan, createTripFromPlaces, isPlace, type CataloguePlan, type HeritagePlace } from './catalog';
import { PageHeader, Note, Section } from './ui';
import { mapLink, type Trip } from './trips';
import { API_BASE } from './sync';

export function ExplorePage({ onSave }: { onSave: (t: Trip) => void }) {
  const nav = useNavigate();
  const [plans, setPlans] = useState(catalogue);
  const [region, setRegion] = useState('전체');
  const [country, setCountry] = useState('전체');
  const [planId, setPlanId] = useState(catalogue[0].id);
  const [start, setStart] = useState('');
  const [excluded, setExcluded] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [places, setPlaces] = useState<HeritagePlace[]>([]);
  const [placeSource, setPlaceSource] = useState<{ url: string; fetchedAt: string } | null>(null);
  const [placeError, setPlaceError] = useState('');
  useEffect(() => {
    const ctl = new AbortController();
    fetch(import.meta.env.BASE_URL + 'data/places.json', { signal: ctl.signal }).then(async r => {
      if (!r.ok) throw new Error();
      const body = await r.json() as { places?: unknown[]; source?: { url?: string; fetchedAt?: string } };
      setPlaces((body.places ?? []).filter(isPlace));
      if (body.source?.url && body.source.fetchedAt) setPlaceSource({ url: body.source.url, fetchedAt: body.source.fetchedAt });
    }).catch(() => { if (!ctl.signal.aborted) setPlaceError('여행지 자료를 불러오지 못했습니다. 잠시 뒤 다시 열어 주세요.'); });
    return () => ctl.abort();
  }, []);
  useEffect(() => {
    const ctl = new AbortController();
    fetch(API_BASE + '/api/v1/catalog/travel', { signal: ctl.signal }).then(async r => {
      if (!r.ok) return;
      const body = await r.json() as { data?: CataloguePlan[] };
      if (Array.isArray(body.data) && body.data.length && body.data.every(p => typeof p.id === 'string' && Array.isArray(p.days))) setPlans(body.data);
    }).catch(() => { /* 공개 카탈로그 내장 사본을 계속 표시합니다. */ });
    return () => ctl.abort();
  }, []);
  const regions = ['전체', ...new Set([...plans.map(p => p.region), ...places.map(p => p.region)])];
  const countries = ['전체', ...[...new Set([...plans, ...places].filter(p => region === '전체' || p.region === region).map(p => p.country))].sort((a, b) => a.localeCompare(b, 'ko'))];
  const filtered = plans.filter(p => (region === '전체' || p.region === region) && (country === '전체' || p.country === country));
  const plan = filtered.find(p => p.id === planId) ?? filtered[0];
  const choose = (id: string) => { setPlanId(id); setExcluded([]); setError(''); };
  const make = () => {
    if (!plan) return;
    try {
      const selected = plan.days.map((day, i) => day.filter((_, j) => !excluded.includes(plan.id + ':' + i + ':' + j)));
      const trip = createTripFromPlan(plan, start, selected);
      onSave(trip); nav('/t/' + trip.id);
    } catch (e) { setError(e instanceof Error ? e.message : '일정을 만들지 못했습니다.'); }
  };
  const countryPlaces = country === '전체' ? [] : places.filter(p => p.country === country);
  return <>
    <PageHeader title="여행지 둘러보기" desc="나라별 추천 여행지를 보고 날짜별 일정으로 가져옵니다. 원하는 장소만 선택할 수 있습니다." />
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block"><span className="label">지역</span><select className="input" value={region} onChange={e => { setRegion(e.target.value); setCountry('전체'); choose(''); }}>{regions.map(x => <option key={x}>{x}</option>)}</select></label>
      <label className="block"><span className="label">국가</span><select className="input" value={country} onChange={e => { setCountry(e.target.value); choose(''); }}>{countries.map(x => <option key={x}>{x}</option>)}</select></label>
    </div>
    <Section title="추천 일정">
      {!filtered.length ? <p className="muted text-sm">이 나라의 편집 일정은 아직 없습니다. 아래 세계유산에서 장소를 골라 일정을 만들 수 있습니다.</p> : null}
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{filtered.map(p => <button type="button" key={p.id} aria-pressed={p.id === plan?.id} className={p.id === plan?.id ? 'btn btn-primary flex flex-col items-start text-left' : 'btn flex flex-col items-start text-left'} onClick={() => choose(p.id)}><strong>{p.title}</strong><span className="text-xs">{p.country} / {p.days.length}일 / {p.days.flat().length}곳</span></button>)}</div>
    </Section>
    {plan ? <Section title={plan.title}>
      <p className="faint text-sm">공식 관광 안내를 참고해 구성한 편집 일정입니다. 영업시간, 예약, 교통편은 여행 전 확인해 주세요. <a className="link" href={plan.source} target="_blank" rel="noreferrer">공식 관광 안내</a></p>
      {plan.days.map((day, i) => <div key={i} className="border-b border-[var(--border)] py-3"><h3 className="font-medium">{i+1}일차</h3>{day.map((name,j) => { const key=plan.id+':'+i+':'+j; return <div key={key} className="flex items-center justify-between gap-2 py-1"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!excluded.includes(key)} onChange={e => setExcluded(v => e.target.checked ? v.filter(x => x!==key) : [...v,key])} />{name}</label><a className="link text-xs" href={mapLink(plan.city+' '+name)} target="_blank" rel="noreferrer">지도</a></div>; })}</div>)}
      <div className="mt-3 flex flex-wrap items-end gap-2"><label><span className="label">여행 시작일</span><input className="input" type="date" value={start} onChange={e=>setStart(e.target.value)}/></label><button className="btn btn-primary" type="button" onClick={make}>내 여행에 추가</button></div>
      {error ? <Note tone="warn">{error}</Note> : null}
    </Section> : null}
  <HeritagePicker country={country} places={countryPlaces} source={placeSource} error={placeError} onSave={(t) => { onSave(t); nav('/t/' + t.id); }} />
  </>;
}

function HeritagePicker({ country, places, source, error, onSave }: { country: string; places: HeritagePlace[]; source: { url: string; fetchedAt: string } | null; error: string; onSave: (t: Trip) => void }) {
  const [picked, setPicked] = useState<{ country: string; ids: string[] }>({ country: '', ids: [] });
  const [days, setDays] = useState(3);
  const [start, setStart] = useState('');
  const [message, setMessage] = useState('');
  const ids = picked.country === country ? picked.ids : [];
  const toggle = (id: string, on: boolean) => setPicked({ country, ids: on ? [...ids, id] : ids.filter(x => x !== id) });
  const make = () => {
    try { onSave(createTripFromPlaces(country, places.filter(p => ids.includes(p.id)), start, days)); }
    catch (e) { setMessage(e instanceof Error ? e.message : '일정을 만들지 못했습니다.'); }
  };
  return <Section title="세계유산에서 고르기">
    {error ? <Note tone="warn">{error}</Note> : null}
    {country === '전체' ? <p className="muted text-sm">위에서 국가를 고르면 그 나라의 유네스코 세계유산 목록이 나옵니다. 고른 장소는 서로 가까운 순서로 이어 날짜별로 나눕니다.</p> : <>
      <p className="faint text-sm">{country}의 세계유산 {places.length}곳입니다. 이동 시간과 영업시간은 계산하지 않으니 여행 전에 확인해 주세요.</p>
      <div className="mt-2 grid gap-1 sm:grid-cols-2">{places.map(p => <div key={p.id} className="flex items-start justify-between gap-2 border-b border-[var(--border)] py-1">
        <label className="flex items-start gap-2 text-sm"><input type="checkbox" className="mt-1" checked={ids.includes(p.id)} onChange={e => toggle(p.id, e.target.checked)} /><span>{p.name}{p.en && p.en !== p.name ? <span className="faint block text-xs">{p.en}</span> : null}</span></label>
        <a className="link shrink-0 text-xs" href={mapLink(p.en || p.name)} target="_blank" rel="noreferrer">지도</a>
      </div>)}</div>
      <div className="mt-3 flex flex-wrap items-end gap-2">
        <label><span className="label">여행 시작일</span><input className="input" type="date" value={start} onChange={e => setStart(e.target.value)} /></label>
        <label><span className="label">여행 일수</span><input className="input w-24" type="number" min={1} max={30} value={days} onChange={e => setDays(Number(e.target.value))} /></label>
        <button className="btn btn-primary" type="button" disabled={!ids.length} onClick={make}>{ids.length}곳으로 일정 만들기</button>
      </div>
      {message ? <Note tone="warn">{message}</Note> : null}
    </>}
    {source ? <p className="faint mt-2 text-xs">출처는 <a className="link" href={source.url} target="_blank" rel="noreferrer">위키데이터 세계유산 항목</a>입니다. CC0 공개 자료이며 {source.fetchedAt}에 받았습니다. 한국어 이름이 없는 곳은 영어 이름으로 보여 줍니다.</p> : null}
  </Section>;
}
