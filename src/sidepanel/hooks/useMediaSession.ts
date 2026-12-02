import { useEffect } from 'react';

interface UseMediaSessionProps {
  title?: string;
  chapterTitle?: string;
  isPlaying: boolean;
  onPlay: () => void;
  onPause: () => void;
  onPrevious: () => void;
  onNext: () => void;
}

export function useMediaSession({ title, chapterTitle, isPlaying, onPlay, onPause, onPrevious, onNext }: UseMediaSessionProps) {
  useEffect(() => {
    if (typeof navigator === 'undefined' || !('mediaSession' in navigator)) return;
    const s = navigator.mediaSession;
    if (title || chapterTitle) {
      s.metadata = new MediaMetadata({ title: chapterTitle || 'Đang đọc', artist: title || 'NovelVoice', album: 'NovelVoice Audio Reader' });
    }
    s.playbackState = isPlaying ? 'playing' : 'paused';
    const handlers: [MediaSessionAction, MediaSessionActionHandler][] = [
      ['play', onPlay],
      ['pause', onPause],
      ['previoustrack', onPrevious],
      ['nexttrack', onNext],
    ];
    try {
      handlers.forEach(([a, fn]) => s.setActionHandler(a, fn));
    } catch (err) {
      console.warn('[NovelVoice MediaSession] Handler registration failed:', err);
    }
    return () => {
      try {
        handlers.forEach(([a]) => s.setActionHandler(a, null));
      } catch {
        /* no-op */
      }
    };
  }, [title, chapterTitle, isPlaying, onPlay, onPause, onPrevious, onNext]);
}
