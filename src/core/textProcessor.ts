/** Text processing utilities for the TTS pipeline. */

export const TEXT_PROCESSOR_VERSION = 'v2';

const CJK = /[\u3400-\u4dbf\u4e00-\u9fff\uf900-\ufaff\u3040-\u30ff\uac00-\ud7af]/gu;
const INVISIBLE = /[\u0000-\u001f\u007f-\u009f\u200b-\u200f\u2028-\u202f\ufeff]/gu;
const DECORATIVE = /[【】「」『』《》〈〉〔〕〖〗〘〙〚〛★☆◆◇▲△▼▽●○◎◈■□▶▷◀◁]/gu;
const DIVIDERS = /[-*=_~]{2,}/gu;
const ELLIPSIS = /(?:[…\u2026]+|\.{2,})/gu;
const WS = /\s+/gu;

const DIGITS = ['không', 'một', 'hai', 'ba', 'bốn', 'năm', 'sáu', 'bảy', 'tám', 'chín'];
const SCALES = ['', 'nghìn', 'triệu', 'tỷ', 'nghìn tỷ', 'triệu tỷ'];

function readGroup(n: number, full: boolean): string {
  const h = Math.floor(n / 100);
  const t = Math.floor((n % 100) / 10);
  const u = n % 10;
  const p: string[] = [];
  if (h > 0 || full) p.push(`${DIGITS[h]} trăm`);
  if (t > 1) {
    p.push(`${DIGITS[t]} mươi`);
    if (u === 1) p.push('mốt');
    else if (u === 4) p.push('tư');
    else if (u === 5) p.push('lăm');
    else if (u > 0) p.push(DIGITS[u]);
  } else if (t === 1) {
    p.push('mười');
    if (u === 5) p.push('lăm');
    else if (u > 0) p.push(DIGITS[u]);
  } else if (u > 0) {
    p.push(h > 0 || full ? `linh ${DIGITS[u]}` : DIGITS[u]);
  }
  return p.join(' ');
}

export function numberToVietnameseWords(num: number | bigint): string {
  let n = typeof num === 'bigint' ? num : BigInt(Math.floor(Math.abs(num)));
  if (n === 0n) return 'không';
  const groups: number[] = [];
  while (n > 0n) {
    groups.push(Number(n % 1000n));
    n /= 1000n;
  }
  const parts: string[] = [];
  for (let i = groups.length - 1; i >= 0; i--) {
    if (!groups[i]) continue;
    const words = readGroup(groups[i], i < groups.length - 1);
    if (words) parts.push(SCALES[i] ? `${words} ${SCALES[i]}` : words);
  }
  return parts.join(' ');
}

const words = (s: string) => numberToVietnameseWords(BigInt(s));

/** Expand numbers, dates, units and abbreviations for offline Piper voices. */
function normalizeForPiper(text: string): string {
  return text
    .replace(/(\d+)\s*%/g, '$1 phần trăm')
    .replace(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g, (_m, d, m, y) => `ngày ${words(d)} tháng ${words(m)} năm ${words(y)}`)
    .replace(/\b(\d{1,2})\/(\d{1,2})\b/g, (_m, d, m) => `${words(d)} phần ${words(m)}`)
    .replace(/\b(\d+)[.,](\d+)\b/g, (m, i, d) =>
      m.includes('.') && d.length === 3 ? m : `${words(i)} phẩy ${[...d].map((c) => DIGITS[+c]).join(' ')}`,
    )
    .replace(/\b\d{1,3}(?:\.\d{3})+\b/g, (m) => words(m.replace(/\./g, '')))
    .replace(/(?:^|\s)TP\.(?=\s+[A-ZÀ-Ỹ])/g, ' thành phố.')
    .replace(/(?:^|\s)TS\.(?=\s+[A-ZÀ-Ỹ])/g, ' tiến sĩ.')
    .replace(/(?:^|\s)PGS\.(?=\s+[A-ZÀ-Ỹ])/g, ' phó giáo sư.')
    .replace(/(?:^|\s)GS\.(?=\s+[A-ZÀ-Ỹ])/g, ' giáo sư.')
    .replace(/\b(\d+)\s*km\b/gi, '$1 ki lô mét')
    .replace(/\b(\d+)\s*kg\b/gi, '$1 ki lô gam')
    .replace(/\b(\d+)\s*m\b/gi, '$1 mét')
    .replace(/\b\d+\b/g, (m) => words(m));
}

/**
 * Clean translated text for synthesis. Display text is never modified; only the
 * speech text goes through here. Piper voices additionally get number expansion.
 */
export function prepareForTts(text: string, voice?: string): string {
  const raw = typeof text === 'string' ? text.trim() : '';
  if (!raw) return '';

  let s = raw
    .replace(INVISIBLE, ' ')
    .replace(DECORATIVE, ' ')
    .replace(DIVIDERS, ' ')
    .replace(CJK, ' ')
    .replace(ELLIPSIS, (m, offset, full: string) => {
      const after = full.slice(offset + m.length).trim();
      return !after || /^[”"’')\]}>.?!]/u.test(after) ? '.' : ',';
    })
    .replace(/([“"‘'])\s+/gu, '$1')
    .replace(/\s+([”"’'])/gu, '$1')
    .replace(/\s+([,.;:?!])/gu, '$1')
    .replace(/([;:?!])(?=[\p{L}\p{N}])/gu, '$1 ')
    .replace(/,(?=[^\d\s])/gu, ', ')
    .replace(/\.(?=\p{L})/gu, '. ')
    .replace(WS, ' ')
    .trim();

  if (s && (!voice || voice.toLowerCase().includes('piper'))) {
    // Only skip Piper number expansion when explicitly called with a non-Piper voice
    if (voice) s = normalizeForPiper(s).replace(WS, ' ').trim();
  }
  return s || raw;
}
