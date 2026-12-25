import { useEffect, useRef, useState } from 'react';
import { conflictFile, downloadText, exportFile, importAll } from './backup';
import { onReplaced } from './store';
import { conflictBackup } from './sync';

/** 기록 내보내기와 가져오기 버튼. 바닥글과 저장 상태 화면이 같이 씁니다 */
export function BackupButtons({ withConflict = false }: { withConflict?: boolean }) {
  const input = useRef<HTMLInputElement>(null);
  const [msg, setMsg] = useState('');
  const [hasCopy, setHasCopy] = useState(() => !!conflictBackup());
  useEffect(() => {
    const check = () => setHasCopy(!!conflictBackup());
    const off = onReplaced(check);
    window.addEventListener('storage', check);
    return () => {
      off();
      window.removeEventListener('storage', check);
    };
  }, []);
  const upload = async (el: HTMLInputElement) => {
    const file = el.files?.[0];
    el.value = '';
    if (!file) return;
    let text = '';
    try {
      text = await file.text();
    } catch {
      setMsg('파일을 읽지 못했습니다.');
      return;
    }
    setMsg(importAll(text).message);
    setHasCopy(!!conflictBackup());
  };
  return (
    <div className="flex flex-wrap items-center gap-2">
      <button
        type="button"
        className="btn btn-sm"
        onClick={() => {
          downloadText(exportFile());
          setMsg('지금 보고 있는 기록을 파일로 내보냈습니다.');
        }}
      >
        기록 내보내기
      </button>
      {/* 파일 고르기 창은 숨은 입력이 열고 키보드로는 이 버튼에 닿습니다 */}
      <button type="button" className="btn btn-sm" onClick={() => input.current?.click()}>
        기록 가져오기
      </button>
      <input ref={input} type="file" accept="application/json,.json" className="hidden" tabIndex={-1} aria-hidden="true" onChange={(e) => void upload(e.currentTarget)} />
      {withConflict && hasCopy ? (
        <button
          type="button"
          className="btn btn-sm"
          onClick={() => {
            const file = conflictFile();
            if (file) downloadText(file);
          }}
        >
          충돌 사본 내려받기
        </button>
      ) : null}
      <span role="status" aria-live="polite">
        {msg}
      </span>
    </div>
  );
}
