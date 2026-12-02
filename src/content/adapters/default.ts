import { Readability } from '@mozilla/readability';
import type { ExtractionOptions, SiteAdapter } from './types';
import { cleanText, extractBookTitle, extractParagraphsFromElement, findNextChapterUrl } from './dom';

const FALLBACK_SELECTORS = [
  '#chapter-content', '.chapter-content', '#content', '.content',
  '.entry-content', '.post-content', '.reading-content', '#reading-content', 'article', 'main',
];

export const defaultAdapter: SiteAdapter = {
  siteKey: 'readability',
  match: () => true,
  extract(doc, url, options?: ExtractionOptions) {
    let paragraphs: string[] = [];
    let title = cleanText(doc.title);
    const skipAuthorNote = options?.skipAuthorNote !== false;

    try {
      const article = new Readability(doc.cloneNode(true) as Document).parse();
      if (article?.title) title = cleanText(article.title);
      if (article?.content) {
        const contentDoc = new DOMParser().parseFromString(article.content, 'text/html');
        paragraphs = extractParagraphsFromElement(contentDoc.body, { skipAuthorNote });
      }
    } catch { /* fallback to generic selectors */ }

    if (paragraphs.length < 2) {
      for (const sel of FALLBACK_SELECTORS) {
        const el = doc.querySelector<HTMLElement>(sel);
        if (el) {
          const extracted = extractParagraphsFromElement(el, { skipAuthorNote });
          if (extracted.length > paragraphs.length) { paragraphs = extracted; break; }
        }
      }
    }
    if (paragraphs.length === 0) return null;

    return {
      url,
      title,
      bookTitle: extractBookTitle(doc, {
        breadcrumbSelector: '.breadcrumb li a, ol.breadcrumb li a, nav a',
        breadcrumbIgnore: /home|trang chủ|index|novel|truyện/i,
        titleSplitRe: /[-|]/,
        titlePartIgnore: /chương|chapter|chap|\b\d+\b/i,
      }),
      paragraphs,
      nextChapterUrl: findNextChapterUrl(doc, url),
      siteKey: this.siteKey,
    };
  },
};
