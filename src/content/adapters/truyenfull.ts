import { createSiteAdapter } from './dom';

export const truyenFullAdapter = createSiteAdapter({
  siteKey: 'truyenfull',
  hostPattern: /truyenfull/i,
  contentSelector: '#chapter-c, .chapter-c, .chapter-content',
  titleSelector: 'a.chapter-title, .chapter-title, h2.chapter-title, h2',
  bookTitleSelector: 'a.truyen-title, .truyen-title, h1.truyen-title',
  titleSplitRe: /-/,
  titlePartIgnore: /chương/i,
  bookIdPattern: /^\/([^/]+)\/(?:chuong|chap|chapter)-/i,
  noiseSelectors: ['[class*="ads"]', '.text-center', '.alert', '.alert-info', '.tip'],
  watermarkPatterns: [
    /bạn\s*đang\s*đọc\s*truyện\s*(?:được\s*copy\s*tại|tại|ở)\s*truyenfull/i,
    /nguồn\s*:\s*truyenfull/i,
    /truyện\s*(?:được\s*)?convert\s*tại\s*truyenfull/i,
    /truyenfull\.(?:vn|io|com|net)/i,
    /^nguồn\s*:/i,
  ],
  nextSelectors: ['#next_chap', 'a#next_chap', '.btn-chapter[id="next_chap"]', 'a.next-chap'],
});
