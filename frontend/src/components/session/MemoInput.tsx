import { useState, useRef, useCallback } from 'react';

interface MemoInputProps {
  sessionId: string;
  initialMemo: string | null;
  onSave: (sessionId: string, memo: string) => void;
}

const DEBOUNCE_MS = 1000;

export default function MemoInput({ sessionId, initialMemo, onSave }: MemoInputProps) {
  const [value, setValue] = useState(initialMemo ?? '');
  const [isSaving, setIsSaving] = useState(false);
  const debounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleSave = useCallback(
    (text: string) => {
      if (debounceTimer.current) {
        clearTimeout(debounceTimer.current);
      }
      debounceTimer.current = setTimeout(() => {
        setIsSaving(true);
        onSave(sessionId, text);
        // Reset saving indicator after a short delay
        setTimeout(() => setIsSaving(false), 600);
      }, DEBOUNCE_MS);
    },
    [sessionId, onSave],
  );

  function handleChange(e: React.ChangeEvent<HTMLTextAreaElement>) {
    const text = e.target.value;
    setValue(text);
    scheduleSave(text);
  }

  function handleBlur() {
    // Save immediately on blur (cancel pending debounce and save now)
    if (debounceTimer.current) {
      clearTimeout(debounceTimer.current);
      debounceTimer.current = null;
    }
    setIsSaving(true);
    onSave(sessionId, value);
    setTimeout(() => setIsSaving(false), 600);
  }

  return (
    <div className="bg-zinc-800 rounded-xl p-5 flex flex-col gap-3">
      <div className="flex items-center justify-between">
        <h3 className="text-sm font-semibold text-zinc-400 uppercase tracking-wider">
          메모
        </h3>
        {isSaving && (
          <span className="text-xs text-zinc-500" data-testid="memo-saving-indicator">
            저장 중...
          </span>
        )}
      </div>
      <textarea
        data-testid="memo-input"
        value={value}
        onChange={handleChange}
        onBlur={handleBlur}
        placeholder="이번 세션 메모를 입력하세요..."
        rows={3}
        className="bg-zinc-700 text-zinc-100 rounded-lg px-3 py-2 text-sm border border-zinc-600 focus:outline-none focus:border-zinc-400 resize-none placeholder:text-zinc-500"
      />
    </div>
  );
}
