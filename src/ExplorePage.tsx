import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { catalogue, createTripFromPlan, type CataloguePlan } from './catalog';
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
  useEffect(() => {
    const ctl = new AbortController();
    fetch(API_BASE + '/api/v1/catalog/travel', { signal: ctl.signal }).then(async r => {
      if (!r.ok) return;
      const body = await r.json() as { data?: CataloguePlan[] };
      if (Array.isArray(body.data) && body.data.length && body.data.every(p => typeof p.id === 'string' && Array.isArray(p.days))) setPlans(body.data);
    }).catch(() => { /* 공개 카탈로그 내장 사본을 계속 표시합니다. */ });
    return () => ctl.abort();
  }, []);
  const regions = ['전체', ...new Set(plans.map(p => p.region))];
  const countries = ['전체', ...new Set(plans.filter(p => region === '전체' || p.region === region).map(p => p.country))];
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
  return <>
    <PageHeader title="여행지 둘러보기" desc="나라별 추천 여행지를 보고 날짜별 일정으로 가져옵니다. 원하는 장소만 선택할 수 있습니다." />
    <div className="grid gap-3 sm:grid-cols-2">
      <label className="block"><span className="label">지역</span><select className="input" value={region} onChange={e => { setRegion(e.target.value); setCountry('전체'); choose(''); }}>{regions.map(x => <option key={x}>{x}</option>)}</select></label>
      <label className="block"><span className="label">국가</span><select className="input" value={country} onChange={e => { setCountry(e.target.value); choose(''); }}>{countries.map(x => <option key={x}>{x}</option>)}</select></label>
    </div>
    <Section title="추천 일정">
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{filtered.map(p => <button type="button" key={p.id} aria-pressed={p.id === plan?.id} className={p.id === plan?.id ? 'btn btn-primary flex flex-col items-start text-left' : 'btn flex flex-col items-start text-left'} onClick={() => choose(p.id)}><strong>{p.title}</strong><span className="text-xs">{p.country} / {p.days.length}일 / {p.days.flat().length}곳</span></button>)}</div>
    </Section>
    {plan ? <Section title={plan.title}>
      <p className="faint text-sm">공식 관광 안내를 참고해 구성한 편집 일정입니다. 영업시간, 예약, 교통편은 여행 전 확인해 주세요. <a className="link" href={plan.source} target="_blank" rel="noreferrer">공식 관광 안내</a></p>
      {plan.days.map((day, i) => <div key={i} className="border-b border-[var(--border)] py-3"><h3 className="font-medium">{i+1}일차</h3>{day.map((name,j) => { const key=plan.id+':'+i+':'+j; return <div key={key} className="flex items-center justify-between gap-2 py-1"><label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={!excluded.includes(key)} onChange={e => setExcluded(v => e.target.checked ? v.filter(x => x!==key) : [...v,key])} />{name}</label><a className="link text-xs" href={mapLink(plan.city+' '+name)} target="_blank" rel="noreferrer">지도</a></div>; })}</div>)}
      <div className="mt-3 flex flex-wrap items-end gap-2"><label><span className="label">여행 시작일</span><input className="input" type="date" value={start} onChange={e=>setStart(e.target.value)}/></label><button className="btn btn-primary" type="button" onClick={make}>내 여행에 추가</button></div>
      {error ? <Note tone="warn">{error}</Note> : null}
    </Section> : null}
  </>;
}
