import { useState } from 'react';
import { TravelMap, type MapPlace } from './TravelMap';
import { tripMapData } from './tripMap';
import { mapLink, type Trip } from './trips';
import { Field, Section } from './ui';

/** 여행 상세의 지도 탭: 좌표가 있는 일정을 날짜별 번호와 점선으로 보여 주고 좌표가 없는 일정은 위치 없음 목록에 둡니다 */
export function TripMapView({ t, days }: { t: Trip; days: string[] }) {
  const [day, setDay] = useState<number | null>(null);
  const data = tripMapData(t, days.length, day);
  const dayName = (d: number) => `${d + 1}일차 ${days[d] ?? ''}`.trim();
  const route: MapPlace[][] = data.days.map((d) =>
    d.items.map((i) => ({ id: i.stop.id, name: i.stop.title, lat: i.lat, lng: i.lng, label: i.label, description: `${d.day + 1}일차 ${i.n}번 ${i.stop.title}` })),
  );
  return (
    <>
      <Section title="일정 지도" aside={<span className="faint text-sm">좌표가 있는 일정 {data.located}곳</span>}>
        <div className="mb-3 max-w-xs">
          <Field label="날짜">
            <select className="select w-full" value={day ?? ''} onChange={(e) => setDay(e.target.value === '' ? null : Number(e.target.value))}>
              <option value="">모든 날</option>
              {days.map((_, i) => (
                <option key={i} value={i}>
                  {dayName(i)}
                </option>
              ))}
            </select>
          </Field>
        </div>
        {data.located ? (
          <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <TravelMap places={[]} route={route} label="일정 지도" />
            <div>
              {data.days.map((d) => (
                <div key={d.day} className="mb-3">
                  <h3 className="h3">{dayName(d.day)}</h3>
                  <ol className="mt-1 space-y-1 text-sm">
                    {d.items.map((i) => (
                      <li key={i.stop.id} className="flex items-start gap-2">
                        <span className="travel-badge" aria-hidden="true">
                          {i.label}
                        </span>
                        <span className="min-w-0">
                          <span className="sr-only">{i.n}번 </span>
                          {i.stop.time ? <span className="faint tabular-nums">{i.stop.time} </span> : null}
                          {i.stop.title}
                        </span>
                      </li>
                    ))}
                  </ol>
                </div>
              ))}
              <p className="faint text-xs">번호는 그날의 방문 순서입니다. 모든 날을 볼 때는 날짜와 순서를 함께 적습니다. 순서는 일정 탭처럼 시각 순서이고 시각이 없는 일정은 뒤에 둡니다.</p>
            </div>
          </div>
        ) : (
          <p className="muted text-sm">
            {day === null ? '좌표가 있는 일정이 없습니다.' : '이 날에는 좌표가 있는 일정이 없습니다.'} 여행지 둘러보기에서 고른 장소와 추천 일정의 일부 장소에 위키데이터 좌표가 들어 있습니다.
          </p>
        )}
      </Section>
      <Section title="위치 없음" aside={<span className="faint text-sm">{data.noLocation.length}곳</span>}>
        {data.noLocation.length ? (
          <ul className="divide-y divide-[var(--border)] border-y border-[var(--border)]">
            {data.noLocation.map((s) => (
              <li key={s.id} className="flex flex-wrap items-center gap-2 py-2 text-sm">
                <span className="faint w-32 shrink-0 text-xs">{dayName(s.day)}</span>
                <span className="min-w-0 flex-1">{s.title}</span>
                <a className="link text-xs" href={mapLink(`${s.title} ${t.place}`)} target="_blank" rel="noreferrer noopener" aria-label={`지도 검색, ${s.title}`}>
                  지도 검색
                </a>
              </li>
            ))}
          </ul>
        ) : (
          <p className="faint text-sm">{day === null ? '모든 일정에 좌표가 있습니다.' : '이 날의 모든 일정에 좌표가 있습니다.'}</p>
        )}
        <p className="faint mt-1 text-xs">좌표가 없는 일정은 지도에 표시하지 않습니다. 지도 검색은 Google 지도에서 이름으로 찾습니다.</p>
      </Section>
    </>
  );
}
