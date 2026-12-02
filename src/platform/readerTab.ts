let rememberedTabId: number | null = null;

function initialTabId(): number | null {
  const raw = new URLSearchParams(window.location.search).get('tabId');
  if (!raw || !/^\d+$/u.test(raw)) return null;
  const id = Number(raw);
  return Number.isSafeInteger(id) ? id : null;
}

export function rememberReaderTab(tabId: number): void {
  if (!new URLSearchParams(window.location.search).has('tabId')) return;
  rememberedTabId = tabId;
  const url = new URL(window.location.href);
  url.searchParams.set('tabId', String(tabId));
  history.replaceState(null, '', url.href);
}

export async function getReaderTab(): Promise<chrome.tabs.Tab | null> {
  const tabId = rememberedTabId ?? initialTabId();
  if (tabId !== null) return chrome.tabs.get(tabId).catch(() => null);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  return tab ?? null;
}
