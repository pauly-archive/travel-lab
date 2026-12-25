import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { conflictFile, exportAll, exportFile, importAll, readBackup } from './backup';
import { makeBackup } from './common';
import { APP, PREFIX, isArrayOf, load, onLocalChange, save } from './store';
import { conflictBackup } from './sync';
import { isTrip, type Trip } from './trips';

const trip = (id: string): Trip => ({ id, title: id, place: '', start: '2026-12-30', end: '2026-12-31', currencyName: '', rate: null, budget: null, stops: [], expenses: [], journal: [] });
const trips = () => load<Trip[]>('trips', [], isArrayOf(isTrip));
const yes = () => true;

describe('기록 파일 공통 형식', () => {
  beforeEach(() => { localStorage.clear(); sessionStorage.clear(); });
  afterEach(() => vi.restoreAllMocks());

  it('내보낸 파일을 다시 가져오면 같은 기록이 됩니다', () => {
    save('trips', [trip('a')]);
    const now = new Date('2026-12-25T00:00:00Z');
    const file = JSON.parse(exportAll(now)) as Record<string, unknown>;
    expect(file).toEqual({ format: 'pauly-archive-backup', version: 1, app: APP, kind: 'export', exportedAt: '2026-12-25T00:00:00.000Z', data: { trips: [trip('a')] } });
    expect(exportFile(now).name).toBe('travel-lab-backup-2026-12-25.json');
    const text = exportAll();
    localStorage.clear();
    const r = importAll(text, yes);
    expect(r.ok && r.trips).toBe(1);
    expect(trips()).toEqual([trip('a')]);
  });

  it('다른 앱, 다른 버전, 깨진 JSON 은 거절하고 이유를 알려 줍니다', () => {
    save('trips', [trip('mine')]);
    const other = importAll(JSON.stringify(makeBackup('art-lab', { trips: [trip('x')] })), yes);
    expect(other.ok ? '' : other.message).toContain('다른 앱의 백업 파일입니다. (art-lab)');
    const oldOther = importAll(JSON.stringify({ app: 'cooking-lab', exportedAt: '2026-12-20T00:00:00Z', data: { trips: [] } }), yes);
    expect(oldOther.ok ? '' : oldOther.message).toContain('cooking-lab');
    const version = importAll(JSON.stringify({ ...makeBackup(APP, { trips: [] }), version: 2 }), yes);
    expect(version.ok ? '' : version.message).toContain('지원하지 않는 백업 버전');
    const broken = importAll('{', yes);
    expect(broken.ok ? '' : broken.message).toBe('JSON 파일이 아닙니다.');
    expect(trips()).toEqual([trip('mine')]);
    expect(conflictBackup()).toBeNull();
  });

  it('예전 내보내기 형식도 읽고 기기 전용 값은 가져오지 않습니다', () => {
    const old = { app: APP, exportedAt: '2026-12-20T00:00:00.000Z', data: { trips: [trip('old')], cloud: { enabled: true }, 'sync-meta': {}, 'account:x:trips': [trip('other')] } };
    const r = readBackup(JSON.stringify(old));
    expect(r.ok && r.legacy).toBe(true);
    expect(r.ok ? r.data : null).toEqual({ trips: [trip('old')] });
    expect(r.ok ? r.dropped : -1).toBe(0);
  });

  it('__proto__ 같은 키를 거르고 모양이 틀린 항목 수를 셉니다', () => {
    const text = `{"format":"pauly-archive-backup","version":1,"app":"travel-lab","kind":"export","exportedAt":"2026-12-25T00:00:00.000Z","data":{"__proto__":{"polluted":1},"constructor":[1],"trips":[${JSON.stringify(trip('ok'))},{"id":"bad"}],"unknown":[1]}}`;
    const r = readBackup(text);
    expect(r.ok ? Object.keys(r.data) : []).toEqual(['trips']);
    expect(r.ok ? r.dropped : -1).toBe(2);
    expect(({} as Record<string, unknown>).polluted).toBeUndefined();
    const done = importAll(text, yes);
    expect(done.message).toBe('여행 1개를 가져왔습니다. 모양이 맞지 않는 항목 2개는 버렸습니다.');
  });

  it('가져오기 전에 지금 기록을 충돌 사본으로 남기고 같은 키는 파일이 이깁니다', () => {
    save('trips', [trip('mine')]);
    const changed: string[] = [];
    const off = onLocalChange((k) => changed.push(k));
    let question = '';
    const r = importAll(JSON.stringify(makeBackup(APP, { trips: [trip('file')] })), (q) => { question = q; return true; });
    off();
    expect(question).toContain('지금 기록은 충돌 사본으로 남깁니다');
    expect(r.ok).toBe(true);
    expect(trips()).toEqual([trip('file')]);
    expect(changed).toContain('import');
    const copy = JSON.parse(conflictBackup() ?? '{}') as Record<string, unknown>;
    expect(copy).toMatchObject({ format: 'pauly-archive-backup', version: 1, app: APP, kind: 'conflict-backup', data: { trips: [trip('mine')] } });
    expect(conflictFile()?.name).toMatch(/^travel-lab-conflict-backup-\d{4}-\d{2}-\d{2}\.json$/);
  });

  it('취소하거나 사본을 남기지 못하면 기록을 바꾸지 않습니다', () => {
    save('trips', [trip('mine')]);
    const file = JSON.stringify(makeBackup(APP, { trips: [trip('file')] }));
    expect(importAll(file, () => false)).toMatchObject({ ok: false, reason: 'cancelled' });
    const setItem = Storage.prototype.setItem;
    vi.spyOn(Storage.prototype, 'setItem').mockImplementation(function (this: Storage, k: string, v: string) {
      if (k.endsWith('conflict-backup')) throw new DOMException('가득 참', 'QuotaExceededError');
      setItem.call(this, k, v);
    });
    expect(importAll(file, yes)).toMatchObject({ ok: false, reason: 'storage' });
    expect(trips()).toEqual([trip('mine')]);
  });

  it('예전 형식으로 남은 충돌 사본도 공통 형식 파일로 내려받습니다', () => {
    localStorage.setItem(PREFIX + 'conflict-backup', JSON.stringify({ app: APP, exportedAt: '2026-12-20T10:00:00.000Z', data: { trips: [trip('x')] } }));
    const file = conflictFile();
    expect(file?.name).toBe('travel-lab-conflict-backup-2026-12-20.json');
    expect(JSON.parse(file?.text ?? '{}')).toEqual({ format: 'pauly-archive-backup', version: 1, app: APP, kind: 'conflict-backup', exportedAt: '2026-12-20T10:00:00.000Z', data: { trips: [trip('x')] } });
  });
});
