const SESSION_TAB_KEY = 'novelvoice:readerTabId';
let rememberedTabId: number | null = null;

function parseTabId(raw: string | null): number | null {
  if (!raw || !/^\d+$/u.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}

function initialTabId(): number | null {
  const fromQuery = parseTabId(new URLSearchParams(window.location.search).get('tabId'));
  if (fromQuery !== null) return fromQuery;
  try { return parseTabId(sessionStorage.getItem(SESSION_TAB_KEY)); } catch { return null; }
}

function isExtensionPage(url?: string): boolean {
  return Boolean(url && /^(?:safari-web-extension|chrome-extension):\/\//iu.test(url));
}

export function rememberReaderTab(tabId: number): void {
  if (!new URLSearchParams(window.location.search).has('tabId')) return;
  rememberedTabId = tabId;
  try { sessionStorage.setItem(SESSION_TAB_KEY, String(tabId)); } catch { /* ignore */ }
  const url = new URL(window.location.href);
  url.searchParams.set('tabId', String(tabId));
  history.replaceState(null, '', url.href);
}

export async function getReaderTab(): Promise<chrome.tabs.Tab | null> {
  const tabId = rememberedTabId ?? initialTabId();
  if (tabId !== null) {
    const tab = await chrome.tabs.get(tabId).catch(() => null);
    return tab && !isExtensionPage(tab.url) ? tab : null;
  }
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab && !isExtensionPage(tab.url) ? tab : null;
}
