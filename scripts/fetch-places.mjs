// 위키데이터(CC0)에서 유네스코 세계유산 등재 번호가 있는 대표 항목만 나라별로 받아 public/data/places.json 으로 저장합니다.
// 실행: node scripts/fetch-places.mjs
import { readFileSync, renameSync, writeFileSync } from 'node:fs';

const UA = 'TravelLabBuild/1.0 (educational static site; https://github.com/pauly-archive/travel-lab)';
const QUERY = `
SELECT ?site ?siteLabel ?enLabel ?whs ?country ?countryLabel ?continent ?coord WHERE {
  ?site wdt:P1435 wd:Q9259; wdt:P757 ?whs; wdt:P17 ?country; wdt:P625 ?coord.
  FILTER(!CONTAINS(?whs, "-"))
  ?country wdt:P30 ?continent.
  OPTIONAL { ?site rdfs:label ?enLabel FILTER(lang(?enLabel) = "en") }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "ko,en". }
}`;
// 대륙 위키데이터 ID를 화면의 지역 이름으로 바꿉니다. 동남아시아는 ASEAN 회원국 기준입니다.
const CONTINENT = { Q48: '아시아', Q46: '유럽', Q15: '아프리카', Q49: '아메리카', Q18: '아메리카', Q538: '오세아니아', Q55643: '오세아니아' };
const SEA = new Set(['Q869', 'Q881', 'Q252', 'Q928', 'Q833', 'Q424', 'Q819', 'Q836', 'Q334', 'Q921']);
const EAST = new Set(['Q884', 'Q423', 'Q17', 'Q148', 'Q865', 'Q711']);

const url = 'https://query.wikidata.org/sparql?format=json&query=' + encodeURIComponent(QUERY);
const res = await fetch(url, { headers: { 'User-Agent': UA, Accept: 'application/sparql-results+json' }, signal: AbortSignal.timeout(120000) });
if (!res.ok) throw new Error('위키데이터 응답 ' + res.status);
const rows = (await res.json()).results.bindings;
const qid = (u) => u.slice(u.lastIndexOf('/') + 1);
const byId = new Map();
for (const r of rows) {
  const id = qid(r.site.value);
  const country = qid(r.country.value);
  const m = /Point\(([-\d.]+) ([-\d.]+)\)/.exec(r.coord.value);
  if (!m || !Number.isFinite(Number(m[1])) || !Number.isFinite(Number(m[2])) || Math.abs(Number(m[1])) > 180 || Math.abs(Number(m[2])) > 90) continue;
  let region = CONTINENT[qid(r.continent.value)];
  if (!region) continue;
  if (SEA.has(country)) region = '동남아시아';
  else if (EAST.has(country)) region = '동아시아';
  const name = r.siteLabel.value;
  if (/^Q\d+$/.test(name)) continue;
  // 여러 나라에 걸친 유산은 나라마다 한 번씩 둡니다. 대륙이 여러 개인 나라는 첫 값을 씁니다.
  const key = id + ':' + country;
  byId.set(key, {
    id: 'wd-' + id + '-' + country,
    wikidata: id,
    unesco: r.whs.value,
    name,
    en: r.enLabel?.value ?? '',
    country: r.countryLabel.value,
    region,
    lat: Math.round(Number(m[2]) * 1e5) / 1e5,
    lng: Math.round(Number(m[1]) * 1e5) / 1e5,
  });
}
const places = [...byId.values()].sort((a, b) => a.region.localeCompare(b.region, 'ko') || a.country.localeCompare(b.country, 'ko') || a.name.localeCompare(b.name, 'ko'));
const out = {
  source: { name: '위키데이터 세계유산 지정 장소', url: 'https://www.wikidata.org/wiki/Q9259', license: 'CC0 1.0', fetchedAt: new Date().toISOString().slice(0, 10) },
  places,
};
const dest = new URL('../public/data/places.json', import.meta.url);
const previous = JSON.parse(readFileSync(dest, 'utf8'));
const ids = new Set(places.map(p=>p.id));
const previousCountries = new Set(previous.places.map(p=>p.country));
const countries = new Set(places.map(p=>p.country));
if (places.length < previous.places.length || countries.size < previousCountries.size || previous.places.some(p=>!ids.has(p.id))) {
  throw new Error('기존 세계유산이 누락되었습니다. 출처의 변경사항을 검토하기 전까지 이전 자료를 유지합니다.');
}
if(JSON.stringify(previous.places) === JSON.stringify(places)) {
  console.log('자료 변경 없음');
  process.exit(0);
}
const tmp = new URL('../public/data/places.json.tmp', import.meta.url);
writeFileSync(tmp, JSON.stringify(out) + '\n');
renameSync(tmp, dest);
console.log('places', places.length, 'countries', new Set(places.map((p) => p.country)).size);
