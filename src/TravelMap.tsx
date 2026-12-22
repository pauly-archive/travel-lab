import { useEffect, useRef, useState } from 'react';
import L from 'leaflet';
import 'leaflet/dist/leaflet.css';

export interface MapPlace { id: string; name: string; lat: number; lng: number }

export function TravelMap({ places, selected = [], onToggle, route = [] }: {
  places: MapPlace[]; selected?: string[]; onToggle?: (id: string) => void; route?: MapPlace[][];
}) {
  const node = useRef<HTMLDivElement>(null);
  const map = useRef<L.Map | null>(null);
  const layer = useRef<L.LayerGroup | null>(null);
  const last = useRef('');
  const [tileError, setTileError] = useState(false);
  useEffect(() => {
    if (!node.current) return;
    const m = L.map(node.current, { scrollWheelZoom: false, maxZoom: 19 }).setView([20, 0], 2);
    const tiles = L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19, attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>',
    });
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
    const numbering = new Map(route.flat().map((p, i) => [p.id, i + 1]));
    for (const p of unique) {
      const active = selected.includes(p.id) || numbering.has(p.id);
      const marker = L.marker([p.lat, p.lng], {
        title: p.name, alt: p.name,
        icon: L.divIcon({className: 'travel-marker' + (active ? ' travel-marker-selected' : ''), html: numbering.has(p.id) ? String(numbering.get(p.id)) : '', iconSize: [26, 26], iconAnchor: [13, 13]}),
      });
      const label = document.createElement('span');
      label.textContent = p.name + (onToggle ? (active ? ' (선택됨)' : ' (선택하려면 누르세요)') : '');
      marker.bindTooltip(label);
      if (onToggle) marker.on('click', () => onToggle(p.id));
      marker.addTo(group);
    }
    for (const day of route) if (day.length>1) L.polyline(day.map(p => L.latLng(p.lat,p.lng)), {color: getComputedStyle(document.documentElement).getPropertyValue('--accent').trim(), dashArray:'6 6', weight:2}).addTo(group);
    const key = unique.map(p => p.id+':'+p.lat+':'+p.lng).sort().join('|');
    if (key !== last.current) {
      last.current = key;
      if (unique.length) m.fitBounds(L.latLngBounds(unique.map(p => [p.lat,p.lng])), { padding:[30,30], maxZoom:14 });
      else m.setView([20,0],2);
    }
  }, [places, selected, onToggle, route]);
  return <div>
    <div className="travel-map" ref={node} aria-label="여행지 지도" />
    <p className="faint mt-1 text-xs">지도를 확대하거나 이동할 수 있습니다. {onToggle ? '장소 표시를 누르면 선택하거나 해제합니다. ' : ''}{route.length ? '점선은 날짜별 직선 연결이며 실제 이동 경로가 아닙니다. ' : ''}<a className="link" href="https://www.openstreetmap.org/fixthemap" target="_blank" rel="noreferrer">지도 오류 신고</a></p>
    {tileError ? <p role="status" className="faint text-xs">지도 배경을 불러오지 못한 경우에도 장소 목록과 일정은 사용할 수 있습니다.</p> : null}
  </div>;
}
