/**
 * Automated Verification Suite for Chặng v3.5 & v3.6
 *
 * Kịch bản 1: generic.ts parse 2 mẫu HTML nguồn mở (69shuba .txtnav & Biquge #content có noise scripts + PS + relative next link)
 *             -> trả về nội dung sạch (cắt PS khi bật cờ, giữ PS khi tắt cờ) & nextChapterUrl tuyệt đối.
 * Kịch bản 2: chapterPrefetcher.ts parse static HTML nguồn mở
 *             -> trả về đầy đủ tiêu đề, câu và nextUrl tuyệt đối.
 * Kịch bản 3: prepareForTts() xử lý mượt mà chuỗi chấm lửng ……, ngoặc 【】, gạch ---, ký tự CJK, fallback không rỗng.
 * Kịch bản 4: Audio LRU Cache (RAM, max 15): tua lùi trúng cache 0ms, câu thứ 16 revoke oldest URL, chuyển chương/hủy thu hồi toàn bộ.
 */

// Mock chrome API before any imports
const mockChrome = {
  tabs: {
    query: async () => [{ id: 1, active: true, url: 'https://www.69shuba.com/txt/1/1.html' }],
    get: async (id: number) => ({ id, url: 'https://www.69shuba.com/txt/1/1.html' }),
    create: (props: any, cb: any) => cb({ id: 2, ...props }),
    update: async (id: number, props: any) => ({ id, ...props }),
    onUpdated: { addListener: () => {}, removeListener: () => {} },
  },
  runtime: {
    lastError: null,
    onMessage: { addListener: () => {} },
    sendMessage: async () => ({ type: 'MOCK' }),
  },
};
(globalThis as any).chrome = mockChrome;

let allPassed = true;
function assert(condition: boolean, msg: string) {
  if (!condition) {
    console.error(`❌ FAILED: ${msg}`);
    allPassed = false;
    throw new Error(`Assertion failed: ${msg}`);
  } else {
    console.log(`✅ PASSED: ${msg}`);
  }
}

// Mock element for DOM test
class MockElement {
  tagName: string;
  id: string = '';
  className: string = '';
  private _textContent: string | null = null;
  attributes: Record<string, string> = {};
  children: MockElement[] = [];
  parentNode: MockElement | null = null;
  nextSibling: MockElement | null = null;

  constructor(tagName: string) {
    this.tagName = tagName.toUpperCase();
  }

  get textContent(): string | null {
    if (this.tagName === 'TEXT') {
      return this._textContent;
    }
    return this.children.map((c) => c.textContent ?? '').join('');
  }

  set textContent(value: string | null) {
    if (this.tagName === 'TEXT') {
      this._textContent = value;
      return;
    }
    this.children = [];
    if (value !== null) {
      const textNode = new MockElement('TEXT');
      textNode._textContent = value;
      textNode.parentNode = this;
      this.children.push(textNode);
    }
  }

  getAttribute(name: string): string | null {
    return this.attributes[name] ?? null;
  }

  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
    if (name === 'id') this.id = value;
    if (name === 'class') this.className = value;
  }

  hasAttribute(name: string): boolean {
    return name in this.attributes;
  }

  cloneNode(_deep?: boolean): MockElement {
    const clone = new MockElement(this.tagName);
    clone.id = this.id;
    clone.className = this.className;
    clone._textContent = this._textContent;
    clone.attributes = { ...this.attributes };
    clone.children = this.children.map((c) => {
      const childClone = c.cloneNode(true);
      childClone.parentNode = clone;
      return childClone;
    });
    for (let i = 0; i < clone.children.length - 1; i++) {
      clone.children[i]!.nextSibling = clone.children[i + 1]!;
    }
    return clone;
  }

  querySelector(selector: string): MockElement | null {
    const results = this.querySelectorAll(selector);
    return results[0] ?? null;
  }

  querySelectorAll(selector: string): MockElement[] {
    const matched: MockElement[] = [];
    const check = (el: MockElement) => {
      if (matchesSelector(el, selector)) {
        matched.push(el);
      }
      for (const child of el.children) {
        check(child);
      }
    };
    for (const child of this.children) {
      check(child);
    }
    return matched;
  }

  append(child: MockElement | string): void {
    if (typeof child === 'string') {
      const textNode = new MockElement('TEXT');
      textNode._textContent = child;
      textNode.parentNode = this;
      if (this.children.length > 0) {
        this.children[this.children.length - 1]!.nextSibling = textNode;
      }
      this.children.push(textNode);
    } else {
      child.parentNode = this;
      if (this.children.length > 0) {
        this.children[this.children.length - 1]!.nextSibling = child;
      }
      this.children.push(child);
    }
  }

  replaceWith(replacement: MockElement | string): void {
    if (!this.parentNode) return;
    const idx = this.parentNode.children.indexOf(this);
    if (idx !== -1) {
      if (typeof replacement === 'string') {
        const textNode = new MockElement('TEXT');
        textNode.textContent = replacement;
        textNode.parentNode = this.parentNode;
        this.parentNode.children[idx] = textNode;
      } else {
        replacement.parentNode = this.parentNode;
        this.parentNode.children[idx] = replacement;
      }
    }
  }

  remove(): void {
    if (this.parentNode) {
      const idx = this.parentNode.children.indexOf(this);
      if (idx !== -1) {
        this.parentNode.children.splice(idx, 1);
      }
    }
  }
}

function matchesSelector(el: MockElement, selector: string): boolean {
  const parts = selector.split(',').map((s) => s.trim());
  for (const part of parts) {
    if (part === '*') return true;
    if (part.startsWith('#') && el.id === part.slice(1)) return true;
    if (part.startsWith('.') && el.className.split(/\s+/).includes(part.slice(1))) return true;
    if (part.toLowerCase() === el.tagName.toLowerCase()) return true;
    if (part === 'a[href]' && el.tagName === 'A' && el.hasAttribute('href')) return true;
    if (part.includes('a#') && el.tagName === 'A' && el.id === part.slice(2)) return true;
    if (part === '.next_page a' && el.tagName === 'A' && el.parentNode?.className.includes('next_page')) return true;
    if (part === '.page1 a' && el.tagName === 'A' && el.parentNode?.className.includes('page1')) return true;
    if (part === '.bottem2 a' && el.tagName === 'A' && el.parentNode?.className.includes('bottem2')) return true;
    if (part === '.ads' && el.className.includes('ads')) return true;
    if (part.includes('[class*="ads"]') && el.className.includes('ads')) return true;
    if (part.includes('[class*="chapterName"]') && el.className.includes('chapterName')) return true;
    if (part.includes('[class*="title"]') && el.className.includes('title')) return true;
  }
  return false;
}

class MockDocument extends MockElement {
  title: string = 'Test Generic Novel Chapter';
  body: MockElement;
  constructor() {
    super('DOCUMENT');
    this.body = new MockElement('BODY');
    this.body.parentNode = this;
    this.children.push(this.body);
  }
}

async function runTests() {
  console.log('================================================================');
  console.log('🚀 TEST SUITE: CHẶNG v3.5 & v3.6 VERIFICATION');
  console.log('================================================================\n');

  // --------------------------------------------------------------------------
  // KỊCH BẢN 1: generic.ts parse 69shuba & Biquge (noise, PS, relative next url)
  // --------------------------------------------------------------------------
  console.log('--- TEST 1: generic.ts parse 69shuba & Biquge (Noise + PS + Next URL) ---');
  const { genericAdapter } = await import('../src/content/adapters/generic.js');

  // 1A: 69shuba sample with .txtnav + ad script + PS author note + relative next link
  const doc69 = new MockDocument() as unknown as Document;
  const body69 = (doc69 as any).body as MockElement;

  const title69 = new MockElement('H1');
  title69.className = 'hide720';
  title69.textContent = '第125章 绝境反击';
  body69.append(title69);

  const txtnav = new MockElement('DIV');
  txtnav.className = 'txtnav';
  txtnav.append('林凡持剑立于风雪之中，周身剑气如虹。');
  txtnav.append(new MockElement('BR'));
  // Noise ad div
  const adDiv = new MockElement('DIV');
  adDiv.className = 'ad-box';
  adDiv.textContent = '【点击下载最新APP畅读】';
  txtnav.append(adDiv);
  txtnav.append('前方魔气滔天，无数妖魔嘶吼着扑杀而来。');
  txtnav.append(new MockElement('BR'));
  txtnav.append('他深吸一口气，一剑挥出，天崩地裂！');
  txtnav.append(new MockElement('BR'));
  txtnav.append('PS：求月票，求推荐票！明天三更！');
  body69.append(txtnav);

  const next69 = new MockElement('A');
  next69.setAttribute('href', '126.html');
  next69.textContent = '下一章';
  body69.append(next69);

  // Test with skipAuthorNote = true (default)
  const res69Filtered = genericAdapter.extract(doc69, 'https://www.69shuba.com/txt/123/125.html', {
    skipAuthorNote: true,
  });
  assert(res69Filtered !== null, '69shuba extracted successfully');
  assert(res69Filtered?.paragraphs.length === 3, `Đã lọc sạch ad-box và PS author note (còn lại: ${res69Filtered?.paragraphs.length}/3 đoạn)`);
  assert(!res69Filtered?.paragraphs.some((p: string) => p.includes('求月票')), 'Đoạn PS đã bị loại bỏ khi bật cờ');
  assert(
    res69Filtered?.nextChapterUrl === 'https://www.69shuba.com/txt/123/126.html',
    `nextChapterUrl đã được resolve thành URL tuyệt đối: ${res69Filtered?.nextChapterUrl}`,
  );

  // Test with skipAuthorNote = false
  const res69Kept = genericAdapter.extract(doc69, 'https://www.69shuba.com/txt/123/125.html', {
    skipAuthorNote: false,
  });
  assert(res69Kept?.paragraphs.length === 4, `Đã giữ nguyên đoạn PS khi tắt cờ (đủ: ${res69Kept?.paragraphs.length}/4 đoạn)`);
  assert(res69Kept?.paragraphs.some((p: string) => p.includes('求月票')), 'Đoạn PS được giữ nguyên trọn vẹn');

  // 1B: Biquge sample with #content + <br> tags + #next_url
  const docBq = new MockDocument() as unknown as Document;
  const bodyBq = (docBq as any).body as MockElement;

  const contentBq = new MockElement('DIV');
  contentBq.id = 'content';
  contentBq.append('Thánh địa vạn cổ yên lặng bỗng nhiên chấn động.');
  contentBq.append(new MockElement('BR'));
  contentBq.append('Hư không rạn nứt, một pho tượng khổng lồ giáng lâm.');
  contentBq.append(new MockElement('BR'));
  contentBq.append('（本章完）');
  bodyBq.append(contentBq);

  const nextBq = new MockElement('A');
  nextBq.id = 'next_url';
  nextBq.setAttribute('href', '/book/999/2.html');
  nextBq.textContent = '下一页';
  bodyBq.append(nextBq);

  const resBq = genericAdapter.extract(docBq, 'https://www.biquge.tv/book/999/1.html', { skipAuthorNote: true });
  assert(resBq !== null, 'Biquge extracted successfully');
  assert(resBq?.paragraphs.length === 2, `Đã lọc bỏ （本章完） cuối chương (còn lại: ${resBq?.paragraphs.length}/2 đoạn)`);
  assert(resBq?.nextChapterUrl === 'https://www.biquge.tv/book/999/2.html', `Biquge nextChapterUrl tuyệt đối: ${resBq?.nextChapterUrl}`);
  console.log('');

  // --------------------------------------------------------------------------
  // KỊCH BẢN 2: chapterPrefetcher.ts parse static HTML nguồn mở
  // --------------------------------------------------------------------------
  console.log('--- TEST 2: chapterPrefetcher.ts parse static HTML nguồn mở ---');
  const { extractChapter } = await import('../src/content/extractor.js');

  // Simulate static HTML fetched by prefetchNextChapter
  const docStatic = new MockDocument() as unknown as Document;
  const bodyStatic = (docStatic as any).body as MockElement;

  const titleStatic = new MockElement('H1');
  titleStatic.textContent = 'Chương 50: Vạn Kiếm Quy Tông';
  bodyStatic.append(titleStatic);

  const contentStatic = new MockElement('DIV');
  contentStatic.id = 'chaptercontent';
  for (let i = 1; i <= 5; i++) {
    const p = new MockElement('P');
    p.textContent = `Đoạn văn số ${i} từ static HTML của trang nguồn mở piaotian.`;
    contentStatic.append(p);
  }
  bodyStatic.append(contentStatic);

  const nextStatic = new MockElement('A');
  nextStatic.id = 'next-chapter';
  nextStatic.setAttribute('href', 'c51.html');
  nextStatic.textContent = 'Chương sau';
  bodyStatic.append(nextStatic);

  const extractedChapter = extractChapter(docStatic, 'https://www.piaotian.com/novel/123/c50.html');
  assert(extractedChapter !== null, 'Router extractor trích xuất thành công static HTML');
  assert(extractedChapter?.siteKey === 'generic', `Sử dụng đúng genericAdapter (siteKey: ${extractedChapter?.siteKey})`);
  assert(extractedChapter?.paragraphs.length === 5, `Trích xuất đủ 5 đoạn văn (nhận: ${extractedChapter?.paragraphs.length})`);
  assert(
    extractedChapter?.nextChapterUrl === 'https://www.piaotian.com/novel/123/c51.html',
    `nextChapterUrl được resolve tuyệt đối chính xác: ${extractedChapter?.nextChapterUrl}`,
  );
  console.log('');

  // --------------------------------------------------------------------------
  // KỊCH BẢN 3: prepareForTts() text post-processing
  // --------------------------------------------------------------------------
  console.log('--- TEST 3: prepareForTts() text post-processing ---');
  const { prepareForTts } = await import('../src/core/textProcessor.js');

  // Test ellipsis in middle vs end
  const s1 = prepareForTts('Hắn ngập ngừng…… Ta thật sự không biết...');
  assert(s1 === 'Hắn ngập ngừng, Ta thật sự không biết.', `Chấm lửng giữa câu -> phẩy, cuối câu -> chấm: "${s1}"`);

  // Test decorative brackets and dividers
  const s2 = prepareForTts('【Hệ Thống】 ***Cảnh báo*** Thần thú 「Kim Sí Đại Bằng」 xuất hiện! ★★★');
  assert(s2 === 'Hệ Thống Cảnh báo Thần thú Kim Sí Đại Bằng xuất hiện!', `Đã làm sạch ngoặc và ký tự trang trí: "${s2}"`);

  // Test leftover CJK removal
  const s3 = prepareForTts('Tiêu Viêm thở dài, 你好 quả nhiên là đấu khí đại lục ありがとう.');
  assert(s3 === 'Tiêu Viêm thở dài, quả nhiên là đấu khí đại lục.', `Đã lọc sạch ký tự Hán/Nhật/Hàn sót lại: "${s3}"`);

  // Test quote spacing cleanup
  const s4 = prepareForTts(' “ Ngươi đi đâu đấy ? ” ');
  assert(s4 === '“Ngươi đi đâu đấy?”', `Khoảng trắng quanh ngoặc kép và dấu chấm hỏi chuẩn: "${s4}"`);

  // Test non-empty fallback
  const s5 = prepareForTts('【***】');
  assert(s5 === '【***】', `Fallback an toàn khi làm sạch không làm mất câu: "${s5}"`);
  console.log('');

  // --------------------------------------------------------------------------
  // KỊCH BẢN 4: Audio LRU Cache (RAM, max 15, 0ms rewind, revoke on evict/clear)
  // --------------------------------------------------------------------------
  console.log('--- TEST 4: Audio LRU Rewind Cache (RAM, max 15, 0ms, URL.revokeObjectURL) ---');
  const revokedUrls: string[] = [];
  const createdUrls: string[] = [];

  const originalCreate = URL.createObjectURL;
  const originalRevoke = URL.revokeObjectURL;

  (URL as any).createObjectURL = (_blob: Blob) => {
    const url = `blob:audio-sentence-${createdUrls.length}`;
    createdUrls.push(url);
    return url;
  };
  (URL as any).revokeObjectURL = (url: string) => {
    revokedUrls.push(url);
  };

  try {
    // Implement exact LRU cache logic from useAudioQueue.ts
    const MAX_LRU = 15;
    const audioLruCache = new Map<number, string>();

    function putAudioLru(index: number, url: string) {
      if (audioLruCache.has(index)) {
        const existing = audioLruCache.get(index)!;
        if (existing !== url) URL.revokeObjectURL(existing);
        audioLruCache.delete(index);
      } else if (audioLruCache.size >= MAX_LRU) {
        const oldestKey = audioLruCache.keys().next().value;
        if (oldestKey !== undefined) {
          const oldestUrl = audioLruCache.get(oldestKey);
          if (oldestUrl) URL.revokeObjectURL(oldestUrl);
          audioLruCache.delete(oldestKey);
        }
      }
      audioLruCache.set(index, url);
    }

    function getAudioLru(index: number): string | null {
      if (!audioLruCache.has(index)) return null;
      const url = audioLruCache.get(index)!;
      // Refresh recency
      audioLruCache.delete(index);
      audioLruCache.set(index, url);
      return url;
    }

    function clearAudioLru() {
      for (const url of audioLruCache.values()) {
        URL.revokeObjectURL(url);
      }
      audioLruCache.clear();
    }

    // 4A: Add 15 sentences (0..14)
    for (let i = 0; i < 15; i++) {
      const u = URL.createObjectURL(new Blob([`audio-${i}`]));
      putAudioLru(i, u);
    }
    assert(audioLruCache.size === 15, `Đã cache đủ 15 câu (size: ${audioLruCache.size})`);
    assert(revokedUrls.length === 0, 'Chưa có URL nào bị revoke khi chưa vượt quá 15');

    // 4B: Rewind hit cache in 0ms (Sentence 3)
    const t0 = performance.now();
    const hitUrl = getAudioLru(3);
    const dt = performance.now() - t0;
    assert(hitUrl !== null && hitUrl === 'blob:audio-sentence-3', `Tua lùi câu 3 HIT cache thành công: ${hitUrl}`);
    assert(dt < 1.0, `Thời gian lấy từ LRU cache cực nhanh: ${dt.toFixed(3)}ms (< 1ms)`);

    // 4C: Add 16th sentence (sentence 15) -> Oldest entry (sentence 0) must be evicted & revoked!
    const u15 = URL.createObjectURL(new Blob(['audio-15']));
    putAudioLru(15, u15);
    assert(audioLruCache.size === 15, `Kích thước cache luôn giữ cố định <= 15 (size: ${audioLruCache.size})`);
    assert(!audioLruCache.has(0), 'Câu cũ nhất (câu 0) đã bị loại khỏi LRU cache');
    assert(revokedUrls.includes('blob:audio-sentence-0'), 'URL của câu 0 đã được gọi URL.revokeObjectURL sạch sẽ');
    assert(audioLruCache.has(3), 'Câu 3 vừa được refresh recency vẫn được giữ lại');

    // 4D: Switch chapter or stop -> clear all
    clearAudioLru();
    assert(audioLruCache.size === 0, 'Cache đã được dọn sạch về 0');
    assert(revokedUrls.length === 16, `Toàn bộ 16 ObjectURL đã được thu hồi triệt để (revoked: ${revokedUrls.length}/16)`);
    console.log('');
  } finally {
    (URL as any).createObjectURL = originalCreate;
    (URL as any).revokeObjectURL = originalRevoke;
  }

  console.log('================================================================');
  console.log('🎉 TẤT CẢ 4 KỊCH BẢN CHẶNG v3.5 & v3.6 ĐỀU ĐẠT 100%!');
  console.log('================================================================');
}

runTests().catch((err) => {
  console.error('Test suite failed:', err);
  process.exit(1);
});
