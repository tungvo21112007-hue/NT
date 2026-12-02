import extractorScript from '../content/extractor.ts?script&iife';
import type { ExtensionMessage } from '../core/types';

chrome.runtime.onInstalled.addListener(() => {
  void chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: false });
});

chrome.action.onClicked.addListener((tab) => {
  if (!tab.id) return;
  void chrome.sidePanel.setOptions({ tabId: tab.id, path: 'src/sidepanel/index.html', enabled: true }).catch((error: unknown) => {
    console.error('Could not configure tab-specific side panel:', error);
  });
  void chrome.sidePanel.open({ tabId: tab.id }).catch((error: unknown) => {
    console.error('Could not open tab-specific side panel:', error);
  });
});

chrome.runtime.onMessage.addListener((message: ExtensionMessage, _sender, sendResponse) => {
  if (message.type !== 'EXTRACT_CHAPTER') return false;

  void (async () => {
    try {
      await chrome.scripting.executeScript({
        target: { tabId: message.tabId },
        files: [extractorScript],
      });
      const response = await chrome.tabs.sendMessage<ExtensionMessage>(message.tabId, message);
      sendResponse(response);
    } catch (error) {
      sendResponse({
        type: 'EXTRACT_CHAPTER_ERROR',
        error: error instanceof Error ? error.message : 'Không thể trích xuất nội dung trang.',
      });
    }
  })();

  return true;
});
