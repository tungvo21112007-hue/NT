import { useEffect, useState } from 'react';
import './popup.css';

export function Popup() {
  const [tab, setTab] = useState<chrome.tabs.Tab | null>(null);
  const [error, setError] = useState('');
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    void chrome.tabs.query({ active: true, currentWindow: true })
      .then(([current]) => setTab(current ?? null))
      .catch(() => setError('Không lấy được trang Safari hiện tại. Hãy cấp quyền truy cập trang cho NovelVoice.'));
  }, []);

  const canRead = tab?.id !== undefined && /^https?:\/\//iu.test(tab.url ?? '');
  const openReader = async () => {
    if (!canRead || tab?.id === undefined) return;
    setOpening(true);
    setError('');
    try {
      const readerUrl = new URL(chrome.runtime.getURL('reader.html'));
      readerUrl.searchParams.set('tabId', String(tab.id));
      await chrome.tabs.create({ url: readerUrl.href, active: true });
      window.close();
    } catch {
      setOpening(false);
      setError('Không mở được trình đọc. Hãy thử lại từ menu Extensions của Safari.');
    }
  };

  return (
    <main className="launch-shell">
      <header className="launch-brand">
        <span className="launch-mark" aria-hidden="true">N</span>
        <div>
          <h1>NovelVoice</h1>
          <p>Đọc và nghe truyện ngay trong Safari</p>
        </div>
      </header>
      <section className="launch-content" aria-live="polite">
        {canRead ? (
          <>
            <p className="launch-label">TRANG HIỆN TẠI</p>
            <p className="launch-site">{tab?.title || (tab?.url ? new URL(tab.url).hostname : '')}</p>
            <button className="launch-button" type="button" onClick={() => void openReader()} disabled={opening}>
              {opening ? 'Đang mở…' : 'Mở trình đọc'}
            </button>
          </>
        ) : (
          <p className="launch-note">{tab ? 'Hãy mở một trang truyện trong Safari trước.' : 'Đang kiểm tra trang Safari…'}</p>
        )}
        {error && <p className="launch-error" role="alert">{error}</p>}
      </section>
    </main>
  );
}
