import type { SiteAdapter } from './types';

const NOISE_TAGS = ['script', 'style', 'noscript', 'iframe', 'svg', 'canvas', 'template'];
const COMMON_NOISE = [
  '.ads', '.ads-holder', '.adsbygoogle', '.advertisement', '.ad-box', '[id^="ads"]', '[class*="adsbygoogle"]',
  '.banner', '.comment', '.comments', '.review', '.reviews', '.social-share', '.share-box',
  '.footer-nav', '.chapter-nav', '.pagination', '.nav-chapters', '[style*="display: none"]', '[style*="display:none"]',
];
const NEXT_RE = /(?:chương\s*(?:sau|tiếp|kế)|tiếp\s*theo|kế\s*tiếp|chap\s*(?:sau|tiếp|kế)|next(?:\s+chapter)?|下一章|下章|下一页|下页)/i;
const NEXT_CLS_RE = /(?:next[-_]?(?:chap(?:ter)?|page)?|btn[-_]?next)/i;
const NOTE_RE = /^(?:PS|P\.S|PS[：:]|ps[：:]|P\.S[：:]|作者说[：:]?|作者有话说[：:]?|求月票|求推荐票|求收藏|求订阅|Lời tác giả[：:]?|Ghi chú tác giả[：:]?|Tác giả có lời)/i;
const NOTE_END_RE = /^(?:求(?:月票|推荐票|收藏|订阅|打赏)[!！~～]?|（本章完）|\(本章完\)|【本章完】|完|\[本章完\])$/i;

export const isAuthorNote = (p: string): boolean => { const t = p.trim(); return NOTE_RE.test(t) || NOTE_END_RE.test(t); };
export const cleanText = (s: string): string => s.replace(/[\u200B-\u200D\uFEFF]/g, '').replace(/\u00A0/g, ' ').replace(/\s+/g, ' ').trim();

export function resolveUrl(href: string | null | undefined, currentUrl: string): string | null {
  const t = href?.trim();
  if (!t || t === '#' || t.startsWith('javascript:')) return null;
  try {
    const r = new URL(t, currentUrl), b = new URL(currentUrl);
    if (r.protocol !== 'http:' && r.protocol !== 'https:') return null;
    return r.origin === b.origin && r.pathname === b.pathname && r.search === b.search ? null : r.href;
  } catch { return null; }
}

export function extractParagraphsFromElement(
  container: Element,
  opts?: { noiseSelectors?: string[]; watermarkPatterns?: RegExp[]; skipAuthorNote?: boolean },
): string[] {
  const clone = container.cloneNode(true) as Element;
  for (const tag of NOISE_TAGS) clone.querySelectorAll(tag).forEach((el) => el.remove());
  for (const sel of [...COMMON_NOISE, ...(opts?.noiseSelectors ?? [])]) {
    try { clone.querySelectorAll(sel).forEach((el) => el.remove()); } catch { /* ignore */ }
  }
  clone.querySelectorAll('br').forEach((br) => br.replaceWith('\n'));
  clone.querySelectorAll('p, div, li, h1, h2, h3, h4, h5, h6, blockquote, section, article').forEach((b) => b.append('\n'));

  const watermarks = opts?.watermarkPatterns ?? [];
  const skipNote = opts?.skipAuthorNote ?? false;
  const out: string[] = [];
  for (const line of (clone.textContent ?? '').split('\n')) {
    const c = cleanText(line);
    if (!c || /^(?:\[?\d+\]?|\d+\s*\/\s*\d+)$/.test(c) || watermarks.some((re) => re.test(c)) || (skipNote && isAuthorNote(c))) continue;
    out.push(c);
  }
  if (skipNote) while (out.length > 0 && isAuthorNote(out[out.length - 1]!)) out.pop();
  return out;
}

const isDisabled = (el: HTMLElement): boolean =>
  el.hasAttribute('disabled') || el.getAttribute('aria-disabled') === 'true' ||
  /\b(?:disabled|inactive|none-click)\b/i.test(el.getAttribute('class') ?? '') ||
  ['#', 'javascript:void(0)', 'javascript:;'].includes(el.getAttribute('href') ?? '');

export function findNextChapterUrl(doc: Document, currentUrl: string, preferredSelectors: string[] = []): string | null {
  const pick = (el: HTMLElement) => resolveUrl(el.getAttribute('href') ?? el.getAttribute('data-href') ?? el.getAttribute('data-url'), currentUrl);
  for (const sel of preferredSelectors) {
    for (const el of doc.querySelectorAll<HTMLElement>(sel)) {
      if (!isDisabled(el)) { const u = pick(el); if (u) return u; }
    }
  }
  for (const el of doc.querySelectorAll<HTMLElement>('a[href], a[data-href], a[data-url], button[data-url], [role="button"]')) {
    if (isDisabled(el)) continue;
    const label = [el.textContent, el.getAttribute('aria-label'), el.getAttribute('title'), el.getAttribute('data-original-title'), el.getAttribute('data-title')].filter(Boolean).join(' ');
    if (el.getAttribute('rel')?.toLowerCase() === 'next' || NEXT_RE.test(label) || NEXT_CLS_RE.test(`${el.id} ${el.getAttribute('class') ?? ''}`)) {
      const u = pick(el);
      if (u) return u;
    }
  }
  return null;
}

export function extractBookTitle(
  doc: Document,
  opts: { selector?: string; breadcrumbSelector?: string; breadcrumbIgnore?: RegExp; titleSplitRe?: RegExp; titlePartIgnore?: RegExp } = {},
): string | undefined {
  if (opts.selector) {
    const t = doc.querySelector<HTMLElement>(opts.selector)?.textContent?.trim();
    if (t) return cleanText(t);
  }
  const crumbs = doc.querySelectorAll<HTMLAnchorElement>(opts.breadcrumbSelector ?? '.breadcrumb li a, ol.breadcrumb li a');
  const ign = opts.breadcrumbIgnore ?? /trang chủ/i;
  for (let i = crumbs.length - 2; i >= 0; i--) {
    const t = crumbs[i]?.textContent?.trim();
    if (t && !ign.test(t)) return cleanText(t);
  }
  if (opts.titleSplitRe) {
    const parts = doc.title.split(opts.titleSplitRe).map((p) => p.trim()).filter(Boolean);
    if (parts.length >= 2) {
      const hit = parts.find((p) => !(opts.titlePartIgnore ?? /chương|chapter|chap/i).test(p));
      if (hit) return cleanText(hit);
    }
  }
  return undefined;
}

export interface SiteAdapterConfig {
  siteKey: string;
  hostPattern: RegExp;
  contentSelector: string;
  titleSelector: string;
  bookTitleSelector?: string;
  breadcrumbSelector?: string;
  breadcrumbIgnore?: RegExp;
  titleSplitRe?: RegExp;
  titlePartIgnore?: RegExp;
  bookIdPattern?: RegExp;
  bookIdMetaSelectors?: string[];
  noiseSelectors?: string[];
  watermarkPatterns?: RegExp[];
  nextSelectors?: string[];
}

export function createSiteAdapter(cfg: SiteAdapterConfig): SiteAdapter {
  return {
    siteKey: cfg.siteKey,
    match(url: string) { try { return cfg.hostPattern.test(new URL(url).hostname); } catch { return false; } },
    extract(doc, url) {
      const container = doc.querySelector<HTMLElement>(cfg.contentSelector);
      if (!container) return null;
      const tEl = doc.querySelector<HTMLElement>(cfg.titleSelector);
      const title = cleanText(tEl?.textContent?.trim() ? tEl.textContent : doc.title);
      const bookTitle = extractBookTitle(doc, {
        selector: cfg.bookTitleSelector, breadcrumbSelector: cfg.breadcrumbSelector,
        breadcrumbIgnore: cfg.breadcrumbIgnore, titleSplitRe: cfg.titleSplitRe, titlePartIgnore: cfg.titlePartIgnore,
      });
      let bookId: string | undefined;
      for (const sel of cfg.bookIdMetaSelectors ?? []) {
        const el = doc.querySelector<HTMLElement>(sel);
        const v = el?.getAttribute('content') ?? (el as HTMLInputElement | null)?.value ?? el?.getAttribute('data-story-id') ?? el?.getAttribute('data-book-id');
        if (v?.trim()) { bookId = v.trim(); break; }
      }
      if (!bookId && cfg.bookIdPattern) { try { bookId = new URL(url).pathname.match(cfg.bookIdPattern)?.[1]; } catch { /* ignore */ } }
      let paragraphs = extractParagraphsFromElement(container, { noiseSelectors: cfg.noiseSelectors, watermarkPatterns: cfg.watermarkPatterns });
      const first = paragraphs[0]?.toLowerCase().trim();
      if (first && (first === title.toLowerCase() || (bookTitle && first === bookTitle.toLowerCase()))) paragraphs = paragraphs.slice(1);
      if (paragraphs.length === 0) return null;
      return { url, title, bookTitle, bookId, paragraphs, nextChapterUrl: findNextChapterUrl(doc, url, cfg.nextSelectors), siteKey: cfg.siteKey };
    },
  };
}
