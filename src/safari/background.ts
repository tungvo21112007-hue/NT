import type { ExtensionMessage } from '../core/types';

async function extractFromTab(message: Extract<ExtensionMessage, { type: 'EXTRACT_CHAPTER' }>): Promise<ExtensionMessage> {
  try {
    const res = await chrome.tabs.sendMessage<ExtensionMessage, ExtensionMessage | undefined>(message.tabId, message);
    if (res && typeof res === 'object' && 'type' in res) return res;
  } catch { /* try injecting content script once */ }
  try {
    if (chrome.scripting?.executeScript) {
      await chrome.scripting.executeScript({ target: { tabId: message.tabId }, files: ['content.js'] });
      const retry = await chrome.tabs.sendMessage<ExtensionMessage, ExtensionMessage | undefined>(message.tabId, message);
      if (retry && typeof retry === 'object' && 'type' in retry) return retry;
    }
  } catch (error) {
    return {
      type: 'EXTRACT_CHAPTER_ERROR',
      error: error instanceof Error ? error.message : 'Không thể đọc trang này. Hãy cấp quyền truy cập trang cho NovelVoice.',
    };
  }
  return {
    type: 'EXTRACT_CHAPTER_ERROR',
    error: 'Không nhận được phản hồi từ trang truyện. Hãy tải lại tab truyện trên Safari rồi thử lại.',
  };
}

chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  if (message.type !== 'EXTRACT_CHAPTER') return false;
  void extractFromTab(message).then(sendResponse);
  return true;
});
