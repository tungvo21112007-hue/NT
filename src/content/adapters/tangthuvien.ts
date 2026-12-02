import { createSiteAdapter } from './dom';

export const tangThuVienAdapter = createSiteAdapter({
  siteKey: 'tangthuvien',
  hostPattern: /tangthuvien/i,
  contentSelector: '.box-chap .box-chap-content, .box-chap, .chapter-c-content, .chapter-content, #chapter-c, .content',
  titleSelector: '.box-chap h2, h2.chapter-name, h1.chapter-title, .chapter-title, h2',
  bookTitleSelector: 'h1.truyen-title, a.book-title, .book-info h1, .truyen-title a',
  breadcrumbSelector: '.breadcrumb li a, ol.breadcrumb li a, ul.breadcrumbs li a',
  breadcrumbIgnore: /trang chủ|thể loại|danh sách/i,
  titleSplitRe: /-/,
  titlePartIgnore: /chương|tàng thư viện|tangthuvien/i,
  bookIdMetaSelectors: ['meta[name="book_id"]', 'input[name="story_id"]', '[data-story-id]', '[data-book-id]'],
  bookIdPattern: /\/doc-truyen\/([^/]+)/i,
  noiseSelectors: ['[class*="ads"]', '.box-see-more', '.truyen-author', '.donate-box', '.author-note-wrapper'],
  watermarkPatterns: [
    /tàng\s*thư\s*viện/i,
    /tangthuvien\.(?:vn|net|com)/i,
    /truyện\s*được\s*(?:copy|đăng|convert)\s*tại\s*(?:tàng\s*thư\s*viện|tangthuvien)/i,
    /chúc\s*bạn\s*đọc\s*truyện\s*vui\s*vẻ/i,
    /ủng\s*hộ\s*(?:cho\s*)?(?:converter|dịch\s*giả)/i,
  ],
  nextSelectors: ['a.btn-next', 'a#next_chap', 'a.chapter-next', 'a[onclick*="next"]', 'li.next a'],
});
