import type { ExtensionMessage } from '../core/types';

chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  if (message.type !== 'EXTRACT_CHAPTER') return false;

  void chrome.tabs.sendMessage<ExtensionMessage>(message.tabId, message)
    .then(sendResponse)
    .catch((error: unknown) => sendResponse({
      type: 'EXTRACT_CHAPTER_ERROR',
      error: error instanceof Error ? error.message : 'Không thể đọc trang này. Hãy cấp quyền truy cập trang cho NovelVoice.',
    }));
  return true;
});
