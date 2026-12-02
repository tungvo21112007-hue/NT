import { createSiteAdapter } from './dom';

export const wikiDichAdapter = createSiteAdapter({
  siteKey: 'wikidich',
  hostPattern: /wikidich/i,
  contentSelector: '#bookContent, .book-content, .reading-content',
  titleSelector: '.chapter-title, h2, h3, h4',
  bookTitleSelector: '.book-info .book-title, .truyen-title, a.book-title',
  bookIdPattern: /\/truyen\/([^/]+)/i,
  noiseSelectors: ['.page-header', '.page-footer', '.nav-tabs'],
  watermarkPatterns: [/wikidich/i, /truyện\s*được\s*nhúng\s*tại\s*wikidich/i],
  nextSelectors: ['a.btn-next', 'a.bot-nav-next', 'a#next-chapter', 'a[rel="next"]'],
});
