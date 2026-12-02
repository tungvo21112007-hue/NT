import { useCallback, useEffect, useRef, useState } from 'react';

export type SleepTimerOption = 'off' | 15 | 30 | 45 | 60 | 'end_of_chapter';

export function useSleepTimer({ onTriggerPause, isPlaying }: { onTriggerPause: () => void; isPlaying: boolean }) {
  const [selectedOption, setSelectedOption] = useState<SleepTimerOption>('off');
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [pendingPause, setPendingPause] = useState(false);

  const pendingRef = useRef(false);
  pendingRef.current = pendingPause;
  const pauseRef = useRef(onTriggerPause);
  pauseRef.current = onTriggerPause;

  const setTimer = useCallback((option: SleepTimerOption) => {
    setSelectedOption(option);
    setPendingPause(false);
    setRemainingSeconds(typeof option === 'number' ? option * 60 : 0);
  }, []);

  useEffect(() => {
    if (typeof selectedOption !== 'number' || !isPlaying) return;
    const id = setInterval(() => {
      setRemainingSeconds((prev) => {
        if (prev <= 1) {
          setPendingPause(true);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(id);
  }, [selectedOption, isPlaying]);

  const firePause = useCallback(() => {
    pauseRef.current();
    setSelectedOption('off');
    setPendingPause(false);
    setRemainingSeconds(0);
    return true;
  }, []);

  const checkSentenceBoundary = useCallback(() => (pendingRef.current ? firePause() : false), [firePause]);
  const checkChapterBoundary = useCallback(
    () => (selectedOption === 'end_of_chapter' || pendingRef.current ? firePause() : false),
    [selectedOption, firePause],
  );

  const formattedTime =
    selectedOption === 'off'
      ? null
      : selectedOption === 'end_of_chapter'
        ? 'Hết chương'
        : `${Math.floor(remainingSeconds / 60)}:${String(remainingSeconds % 60).padStart(2, '0')}`;

  return {
    selectedOption,
    setTimer,
    remainingSeconds,
    formattedTime,
    isTimerActive: selectedOption !== 'off',
    checkSentenceBoundary,
    checkChapterBoundary,
  };
}
