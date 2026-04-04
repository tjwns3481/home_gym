import { useState, useEffect, useRef } from 'react';

const DEFAULT_SECONDS = 60;

function formatTime(seconds: number): string {
  const mins = Math.floor(Math.max(0, seconds) / 60);
  const secs = Math.max(0, seconds) % 60;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

export default function RestTimer() {
  const [seconds, setSeconds] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const intervalRef = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    if (isRunning) {
      intervalRef.current = setInterval(() => {
        setSeconds((prev) => {
          if (prev <= 1) {
            setIsRunning(false);
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    }
    return () => {
      if (intervalRef.current) {
        clearInterval(intervalRef.current);
        intervalRef.current = null;
      }
    };
  }, [isRunning]);

  function handleStart() {
    if (seconds === 0) {
      setSeconds(DEFAULT_SECONDS);
    }
    setIsRunning(true);
  }

  function handleStop() {
    setIsRunning(false);
  }

  function handleAdd() {
    setSeconds((prev) => prev + 10);
  }

  function handleSubtract() {
    setSeconds((prev) => Math.max(0, prev - 10));
  }

  return (
    <div className="flex flex-col gap-3 p-4 bg-zinc-800 rounded-xl">
      <div className="flex items-center justify-between">
        <span className="text-sm text-zinc-400 font-medium uppercase tracking-wider">
          Rest Timer
        </span>
      </div>

      {/* Timer display */}
      <div className="text-center">
        <span
          data-testid="rest-timer-display"
          className="text-4xl font-bold font-mono text-zinc-100 tabular-nums"
        >
          {formatTime(seconds)}
        </span>
      </div>

      {/* +/- 10s controls */}
      <div className="flex items-center justify-center gap-2">
        <button
          data-testid="rest-timer-subtract-btn"
          onClick={handleSubtract}
          className="px-3 py-1.5 rounded-lg bg-zinc-700 text-zinc-300 text-sm font-semibold hover:bg-zinc-600 transition-colors"
        >
          &minus;10s
        </button>

        {/* Start / Stop */}
        {isRunning ? (
          <button
            data-testid="rest-timer-stop-btn"
            onClick={handleStop}
            className="min-w-11 h-11 px-5 rounded-lg bg-red-600 text-white font-semibold hover:bg-red-500 transition-colors"
          >
            Stop
          </button>
        ) : (
          <button
            data-testid="rest-timer-start-btn"
            onClick={handleStart}
            className="min-w-11 h-11 px-5 rounded-lg bg-green-600 text-white font-semibold hover:bg-green-500 transition-colors"
          >
            Start
          </button>
        )}

        <button
          data-testid="rest-timer-add-btn"
          onClick={handleAdd}
          className="px-3 py-1.5 rounded-lg bg-zinc-700 text-zinc-300 text-sm font-semibold hover:bg-zinc-600 transition-colors"
        >
          +10s
        </button>
      </div>
    </div>
  );
}
