import { createSiteAdapter } from './dom';

export const meTruyenChuAdapter = createSiteAdapter({
  siteKey: 'metruyenchu',
  hostPattern: /metruyenchu|truyencv/i,
  contentSelector: '#js-read__content, #chapter-c, .chapter-content',
  titleSelector: 'h2.nh-read__title, .chapter-title, h2',
  bookTitleSelector: 'a.truyen-title, h1.truyen-title, .truyen-info h1',
  breadcrumbSelector: '.breadcrumb li a, .nh-breadcrumb li a',
  bookIdPattern: /\/truyen\/([^/]+)/i,
  noiseSelectors: ['.nh-read__ad', '.nh-read__footer'],
  watermarkPatterns: [/mê\s*truyện\s*chữ/i, /metruyenchu/i, /truyencv/i],
  nextSelectors: ['#next-chap', 'a.btn-next', 'a[data-action="next"]', 'a[rel="next"]'],
});
