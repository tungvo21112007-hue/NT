import type { ExtensionMessage, ExtractedChapter } from '../core/types';
import { defaultAdapter } from './adapters/default';
import { qidianAdapter } from './adapters/qidian';
import { truyenFullAdapter } from './adapters/truyenfull';
import { tangThuVienAdapter } from './adapters/tangthuvien';
import { wikiDichAdapter } from './adapters/wikidich';
import { meTruyenChuAdapter } from './adapters/metruyenchu';
import { genericAdapter } from './adapters/generic';
import type { ExtractionOptions, SiteAdapter } from './adapters/types';

export const siteAdapters: SiteAdapter[] = [
  qidianAdapter, truyenFullAdapter, tangThuVienAdapter, wikiDichAdapter, meTruyenChuAdapter, genericAdapter,
];

export function extractChapter(
  doc: Document,
  url: string,
  adapters: SiteAdapter[] = siteAdapters,
  options?: ExtractionOptions,
): ExtractedChapter | null {
  const result = adapters.find((a) => a.match(url))?.extract(doc, url, options) ?? null;
  let chapter = result;
  if (!result || result.paragraphs.length < 2) {
    const fb = defaultAdapter.extract(doc, url, options);
    if (fb && fb.paragraphs.length >= (result?.paragraphs.length ?? 0)) {
      chapter = {
        ...fb,
        title: result?.title || fb.title,
        bookTitle: result?.bookTitle || fb.bookTitle,
        bookId: result?.bookId || fb.bookId,
        nextChapterUrl: result?.nextChapterUrl || fb.nextChapterUrl,
        siteKey: result?.siteKey || fb.siteKey,
      };
    }
  }
  return chapter && chapter.paragraphs.length > 0 ? { ...chapter, extractedAt: Date.now() } : null;
}

const g = globalThis as typeof globalThis & { novelVoiceExtractorInstalled?: boolean };
const isWebPage = typeof location !== 'undefined' && (location.protocol === 'http:' || location.protocol === 'https:');
if (isWebPage && !g.novelVoiceExtractorInstalled && typeof chrome !== 'undefined' && chrome.runtime?.onMessage) {
  g.novelVoiceExtractorInstalled = true;
  chrome.runtime.onMessage.addListener((msg: ExtensionMessage & { options?: ExtractionOptions }, _s, sendResponse) => {
    if (msg.type !== 'EXTRACT_CHAPTER') return false;
    let skipAuthorNote = msg.options?.skipAuthorNote;
    if (skipAuthorNote === undefined && typeof localStorage !== 'undefined') {
      try {
        const stored = localStorage.getItem('novelvoice-skip-author-note');
        if (stored === 'false') skipAuthorNote = false;
        else if (stored === 'true') skipAuthorNote = true;
      } catch { /* ignore */ }
    }
    const chapter = extractChapter(document, location.href, siteAdapters, { skipAuthorNote: skipAuthorNote !== false });
    sendResponse(chapter
      ? { type: 'EXTRACT_CHAPTER_RESULT', chapter }
      : { type: 'EXTRACT_CHAPTER_ERROR', error: 'Không tìm thấy nội dung chương trên trang này.' });
    return false;
  });
}
