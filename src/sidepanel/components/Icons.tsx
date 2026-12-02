import type { ReactNode } from 'react';

type IconProps = { className?: string };

function SvgIcon({ className = 'w-4 h-4', fill = 'none', stroke = 'currentColor', strokeWidth = 2, children }: IconProps & { fill?: string; stroke?: string; strokeWidth?: number; children: ReactNode }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill={fill} stroke={fill === 'none' ? stroke : 'none'} strokeWidth={strokeWidth} strokeLinecap="round" strokeLinejoin="round">
      {children}
    </svg>
  );
}

const makeIcon = (d: string | string[], opts?: { fill?: string; strokeWidth?: number }) =>
  ({ className }: IconProps) => (
    <SvgIcon className={className} fill={opts?.fill} strokeWidth={opts?.strokeWidth}>
      {(Array.isArray(d) ? d : [d]).map((p, i) => <path key={i} d={p} />)}
    </SvgIcon>
  );

export const PlayIcon = makeIcon('M8 5v14l11-7z', { fill: 'currentColor' });
export const PauseIcon = makeIcon('M6 19h4V5H6v14zm8-14v14h4V5h-4z', { fill: 'currentColor' });
export const StopIcon = makeIcon('M6 6h12v12H6z', { fill: 'currentColor' });
export const SkipBackIcon = makeIcon(['M19 20 9 12 19 4z', 'M5 19V5'], { strokeWidth: 2.2 });
export const SkipForwardIcon = makeIcon(['M5 4 15 12 5 20z', 'M19 5v14'], { strokeWidth: 2.2 });
export const SettingsIcon = makeIcon([
  'M12 15a3 3 0 1 0 0-6 3 3 0 0 0 0 6Z',
  'M19.4 15a1.65 1.65 0 0 0 .33 1.82l.06.06a2 2 0 0 1 0 2.83 2 2 0 0 1-2.83 0l-.06-.06a1.65 1.65 0 0 0-1.82-.33 1.65 1.65 0 0 0-1 1.51V21a2 2 0 0 1-4 0v-.09A1.65 1.65 0 0 0 9 19.4a1.65 1.65 0 0 0-1.82.33l-.06.06a2 2 0 1 1-2.83-2.83l.06-.06a1.65 1.65 0 0 0 .33-1.82 1.65 1.65 0 0 0-1.51-1H3a2 2 0 0 1 0-4h.09A1.65 1.65 0 0 0 4.6 9a1.65 1.65 0 0 0-.33-1.82l-.06-.06a2 2 0 1 1 2.83-2.83l.06.06a1.65 1.65 0 0 0 1.82.33H9a1.65 1.65 0 0 0 1-1.51V3a2 2 0 0 1 4 0v.09a1.65 1.65 0 0 0 1 1.51 1.65 1.65 0 0 0 1.82-.33l.06-.06a2 2 0 1 1 2.83 2.83l-.06.06a1.65 1.65 0 0 0-.33 1.82V9a1.65 1.65 0 0 0 1.51 1H21a2 2 0 0 1 0 4h-.09a1.65 1.65 0 0 0-1.51 1Z',
]);
export const BookshelfIcon = makeIcon(['M4 19.5A2.5 2.5 0 0 1 6.5 17H20', 'M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z', 'M9 7h7M9 11h5']);
export const QueueIcon = makeIcon(['M8 6h13M8 12h13M8 18h13', 'M3 6h.01M3 12h.01M3 18h.01']);
export const ArrowRightIcon = makeIcon(['M5 12h14', 'M12 5l7 7-7 7']);
export const RefreshIcon = makeIcon(['M23 4v6h-6', 'M20.49 15a9 9 0 1 1-2.12-9.36L23 10']);
export const CheckIcon = makeIcon('M20 6 9 17l-5-5');
export const CloseIcon = makeIcon('M18 6 6 18M6 6l12 12');
export const CompassIcon = makeIcon(['M12 22a10 10 0 1 0 0-20 10 10 0 0 0 0 20Z', 'M16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88z']);
export const EditIcon = makeIcon(['M12 20h9', 'M16.5 3.5a2.121 2.121 0 0 1 3 3L7 19l-4 1 1-4L16.5 3.5z']);
export const TrashIcon = makeIcon(['M3 6h18', 'M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6m3 0V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2']);
export const MoonIcon = makeIcon('M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z');
export const DownloadIcon = makeIcon(['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M7 10l5 5 5-5', 'M12 15V3']);
export const UploadIcon = makeIcon(['M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4', 'M17 8l-5-5-5 5', 'M12 3v12']);
export const BookAIcon = makeIcon(['M4 19.5v-15A2.5 2.5 0 0 1 6.5 2H20v20H6.5a2.5 2.5 0 0 1-2.5-2.5Z', 'M8 7h6M8 11h8']);
export const SunIcon = makeIcon(['M12 17a5 5 0 1 0 0-10 5 5 0 0 0 0 10Z', 'M12 1v2M12 21v2M4.22 4.22l1.42 1.42M18.36 18.36l1.42 1.42M1 12h2M21 12h2M4.22 19.78l1.42-1.42M18.36 5.64l1.42-1.42']);

export function StarIcon({ filled = false, className = 'w-4 h-4' }: IconProps & { filled?: boolean }) {
  return (
    <svg className={className} viewBox="0 0 24 24" fill={filled ? '#eab308' : 'none'} stroke={filled ? '#ca8a04' : 'currentColor'} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
    </svg>
  );
}

export function NovelVoiceLogo({ className = 'w-7 h-7' }: IconProps) {
  return (
    <svg className={className} viewBox="0 0 512 512" fill="none" xmlns="http://www.w3.org/2000/svg">
      <defs>
        <radialGradient id="nvBg" cx="50%" cy="30%" r="75%"><stop offset="0%" stopColor="#24221E" /><stop offset="60%" stopColor="#171614" /><stop offset="100%" stopColor="#0E0D0C" /></radialGradient>
        <linearGradient id="nvStem" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stopColor="#FFF0D0" /><stop offset="25%" stopColor="#F3D59B" /><stop offset="65%" stopColor="#D49B54" /><stop offset="100%" stopColor="#9E6B2B" /></linearGradient>
        <linearGradient id="nvDiag" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stopColor="#FDE8BD" /><stop offset="35%" stopColor="#D49B54" /><stop offset="70%" stopColor="#B87B32" /><stop offset="100%" stopColor="#7D5018" /></linearGradient>
        <linearGradient id="nvBd" x1="0%" y1="0%" x2="100%" y2="100%"><stop offset="0%" stopColor="#544B3D" /><stop offset="40%" stopColor="#2E2B26" /><stop offset="100%" stopColor="#1D1B18" /></linearGradient>
        <linearGradient id="nvWave" x1="0%" y1="0%" x2="100%" y2="0%"><stop offset="0%" stopColor="#D49B54" stopOpacity="0.95" /><stop offset="60%" stopColor="#F3D59B" stopOpacity="0.85" /><stop offset="100%" stopColor="#FFF0D0" stopOpacity="0.95" /></linearGradient>
      </defs>
      <rect x="16" y="16" width="480" height="480" rx="112" fill="url(#nvBg)" stroke="url(#nvBd)" strokeWidth="8" />
      <path d="M124 136a16 16 0 0 1 16-16h28a16 16 0 0 1 16 16v240a16 16 0 0 1-16 16h-28a16 16 0 0 1-16-16Z" fill="url(#nvStem)" />
      <path d="M166 142 214 122 346 360 298 384Z" fill="url(#nvDiag)" />
      <path d="M166 142 346 360" stroke="#FFF8E7" strokeWidth="4" strokeLinecap="round" opacity="0.4" />
      <path d="M328 136a16 16 0 0 1 16-16h28a16 16 0 0 1 16 16v240a16 16 0 0 1-16 16h-28a16 16 0 0 1-16-16Z" fill="url(#nvStem)" />
      <path d="M406 184c12 20 18 46 18 72s-6 52-18 72" stroke="url(#nvWave)" strokeWidth="16" strokeLinecap="round" />
      <path d="M436 210c9 14 14 30 14 46s-5 32-14 46" stroke="url(#nvWave)" strokeWidth="14" strokeLinecap="round" opacity="0.8" />
      <circle cx="358" cy="120" r="6" fill="#FFFBE8" />
    </svg>
  );
}
