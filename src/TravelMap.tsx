import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

/**
 * Leaflet 과 OpenStreetMap 표준 타일 지도
 *
 * OpenStreetMap 타일 이용 정책(https://operations.osmfoundation.org/policies/tiles/)을 따릅니다.
 * - 정해진 HTTPS 주소만 쓰고, 지도 오른쪽 아래에 저작권 표시(© OpenStreetMap contributors)를 늘 보이게 둡니다
 * - 사람이 보고 있는 화면의 타일만 브라우저가 받습니다. 미리 받기나 오프라인 저장은 하지 않습니다
 * - 브라우저 기본 User-Agent 와 Referer 를 그대로 보냅니다. Referer 를 막는 설정을 하지 않습니다
 */
export const OSM_TILE_URL = 'https://tile.openstreetmap.org/{z}/{x}/{y}.png';
export const OSM_ATTRIBUTION = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>';

export interface MapPlace {
  id: string;
  name: string;
  lat: number;
  lng: number;
  /** 지도 표시 안의 글자. 없으면 route 순서 번호를 씁니다 */
  label?: string;
  /** 화면 낭독기와 말풍선에 쓸 설명. 없으면 이름을 씁니다 */
  description?: string;
}

const reducedMotion = () => typeof window.matchMedia === 'function' && window.matchMedia('(prefers-reduced-motion: reduce)').matches;

export function TravelMap({ places, selected = [], onToggle, route = [], label = '여행지 지도' }: {
  places: MapPlace[]; selected?: string[]; onToggle?: (id: string) => void; route?: MapPlace[][]; label?: string;
}) {
  const node = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const last = useRef('');
  // 키보드로 고른 표시는 다시 그린 뒤에도 초점을 받도록 장소 id 를 기억합니다
  const refocus = useRef<string | null>(null);
  const [tileError, setTileError] = useState(false);
  useEffect(() => {
    if (!node.current) return;
    const still = reducedMotion();
    const m = L.map(node.current, { scrollWheelZoom: false, zoomControl: false, maxZoom: 19, zoomAnimation: !still, fadeAnimation: !still, markerZoomAnimation: !still }).setView([20, 0], 2);
    // 강조색 하나와 무채색 규칙에 맞춰 Leaflet 기본 표시의 국기 그림을 빼고 이름만 둡니다. OpenStreetMap 저작권 표시는 그대로 보입니다
    L.control.zoom({ zoomInTitle: '확대', zoomOutTitle: '축소' }).addTo(m);
    m.attributionControl.setPrefix('<a href="https://leafletjs.com">Leaflet</a>');
    const tiles = L.tileLayer(OSM_TILE_URL, { maxZoom: 19, attribution: OSM_ATTRIBUTION });
    tiles.on('tileerror', () => setTileError(true));
    tiles.on('tileload', () => setTileError(false));
    tiles.addTo(m);
    layer.current = L.layerGroup().addTo(m); map.current = m; last.current = '';
    const resize = new ResizeObserver(() => m.invalidateSize());
    resize.observe(node.current);
    return () => { resize.disconnect(); m.remove(); map.current = null; layer.current = null; };
  }, []);
  useEffect(() => {
    const m = map.current, group = layer.current;
    if (!m || !group) return;
    group.clearLayers();
    const unique = [...new Map([...places, ...route.flat()].map(p => [p.id, p])).values()];
    const numbering = new Map(route.flat().map((p, i) => [p.id, String(i + 1)]));
    for (const p of unique) {
      const text = p.label ?? numbering.get(p.id) ?? '';
      const active = selected.includes(p.id) || !!text;
      const width = Math.max(26, 10 + text.length * 7);
      const marker = L.marker([p.lat, p.lng], {
        title: p.description ?? p.name, alt: p.description ?? p.name,
        // 고를 수 없는 지도에서는 표시를 Tab 순서에 넣지 않습니다. 같은 내용은 지도 옆 목록에 있습니다
        keyboard: !!onToggle,
        icon: L.divIcon({className: 'travel-marker' + (active ? ' travel-marker-selected' : ''), html: text.replace(/[^0-9-]/g, ''), iconSize: [width, 26], iconAnchor: [width / 2, 13]}),
      });
      const tip = document.createElement('span');
      tip.textContent = (p.description ?? p.name) + (onToggle ? (active ? ' (선택됨)' : ' (선택하려면 누르세요)') : '');
      marker.bindTooltip(tip);
      if (onToggle) marker.on('click', () => onToggle(p.id));
      marker.addTo(group);
      // 키보드로 닿는 표시에는 장소 이름을 붙이고, 닿지 않는 표시는 화면 낭독기에서 감춥니다
      const el = marker.getElement();
      if (onToggle && el) {
        // 이름은 장소 이름만, 선택 여부는 aria-pressed 로 알립니다
        el.setAttribute('aria-label', p.description ?? p.name);
        el.setAttribute('aria-pressed', String(active));
        // Leaflet 은 팝업이 없는 표시에서 Enter 를 처리하지 않으므로 버튼처럼 Enter 와 Space 로 고르게 합니다
        el.addEventListener('keydown', (e) => {
          if (e.key !== 'Enter' && e.key !== ' ') return;
          e.preventDefault();
          refocus.current = p.id;
          onToggle(p.id);
        });
        if (refocus.current === p.id) {
          refocus.current = null;
          el.focus({ preventScroll: true });
        }
      } else el?.setAttribute('aria-hidden', 'true');
    }
    const color = getComputedStyle(document.documentElement).getPropertyValue('--accent').trim();
    for (const day of route) if (day.length > 1) L.polyline(day.map(p => L.latLng(p.lat, p.lng)), {color, dashArray: '6 6', weight: 2, interactive: false}).addTo(group);
    const key = unique.map(p => p.id+':'+p.lat+':'+p.lng).sort().join('|');
    if (key !== last.current) {
      last.current = key;
      const animate = !reducedMotion();
      if (unique.length) m.fitBounds(L.latLngBounds(unique.map(p => [p.lat,p.lng])), { padding:[30,30], maxZoom:14, animate });
      else m.setView([20,0],2,{ animate });
    }
  }, [places, selected, onToggle, route]);
  return <div>
    <div className="travel-map" ref={node} role="region" aria-label={`${label}. 방향키로 움직이고 더하기와 빼기로 확대하거나 축소합니다`} />
    <p className="faint mt-1 text-xs">지도를 확대하거나 이동할 수 있습니다. {onToggle ? '장소 표시를 누르면 선택하거나 해제합니다. ' : ''}{route.length ? '점선은 날짜별 방문 순서를 이은 직선이며 실제 이동 경로가 아닙니다. ' : ''}<a className="link" href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">지도 오류 신고</a></p>
    {tileError ? <p role="status" className="faint text-xs">지도 배경을 불러오지 못한 경우에도 장소 목록과 일정은 사용할 수 있습니다.</p> : null}
  </div>;
}
