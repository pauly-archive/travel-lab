// 관광지의 좌표, 이름, 이미지 식별자는 Wikidata에서 받습니다.
// Commons 이미지의 공개 라이선스와 저작자 정보가 모두 확인될 때만 표시합니다.
import { readFileSync, writeFileSync, renameSync } from 'node:fs';
const cities = [
  ['동아시아','일본','도쿄','JPY',35.68,139.76,'Tokyo Tower|Sensō-ji|Tokyo Skytree|Meiji Shrine|Ueno Park|Shibuya Crossing|Tokyo Imperial Palace|Ginza'],
  ['동아시아','일본','오사카','JPY',34.69,135.50,'Osaka Castle|Dōtonbori|Shitennō-ji|Osaka Aquarium Kaiyukan|Umeda Sky Building|Shinsekai'],
  ['동아시아','일본','교토','JPY',35.01,135.77,'Fushimi Inari-taisha|Kinkaku-ji|Kiyomizu-dera|Arashiyama|Nijō Castle|Gion'],
  ['동아시아','대한민국','서울','KRW',37.57,126.98,'Gyeongbokgung|N Seoul Tower|Bukchon Hanok Village|National Museum of Korea|Changdeokgung|Deoksugung'],
  ['유럽','프랑스','파리','EUR',48.85,2.35,"Eiffel Tower|Louvre|Musée d'Orsay|Arc de Triomphe|Notre-Dame de Paris|Montmartre|Champs-Élysées"],
  ['유럽','영국','런던','GBP',51.50,-0.126,'British Museum|Tower of London|London Eye|Westminster Abbey|Buckingham Palace|Big Ben|Tower Bridge'],
  ['유럽','이탈리아','로마','EUR',41.90,12.49,'Colosseum|Pantheon, Rome|Roman Forum|Trevi Fountain|Spanish Steps|Borghese Gallery'],
  ['유럽','스페인','바르셀로나','EUR',41.39,2.17,'Sagrada Família|Park Güell|Casa Batlló|La Rambla, Barcelona|Gothic Quarter, Barcelona|Casa Milà'],
  ['동남아시아','싱가포르','싱가포르','SGD',1.29,103.85,'Gardens by the Bay|Marina Bay Sands|Singapore Botanic Gardens|Merlion Park|National Gallery Singapore|Buddha Tooth Relic Temple and Museum'],
  ['동남아시아','태국','방콕','THB',13.75,100.50,'Grand Palace|Wat Arun|Wat Pho|Chatuchak Weekend Market|Jim Thompson House|Wat Phra Kaew'],
  ['동남아시아','베트남','하노이','VND',21.03,105.85,'Hoàn Kiếm Lake|Temple of Literature, Hanoi|Ho Chi Minh Mausoleum|Imperial Citadel of Thăng Long|Hanoi Opera House|Vietnam Museum of Ethnology'],
  ['아메리카','미국','뉴욕','USD',40.74,-73.98,'Central Park|Statue of Liberty|Metropolitan Museum of Art|Times Square|Brooklyn Bridge|Empire State Building'],
  ['아메리카','멕시코','멕시코시티','MXN',19.43,-99.13,'Zócalo|Chapultepec|Chapultepec Castle|National Museum of Anthropology (Mexico)|Frida Kahlo Museum|Palacio de Bellas Artes'],
  ['오세아니아','오스트레일리아','시드니','AUD',-33.87,151.21,'Sydney Opera House|Sydney Harbour Bridge|Royal Botanic Garden, Sydney|Bondi Beach|Art Gallery of New South Wales|Darling Harbour'],
];
const headers = {'User-Agent':'PaulyArchiveTravelLab/1.0 (https://github.com/pauly-archive/travel-lab)'};
const get = async (host, params) => {
  const r = await fetch('https://'+host+'/w/api.php?'+new URLSearchParams({format:'json',formatversion:'2',...params}), {headers,signal:AbortSignal.timeout(45000)});
  if (!r.ok) throw new Error(host + ' HTTP ' + r.status);
  const j = await r.json(); if (j.error) throw new Error(JSON.stringify(j.error)); return j;
};
const chunks = (a,n) => Array.from({length:Math.ceil(a.length/n)},(_,i)=>a.slice(i*n,i*n+n));
const plain = s => (s||'').replace(/<[^>]*>/g,' ').replace(/&amp;/g,'&').replace(/&quot;/g,'"').replace(/&#39;|&apos;/g,"'").replace(/&nbsp;/g,' ').replace(/&#(\d+);/g,(_,n)=>String.fromCodePoint(Math.min(+n,0x10ffff))).replace(/\s+/g,' ').trim();
const priorPath='public/data/destinations.json';
const cityById = new Map();
for (const [region,country,city,currency,lat,lng,titles] of cities) {
  const data=await get('en.wikipedia.org',{action:'query',prop:'pageprops|pageimages',ppprop:'wikibase_item',piprop:'name',pilicense:'free',titles,redirects:'1'});
  for(const p of data.query.pages) if(p.pageprops?.wikibase_item) cityById.set(p.pageprops.wikibase_item,{region,country,city,currency,lat,lng,pageImage:p.pageimage});
  console.log(city,data.query.pages.filter(p=>p.pageprops?.wikibase_item).length);
}
let entities=[];
for (const ids of chunks([...cityById.keys()],25)) {
  const data=await get('www.wikidata.org',{action:'wbgetentities',ids:ids.join('|'),props:'labels|claims',languages:'ko|en'});
  entities.push(...Object.values(data.entities));
}
const places=[];
const filenames=new Map();
for(const entity of entities){
  const c=cityById.get(entity.id);
  const coords=entity.claims?.P625?.find(s=>s.rank==='preferred' && s.mainsnak?.datavalue)?.mainsnak?.datavalue?.value || entity.claims?.P625?.find(s=>s.rank!=='deprecated' && s.mainsnak?.datavalue)?.mainsnak?.datavalue?.value;
  const {latitude:lat,longitude:lng}=coords||{};
  // 동명이거나 다른 지역으로 리다이렉트된 항목은 제외합니다.
  if(!Number.isFinite(lat)||!Number.isFinite(lng)||Math.abs(lat-c.lat)>0.45||Math.abs(lng-c.lng)>0.65) {console.log('좌표 제외',entity.id,entity.labels?.en?.value,coords);continue;}
  const en=entity.labels?.en?.value;
  if(!en)continue;
  const p={id:'city-'+entity.id,wikidata:entity.id,unesco:'',name:entity.labels?.ko?.value||en,en,country:c.country,region:c.region,city:c.city,currency:c.currency,lat,lng};
  const files=[...(entity.claims?.P18||[]).filter(s=>s.rank!=='deprecated').sort((a,b)=>Number(b.rank==='preferred')-Number(a.rank==='preferred')).map(s=>s.mainsnak?.datavalue?.value).slice(0,3),c.pageImage];
  for (const file of files) if(typeof file==='string')filenames.set('File:'+file.replaceAll('_',' '),p);
  places.push(p);
}
for (const titles of chunks([...filenames.keys()],12)){
  const data=await get('commons.wikimedia.org',{action:'query',titles:titles.join('|'),prop:'imageinfo',iiprop:'url|extmetadata|mime',iiurlwidth:'960',redirects:'1'});
  const normalized = new Map([...(data.query.normalized||[]),...(data.query.redirects||[])].map(e=>[e.to,e.from]));
  for(const page of data.query.pages){
    const key=normalized.get(page.title)||page.title;
    const p=filenames.get(key)||filenames.get(normalized.get(key));
    const info=page.imageinfo?.[0], meta=info?.extmetadata;
    if(!p||p.image||!info||!meta||!['image/jpeg','image/png','image/webp'].includes(info.mime)||!info.thumburl||!info.descriptionurl)continue;
    const license=plain(meta.LicenseShortName?.value), author=plain(meta.Artist?.value), licenseUrl=meta.LicenseUrl?.value||'';
    if(!author||!license||meta.Restrictions?.value)continue;
    const cc=/^CC BY(?:-SA)? [234]\.\d$/i.test(license)&&/^https?:\/\/creativecommons\.org\/licenses\/by(?:-sa)?\/[234]\.\d\/?$/i.test(licenseUrl);
    const free=(license==='Public domain'&&meta.Copyrighted?.value==='False')||(license==='CC0'&&/^https?:\/\/creativecommons\.org\/publicdomain\/zero\/1\.0\/?$/i.test(licenseUrl));
    if(!cc&&!free)continue;
    p.image={url:info.thumburl,source:info.descriptionurl,author,license,licenseUrl:licenseUrl.replace(/^http:/,'https:')||'https://creativecommons.org/publicdomain/mark/1.0/'};
  }
}
if (places.length < cities.length*4 || cities.some(c=>places.filter(p=>p.city===c[2]).length<3) || places.filter(p=>p.image).length<places.length/2) throw new Error('수집 건수 또는 이미지가 부족해 이전 자료를 보존합니다.');
places.sort((a,b)=>a.city.localeCompare(b.city,'ko')||a.name.localeCompare(b.name,'ko'));
const previous=JSON.parse(readFileSync(priorPath,'utf8'));
const ids = new Set(places.map(p=>p.id));
if(previous.places?.some(p=>!ids.has(p.id)) || previous.places?.length>places.length || previous.places?.filter(p=>p.image).length>places.filter(p=>p.image).length) throw new Error('이전보다 장소가 줄었습니다. 자료를 검토해 주세요.');
if(JSON.stringify(previous.places)===JSON.stringify(places)) {console.log('변경 없음');process.exit(0);}
writeFileSync(priorPath+'.tmp',JSON.stringify({source:{name:'위키데이터',url:'https://www.wikidata.org/wiki/Wikidata:Licensing',license:'CC0 1.0',fetchedAt:new Date().toISOString().slice(0,10)},places},null,2)+'\n');renameSync(priorPath+'.tmp',priorPath);
console.log('완료',places.length,'장소',places.filter(p=>p.image).length,'이미지');
