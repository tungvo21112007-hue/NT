import type { SiteAdapter } from './types';
import { cleanText, findNextChapterUrl as findGenericNextChapterUrl, resolveUrl } from './dom';

const CONTENT_SELECTORS = ['main[id^="c-"]', '.read-content', '.chapter-content', '.content', '[class*="content"]'];
const NOISE_SELECTORS = ['.review-count', '.comment-count', 'span.review', '[data-type="review"]'];
const SPECIFIC_NEXT_SELECTORS = [
  '[data-eid="qd_R109"]', '#j_chapterNext', '.j_chapterNext', 'a.chapter-next', 'a.next-chapter',
  'a.next-btn', '[data-eid*="next" i]', 'a[title*="下一章"]', '[data-title*="下一章"]', 'a[aria-label*="下一章"]',
];

const isQidianUrl = (url: string): boolean => { try { return /(^|\.)qidian\.com$/iu.test(new URL(url).hostname); } catch { return false; } };

function isTrailing(node: Node, root: Node): boolean {
  for (let cur: Node | null = node; cur && cur !== root; cur = cur.parentNode) {
    for (let sib = cur.nextSibling; sib; sib = sib.nextSibling) if (sib.textContent?.trim()) return false;
  }
  return true;
}

function cleanParagraph(p: HTMLParagraphElement): string {
  const clone = p.cloneNode(true) as HTMLParagraphElement;
  clone.querySelectorAll(NOISE_SELECTORS.join(',')).forEach((n) => n.remove());
  clone.querySelectorAll('span, a').forEach((c) => {
    if (/^\d+$/u.test(c.textContent?.trim() ?? '') && isTrailing(c, clone)) c.remove();
  });
  return (clone.textContent ?? '').replace(/\s*\[\s*\d+\s*\]\s*$/u, '').replace(/\s+/gu, ' ').trim();
}

function getBookId(doc: Document, url: string): string | undefined {
  try {
    const p = new URL(url);
    const id = p.pathname.match(/\/(?:chapter|book)\/(\d+)(?:\/|$)/i)?.[1] ?? p.searchParams.get('bookId');
    if (id) return id;
  } catch { /* ignore */ }
  const meta = doc.querySelector<HTMLMetaElement>('meta[name="bookId"], meta[property="og:novel:book_id"]')?.content?.trim();
  return meta || [...doc.querySelectorAll<HTMLAnchorElement>('a[href*="/book/"]')].map((a) => a.href.match(/\/book\/(\d+)(?:\/|$)/i)?.[1]).find(Boolean);
}

function buildChapterUrl(bookId: string, chapterId: string, currentUrl: string): string | null {
  const id = String(chapterId).trim();
  if (!id || id === '-1' || id === '0') return null;
  let host = 'www.qidian.com';
  try { host = new URL(currentUrl).hostname || host; } catch { /* ignore */ }
  return `https://${host}/chapter/${bookId}/${id}/`;
}

function extractNextFromSsr(obj: any, defaultBookId: string | undefined, url: string): string | null {
  if (!obj || typeof obj !== 'object') return null;
  const cands = [
    obj.pageContext?.pageProps?.chapterInfo, obj.pageContext?.pageProps?.chapterData, obj.pageContext?.chapterInfo,
    obj.pageProps?.chapterInfo, obj.pageProps?.chapterData, obj.pageProps?.pageData?.chapterInfo,
    obj.props?.pageProps?.chapterInfo, obj.props?.pageProps?.chapterData, obj.chapterInfo, obj.chapterData,
    obj.data?.chapterInfo, obj.chapter, obj,
  ].filter((c) => c && typeof c === 'object');
  const bookId = cands.map((c) => c.bookId ?? c.book_id ?? c.bid).find(Boolean)?.toString().trim() || defaultBookId;
  for (const c of cands) {
    const v = c.nextChapterId ?? c.nextChapterID ?? c.nextId ?? c.next_id ?? c.nextCid ?? c.next_cid ?? c.next ?? c.nextChapter;
    if (v !== undefined && v !== null) {
      const id = typeof v === 'object' && v.chapterId ? String(v.chapterId) : String(v).trim();
      if (bookId && /^\d+$/.test(id) && id !== '0') { const u = buildChapterUrl(bookId, id, url); if (u) return u; }
    }
    const uVal = c.nextChapterUrl ?? c.nextUrl ?? c.next_url;
    if (typeof uVal === 'string' && uVal.trim()) { const r = resolveUrl(uVal.trim(), url); if (r) return r; }
  }
  return null;
}

function resolveElNext(el: HTMLElement, bookId: string | undefined, url: string): string | null {
  const cid = el.getAttribute('data-cid') ?? el.getAttribute('data-chapterid') ?? el.getAttribute('data-chapter-id');
  if (cid && bookId) { const u = buildChapterUrl(bookId, cid, url); if (u) return u; }
  return resolveUrl(el.getAttribute('data-url') ?? el.getAttribute('data-href') ?? el.getAttribute('href'), url);
}

function findNextChapter(doc: Document, url: string): string | null {
  const defaultBookId = getBookId(doc, url);
  // Tier 1: SSR JSON & inline scripts
  for (const sel of ['script#vite-plugin-ssr_pageContext, script[id*="pageContext"]', 'script#__NEXT_DATA__']) {
    const raw = doc.querySelector<HTMLScriptElement>(sel)?.textContent;
    if (raw) { try { const u = extractNextFromSsr(JSON.parse(raw), defaultBookId, url); if (u) return u; } catch { /* ignore */ } }
  }
  for (const script of doc.querySelectorAll('script:not([src])')) {
    const text = script.textContent ?? '';
    if (!/(?:next|chapterInfo|g_data|pageContext|qd_R109)/.test(text)) continue;
    const urlM = text.match(/(?:nextChapterUrl|nextUrl|next_url)\s*[:=]\s*["']([^"']+)["']/i);
    if (urlM?.[1]) { const u = resolveUrl(urlM[1], url); if (u) return u; }
    const idM = text.match(/(?:nextChapterId|nextChapterID|nextId|next_id|next_cid|["']next["'])\s*[:=]\s*["']?(\d+)["']?/i);
    if (idM?.[1] && idM[1] !== '0') {
      const bId = text.match(/(?:bookId|book_id|bid)\s*[:=]\s*["']?([0-9a-zA-Z_-]+)["']?/i)?.[1] || defaultBookId;
      if (bId) { const u = buildChapterUrl(bId, idM[1], url); if (u) return u; }
    }
  }
  // Tier 2: Specific DOM selectors
  for (const sel of SPECIFIC_NEXT_SELECTORS) {
    for (const el of doc.querySelectorAll<HTMLElement>(sel)) { const u = resolveElNext(el, defaultBookId, url); if (u) return u; }
  }
  // Tier 3: Clickable text matching
  for (const el of doc.querySelectorAll<HTMLElement>('a, button, [role="button"], span.btn, div.btn')) {
    const label = [el.textContent, el.getAttribute('title'), el.getAttribute('data-title'), el.getAttribute('aria-label')].filter(Boolean).join(' ');
    if (/下一章|下章|下一页|next\s*chapter/iu.test(label)) { const u = resolveElNext(el, defaultBookId, url); if (u) return u; }
  }
  // Tier 4: Catalog sibling matching
  try {
    const p = new URL(url);
    const curCid = p.pathname.match(/\/chapter\/\d+\/(\d+)(?:\/|$)/i)?.[1] ?? p.searchParams.get('chapterId');
    if (curCid) {
      for (const box of doc.querySelectorAll('#j-catalog, .catalog-content, .panel-list, .chapter-list')) {
        const links = [...box.querySelectorAll<HTMLAnchorElement>('a[href], a[data-cid]')];
        const idx = links.findIndex((a) => (a.getAttribute('data-cid') ?? a.href.match(/\/chapter\/\d+\/(\d+)/)?.[1]) === curCid);
        if (idx >= 0 && links[idx + 1]) { const u = resolveElNext(links[idx + 1]!, defaultBookId, url); if (u) return u; }
      }
    }
  } catch { /* ignore */ }
  // Tier 5: Generic fallback
  return findGenericNextChapterUrl(doc, url, ['#j_chapterNext', '[data-eid="qd_R109"]']);
}

function getBookTitle(doc: Document): string | undefined {
  for (const sel of ['a[href*="/book/"]', '[class*="crumb"] a, nav a']) {
    const hit = [...doc.querySelectorAll<HTMLElement>(sel)].map((el) => cleanText(el.textContent ?? '')).find(Boolean);
    if (hit) return hit;
  }
  const parts = doc.title.replace(/[_｜|]\s*起点中文网.*$/u, '').split(/[_｜|]/u).map((p) => p.trim()).filter(Boolean);
  return parts.length > 1 ? parts[parts.length - 1] : undefined;
}

function cleanChapterTitle(doc: Document): string {
  const node = [...doc.querySelectorAll('h1, .j_chapterName, [class*="chapterName"], [class*="title"]')].find((el) => el.textContent?.trim());
  const clone = node?.cloneNode(true) as Element | undefined;
  clone?.querySelectorAll(`${NOISE_SELECTORS.join(',')}, span, a`).forEach((c) => {
    if (NOISE_SELECTORS.some((s) => c.matches(s)) || /^\d+$/u.test(c.textContent?.trim() ?? '')) c.remove();
  });
  return cleanText((clone?.textContent ?? doc.title).replace(/[\s\u00a0]+\d{1,8}\s*$/u, ''));
}

export const qidianAdapter: SiteAdapter = {
  siteKey: 'qidian',
  match: isQidianUrl,
  extract(doc, url) {
    const source = [...new Set(CONTENT_SELECTORS.flatMap((s) => [...doc.querySelectorAll(s)]))]
      .filter((el) => el.querySelector('p'))
      .sort((a, b) => b.querySelectorAll('p').length - a.querySelectorAll('p').length)[0];
    if (!source) return null;
    const content = source.cloneNode(true) as Element;
    content.querySelectorAll(NOISE_SELECTORS.join(',')).forEach((n) => n.remove());
    return {
      url, title: cleanChapterTitle(doc), bookTitle: getBookTitle(doc), bookId: getBookId(doc, url),
      paragraphs: [...content.querySelectorAll('p')].map(cleanParagraph).filter(Boolean),
      nextChapterUrl: findNextChapter(doc, url), siteKey: this.siteKey,
    };
  },
};
