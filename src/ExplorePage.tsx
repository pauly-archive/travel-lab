import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { catalogue, createTripFromPlan, createTripFromPlaces, isPlace, mergeCatalogue, mergePlaces, routeDays, type CataloguePlan, type HeritagePlace } from './catalog';
import { PageHeader, Note, Section } from './ui';
import { TravelMap } from './TravelMap';
import { type Trip } from './trips';
import { API_BASE } from './sync';

const all = '전체';
const pageSize = 12;
const sorted = (items: string[]) => [...new Set(items)].sort((a,b) => a.localeCompare(b,'ko'));
const sourceLink = (p: HeritagePlace) => 'https://www.wikidata.org/wiki/' + p.wikidata;

function Photo({ place }: { place: HeritagePlace }) {
  const [failed, setFailed] = useState(false);
  const image = place.image;
  if (!image || failed) return <div className="place-photo grid place-content-center faint text-xs">{failed ? '사진을 불러오지 못했습니다.' : '확인된 사진이 없습니다.'}</div>;
  return <>
    <a href={image.source} target="_blank" rel="noreferrer"><img className="place-photo" src={image.url} alt={place.name} loading="lazy" decoding="async" onError={() => setFailed(true)} /></a>
    <p className="faint px-2 pt-1 text-xs break-words"><a className="link" href={image.source} target="_blank" rel="noreferrer">{image.author}</a>, <a className="link" href={image.licenseUrl} target="_blank" rel="noreferrer">{image.license}</a></p>
  </>;
}

export function ExplorePage({ onSave }: { onSave: (t: Trip) => void }) {
  const nav = useNavigate();
  const [plans, setPlans] = useState(catalogue);
  const [region, setRegion] = useState('동아시아');
  const [country, setCountry] = useState('일본');
  const [city, setCity] = useState('도쿄');
  const [category, setCategory] = useState<'city'|'heritage'>('city');
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(0);
  const [heritage, setHeritage] = useState<HeritagePlace[]>([]);
  const [destinations, setDestinations] = useState<HeritagePlace[]>([]);
  const [failures, setFailures] = useState<string[]>([]);
  const [loading, setLoading] = useState(2);
  const [picked, setPicked] = useState<Record<string,string[]>>({});
  const [days, setDays] = useState(3);
  const [start, setStart] = useState('');
  const [error, setError] = useState('');
  useEffect(() => {
    const ctl = new AbortController();
    const get = (file: string, set: (v: HeritagePlace[]) => void, label: string) => {
      fetch(import.meta.env.BASE_URL + 'data/' + file, {signal:ctl.signal}).then(async r => {
        if (!r.ok) throw new Error();
        const body = await r.json() as {places?: unknown[]};
        const valid = (body.places ?? []).filter(isPlace);
        if (!valid.length) throw new Error();
        set(valid);
      }).catch(() => { if (!ctl.signal.aborted) setFailures(v=>[...v,label]); }).finally(() => { if (!ctl.signal.aborted) setLoading(v=>v-1); });
    };
    get('places.json',setHeritage,'세계유산'); get('destinations.json',setDestinations,'도시 관광지');
    fetch(API_BASE + '/api/v1/catalog/travel', { signal: ctl.signal }).then(async r => {
      if (!r.ok) return;
      const body = await r.json() as { data?: CataloguePlan[] };
      setPlans(mergeCatalogue(body.data));
    }).catch(() => {});
    return () => ctl.abort();
  }, []);
  const places = useMemo(() => mergePlaces(destinations,heritage),[destinations,heritage]);
  const regions = [all,...sorted([...plans,...places].map(p=>p.region))];
  const countries = sorted([...plans,...places].filter(p=>region===all||p.region===region).map(p=>p.country));
  const cities = sorted(destinations.filter(p=>p.country===country).map(p=>p.city!));
  const ids = picked[country] ?? [];
  const selected = ids.map(id=>places.find(p=>p.id===id && p.country===country)).filter((p): p is HeritagePlace=>!!p);
  const preview = routeDays(selected,days);
  const countryPlaces = places.filter(p=>p.country===country);
  const matches = countryPlaces.filter(p=>(category==='heritage' ? !!p.unesco : !!p.city && (city===all||p.city===city)) && (!search.trim() || (p.name+' '+p.en+' '+(p.city||'')).toLowerCase().includes(search.trim().toLowerCase())));
  const pages = Math.max(1,Math.ceil(matches.length/pageSize));
  const currentPage = Math.min(page,pages-1);
  const visible = matches.slice(currentPage*pageSize,(currentPage+1)*pageSize);
  const chooseCountry = (next: string) => {
    setCountry(next); setCity(all); setSearch(''); setPage(0); setError('');
    setCategory(destinations.some(p=>p.country===next) ? 'city' : 'heritage');
  };
  const toggle = (id: string) => {
    setPicked(prev => { const list=prev[country]??[]; return {...prev,[country]:list.includes(id)?list.filter(x=>x!==id):[...list,id]}; });
    setError('');
  };
  const save = (t:Trip) => { onSave(t); nav('/t/'+t.id); };
  const make = () => { try { save(createTripFromPlaces(country,selected,start,days)); } catch(e) {setError(e instanceof Error?e.message:'일정을 만들지 못했습니다.');} };
  return <>
    <PageHeader title="여행지 둘러보기" desc="국가와 도시를 고른 뒤, 사진과 지도를 보며 갈 곳을 선택합니다." />
    <div className="panel p-3">
      <div className="grid gap-3 sm:grid-cols-3">
        <label><span className="label">지역</span><select className="input" value={region} onChange={e=>{const r=e.target.value;setRegion(r);const eligible=[...destinations,...places,...plans].filter(p=>r===all||p.region===r);chooseCountry(eligible[0]?.country||'');}}>{regions.map(x=><option key={x}>{x}</option>)}</select></label>
        <label><span className="label">국가</span><select className="input" value={country} onChange={e=>chooseCountry(e.target.value)}>{countries.map(x=><option key={x}>{x}</option>)}</select></label>
        <label><span className="label">도시</span><select className="input" value={city} disabled={category==='heritage'||!cities.length} onChange={e=>{setCity(e.target.value);setPage(0);}}><option>{all}</option>{cities.map(x=><option key={x}>{x}</option>)}</select></label>
      </div>
      {destinations.length ? <div className="mt-3 flex flex-wrap gap-1.5"><span className="label self-center mr-1">주요 도시</span>{sorted(destinations.filter(p=>p.region===region||region===all).map(p=>p.city!)).map(c=>{const p=destinations.find(v=>v.city===c)!;return <button type="button" className="chip" aria-pressed={category==='city'&&country===p.country&&city===c} key={c} onClick={()=>{setCountry(p.country);setCity(c);setCategory('city');setSearch('');setPage(0);setError('');}}>{c}</button>;})}</div> : null}
    </div>
    <Section title={country+' 여행지'} aside={<span className="faint text-sm">{matches.length}곳 / {selected.length}곳 선택</span>}>
      <div className="mb-3 flex flex-wrap items-center gap-2">
        <button type="button" className="chip" aria-pressed={category==='city'} onClick={()=>{setCategory('city');setPage(0);}}>도시 관광지 ({countryPlaces.filter(p=>p.city).length})</button>
        <button type="button" className="chip" aria-pressed={category==='heritage'} onClick={()=>{setCategory('heritage');setPage(0);}}>세계유산 ({countryPlaces.filter(p=>p.unesco).length})</button>
        <input className="input sm:max-w-64" type="search" aria-label="장소 검색" placeholder="장소 이름 검색" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}} />
      </div>
      {loading ? <p className="faint text-sm" role="status">여행지 자료를 불러옵니다.</p> : null}
      {failures.length ? <Note tone="warn">{failures.join(', ')} 자료를 불러오지 못했습니다. 다른 자료는 계속 사용할 수 있습니다.</Note> : null}
      <div className="grid gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)] items-start">
        <div className="min-w-0 lg:sticky lg:top-3">
          <TravelMap places={visible} selected={ids} onToggle={toggle} />
          <p className="faint text-xs mt-1">현재 목록의 장소를 지도에 표시합니다.</p>
          <div className="mt-3 panel p-3">
            {category==='city' && city!==all && matches.length ? <button type="button" className="btn w-full mb-3" onClick={()=>{setPicked(v=>({...v,[country]:[...new Set([...(v[country]??[]),...countryPlaces.filter(p=>p.city===city).map(p=>p.id)])]}));setDays(3);setError('');}}>{city} 3일 일정 자동 구성</button> : null}
            <div className="flex items-center justify-between gap-2"><h3 className="h2">선택한 장소 {selected.length}곳</h3><button type="button" className="btn btn-sm" disabled={!selected.length} onClick={()=>setPicked(v=>({...v,[country]:[]}))}>선택 비우기</button></div>
            {selected.length ? <ul className="mt-2 max-h-44 overflow-auto divide-y divide-[var(--border)]">{selected.map(p=><li key={p.id} className="flex items-center justify-between gap-2 py-1 text-sm"><span>{p.name}</span><button type="button" className="btn btn-sm" onClick={()=>toggle(p.id)} aria-label={p.name+' 선택 해제'}>빼기</button></li>)}</ul> : <p className="faint text-sm mt-2">지도 또는 장소 목록에서 여행지를 선택합니다.</p>}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <label><span className="label">여행 시작일</span><input className="input" type="date" value={start} onChange={e=>setStart(e.target.value)}/></label>
              <label><span className="label">여행 일수</span><input className="input" type="number" min={1} max={30} value={days} onChange={e=>setDays(Number(e.target.value))}/></label>
            </div>
            {selected.length ? <details className="more mt-3" open><summary>날짜별 일정 미리보기</summary><p className="faint text-xs mt-2">직선 거리를 기준으로 나눕니다. 교통편과 영업시간은 별도로 확인합니다.</p>{preview.map((d,i)=><div key={i} className="border-b border-[var(--border)] py-2 text-sm"><strong>{i+1}일차</strong><p>{d.map(p=>p.name).join(' / ')||'일정 없음'}</p></div>)}</details> : null}
            <button type="button" className="btn btn-primary mt-3 w-full" disabled={!selected.length||!start||days<1||days>30} onClick={make}>내 여행에 저장</button>
            {error ? <Note tone="warn">{error}</Note> : null}
          </div>
        </div>
        <div className="min-w-0">
          {!matches.length&&!loading ? <p className="muted text-sm">현재 조건에 맞는 장소가 없습니다. 국가 또는 자료 유형을 바꿉니다.</p> : null}
          <div className={category==='city'?'grid grid-cols-2 gap-2':'grid gap-1'}>
            {visible.map(p=><article key={p.id} className={'panel min-w-0 overflow-hidden '+(ids.includes(p.id)?'place-selected':'')}>
              {category==='city'?<Photo place={p}/>:null}
              <div className="p-2">
                <label className="flex items-start gap-2 text-sm py-1 cursor-pointer"><input type="checkbox" className="mt-1 size-4 shrink-0" checked={ids.includes(p.id)} onChange={()=>toggle(p.id)}/><span className="min-w-0"><strong>{p.name}</strong>{p.en!==p.name&&<span className="faint block text-xs">{p.en}</span>}</span></label>
                <div className="flex flex-wrap justify-between gap-1 text-xs faint"><span>{p.city||'세계유산'}</span><a className="link" href={sourceLink(p)} target="_blank" rel="noreferrer">자료 출처</a></div>
              </div>
            </article>)}
          </div>
          {pages>1?<div className="mt-2 flex justify-center items-center gap-3"><button className="btn btn-sm" disabled={currentPage===0} onClick={()=>setPage(currentPage-1)}>이전</button><span className="text-sm">{currentPage+1} / {pages}</span><button className="btn btn-sm" disabled={currentPage===pages-1} onClick={()=>setPage(currentPage+1)}>다음</button></div>:null}
        </div>
      </div>
    </Section>
    <Recommended plans={plans.filter(p=>p.country===country)} nearby={plans.filter(p=>p.country!==country&&(p.region===region||region===all))} places={places} onSave={save} />
    <details className="more mt-6"><summary>자료 출처와 이용 안내</summary><p className="faint text-sm mt-2">세계유산 {heritage.length.toLocaleString('ko-KR')}곳과 주요 도시 관광지 {destinations.length}곳은 <a className="link" href="https://www.wikidata.org/wiki/Wikidata:Licensing" target="_blank" rel="noreferrer">위키데이터 CC0 자료</a>입니다. 사진은 위키미디어 공용의 파일별 이용 조건에 따라 원본 비율로 표시합니다. 지도는 OpenStreetMap을 사용합니다. 요금, 영업시간, 예약과 이동 시간은 제공하지 않습니다.</p></details>
  </>;
}

function Recommended({ plans: own, nearby, places, onSave }: { plans: CataloguePlan[]; nearby: CataloguePlan[]; places: HeritagePlace[]; onSave: (trip: Trip)=>void }) {
  const plans = own.length ? own : nearby;
  const [id,setId]=useState('');
  const [start,setStart]=useState('');
  const [excluded,setExcluded]=useState<string[]>([]);
  const [error,setError]=useState('');
  const plan=plans.find(p=>p.id===id)??plans[0];
  if(!plan)return null;
  return <Section title={own.length ? "공식 관광 안내 기반 추천 일정" : "같은 지역의 추천 일정"}>
    {own.length ? null : <p className="faint text-sm mb-2">이 나라의 추천 일정은 아직 없습니다. 같은 지역의 다른 나라 일정을 보여 줍니다.</p>}
    <div className="flex flex-wrap gap-2">{plans.map(p=><button className="chip" aria-pressed={p.id===plan.id} key={p.id} onClick={()=>{setId(p.id);setExcluded([]);setError('');}}>{p.title}</button>)}</div>
    <div className="panel mt-2 p-3">
      <p className="faint text-sm">기존 편집 일정입니다. 원하지 않는 장소는 제외할 수 있습니다. <a className="link" href={plan.source} target="_blank" rel="noreferrer">공식 관광 안내</a></p>
      {plan.days.map((day,i)=><div key={i} className="border-b border-[var(--border)] py-2"><h3 className="h3">{i+1}일차</h3><div className="flex flex-wrap gap-x-4 gap-y-1">{day.map((name,j)=>{const key=plan.id+':'+i+':'+j;return <label className="flex items-center py-1 gap-2 text-sm" key={key}><input type="checkbox" checked={!excluded.includes(key)} onChange={e=>setExcluded(v=>e.target.checked?v.filter(x=>x!==key):[...v,key])}/>{name}</label>;})}</div></div>)}
      <div className="flex flex-wrap items-end gap-2 mt-3"><label><span className="label">여행 시작일</span><input className="input" type="date" value={start} onChange={e=>setStart(e.target.value)}/></label><button className="btn btn-primary" disabled={!start} onClick={()=>{try{const selected=plan.days.map((d,i)=>d.filter((_,j)=>!excluded.includes(plan.id+':'+i+':'+j)));if(!selected.flat().length)throw new Error('장소를 하나 이상 골라 주세요.');onSave(createTripFromPlan(plan,start,selected,places));}catch(e){setError(e instanceof Error?e.message:'일정을 만들지 못했습니다.');}}}>추천 일정 저장</button></div>
      {error?<Note tone="warn">{error}</Note>:null}
    </div>
  </Section>;
}
