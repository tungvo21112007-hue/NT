export function createBookKey(chapterUrl: string, bookTitle?: string, bookId?: string): string {
  const url = new URL(chapterUrl);
  const isQidian = /(^|\.)qidian\.com$/i.test(url.hostname);
  const qidianId = bookId ?? url.pathname.match(/\/chapter\/(\d+)\/\d+(?:\/|$)/i)?.[1] ?? url.pathname.match(/\/book\/(\d+)(?:\/|$)/i)?.[1] ?? url.searchParams.get('bookId');
  if (isQidian && qidianId) return `qidian:${qidianId}`;
  const normalizedTitle = bookTitle?.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  if (isQidian) return `qidian:title:${normalizedTitle || 'unknown'}`;
  const parts = url.pathname.split('/').filter(Boolean);
  const last = parts[parts.length - 1] ?? '';
  if (parts.length && (/^(?:chapter|chap|chuong)[-_]?\d+$/i.test(last) || /^\d+(?:\.html?)?$/i.test(last))) parts.pop();
  if (/^(?:chapter|chap|chuong)$/i.test(parts[parts.length - 1] ?? '')) parts.pop();
  return `${url.hostname}:${parts.slice(0, 2).join('/') || normalizedTitle || 'unknown'}`;
}
