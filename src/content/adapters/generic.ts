import type { ExtractionOptions, SiteAdapter } from './types';
import { cleanText, extractBookTitle, extractParagraphsFromElement, findNextChapterUrl, isAuthorNote } from './dom';

export { isAuthorNote };

const PREFERRED_CONTENT_SELECTORS = [
  '#content', '.txtnav', '#chaptercontent', '.content', '.read-content', 'article',
  '.chapter-content', '#chapter-c', '.entry-content', '.post-content', '#htmlContent', '#novelcontent',
];

const GENERIC_NOISE_SELECTORS = [
  '[class*="ads"]', '.bottem', '.bottem1', '.bottem2', '.page-nav', '.page1',
  '.con_top', '.app-guide', '.download-box',
];

const PREFERRED_NEXT_SELECTORS = [
  '#next_url', 'a#next_url', '#next-chapter', 'a#next-chapter', '.next_page a',
  '.next-page a', 'a.next', 'a.btn-next', '#next_chap', 'a#next_chap', 'a.next-chap',
];

function findContentContainer(doc: Document): Element | null {
  for (const sel of PREFERRED_CONTENT_SELECTORS) {
    const el = doc.querySelector(sel);
    if (el && (el.textContent ?? '').trim().length >= 80) return el;
  }
  let bestEl: Element | null = null;
  let bestScore = -1;
  for (const el of doc.querySelectorAll('div, article, section, main')) {
    if (el === doc.body || el.tagName === 'BODY' || el.tagName === 'HTML') continue;
    const pCount = el.querySelectorAll('p').length;
    const brCount = el.querySelectorAll('br').length;
    const textLen = (el.textContent ?? '').trim().length;
    if (pCount === 0 && brCount === 0 && textLen < 150) continue;

    let linkTextLen = 0;
    for (const a of el.querySelectorAll('a')) linkTextLen += (a.textContent ?? '').trim().length;
    if (textLen > 0 && linkTextLen / textLen > 0.4) continue;

    const score = pCount * 40 + brCount * 15 + textLen / 25 - linkTextLen * 2;
    if (score > bestScore) { bestScore = score; bestEl = el; }
  }
  return bestScore >= 100 ? bestEl : null;
}

export const findGenericNextChapterUrl = (doc: Document, currentUrl: string): string | null =>
  findNextChapterUrl(doc, currentUrl, PREFERRED_NEXT_SELECTORS);

export const genericAdapter: SiteAdapter = {
  siteKey: 'generic',
  match: () => true,
  extract(doc, url, options?: ExtractionOptions) {
    const container = findContentContainer(doc);
    if (!container) return null;
    const paragraphs = extractParagraphsFromElement(container, {
      noiseSelectors: GENERIC_NOISE_SELECTORS,
      skipAuthorNote: options?.skipAuthorNote !== false,
    });
    if (paragraphs.length === 0) return null;

    const titleEl = doc.querySelector<HTMLElement>('.bookname h1, h1, .readTitle, .chapter-title, .title, h2');
    const title = cleanText(titleEl?.textContent?.trim() ? titleEl.textContent : doc.title);
    const ogTitle = doc.querySelector<HTMLMetaElement>('meta[property="og:novel:book_name"], meta[property="og:title"]')?.content?.trim();
    const bookTitle = ogTitle ? cleanText(ogTitle) : extractBookTitle(doc, {
      breadcrumbSelector: '.breadcrumb li a, ol.breadcrumb li a, .crumbs a, .con_top a, .place a',
      breadcrumbIgnore: /home|trang chủ|index|首页|书库|分类/i,
      titleSplitRe: /[_|-]/,
      titlePartIgnore: /chương|chapter|chap|\b\d+\b|最新章节/i,
    });

    return {
      url,
      title,
      bookTitle,
      paragraphs,
      nextChapterUrl: findGenericNextChapterUrl(doc, url),
      siteKey: this.siteKey,
    };
  },
};
