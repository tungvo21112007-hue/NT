import { qidianAdapter } from '../src/content/adapters/qidian';

// Simple mock document implementation for testing
class MockElement {
  tagName: string;
  id: string = '';
  className: string = '';
  textContent: string | null = '';
  attributes: Record<string, string> = {};
  children: MockElement[] = [];
  parentNode: MockElement | null = null;
  nextSibling: MockElement | null = null;

  constructor(tagName: string) {
    this.tagName = tagName.toUpperCase();
  }

  getAttribute(name: string): string | null {
    return this.attributes[name] ?? null;
  }

  setAttribute(name: string, value: string): void {
    this.attributes[name] = value;
    if (name === 'id') this.id = value;
    if (name === 'class') this.className = value;
  }

  cloneNode(_deep?: boolean): MockElement {
    const clone = new MockElement(this.tagName);
    clone.id = this.id;
    clone.className = this.className;
    clone.textContent = this.textContent;
    clone.attributes = { ...this.attributes };
    clone.children = this.children.map(c => {
      const childClone = c.cloneNode(true);
      childClone.parentNode = clone;
      return childClone;
    });
    for (let i = 0; i < clone.children.length - 1; i++) {
      clone.children[i].nextSibling = clone.children[i + 1];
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
      this.textContent = (this.textContent ?? '') + child;
    } else {
      child.parentNode = this;
      if (this.children.length > 0) {
        this.children[this.children.length - 1].nextSibling = child;
      }
      this.children.push(child);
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
  const parts = selector.split(',').map(s => s.trim());
  for (const part of parts) {
    if (part.startsWith('#') && el.id === part.slice(1)) return true;
    if (part.startsWith('.') && el.className.split(/\s+/).includes(part.slice(1))) return true;
    if (part.toLowerCase() === el.tagName.toLowerCase()) return true;
    if (part === '[data-eid="qd_R109"]' && el.getAttribute('data-eid') === 'qd_R109') return true;
    if (part === 'script#vite-plugin-ssr_pageContext' && el.tagName === 'SCRIPT' && el.id === 'vite-plugin-ssr_pageContext') return true;
    if (part === 'script#__NEXT_DATA__' && el.tagName === 'SCRIPT' && el.id === '__NEXT_DATA__') return true;
    if (part === 'script:not([src])' && el.tagName === 'SCRIPT' && !el.getAttribute('src')) return true;
    if (part.includes('title*=')) {
      const target = part.match(/title\*="([^"]+)"/)?.[1];
      if (target && el.getAttribute('title')?.includes(target)) return true;
    }
    if (part.includes('aria-label*=')) {
      const target = part.match(/aria-label\*="([^"]+)"/)?.[1];
      if (target && el.getAttribute('aria-label')?.includes(target)) return true;
    }
    if (part.includes('[class*="content"]')) {
      if (el.className.includes('content')) return true;
    }
  }
  return false;
}

class MockDocument extends MockElement {
  title: string = 'Test Novel Chapter';
  constructor() {
    super('DOCUMENT');
  }
}

console.log('--- RUNNING EXPANDED QIDIAN MULTI-TIER NEXT CHAPTER TESTS ---');

function runTest(name: string, fn: () => void) {
  try {
    fn();
    console.log(`✅ [PASS] ${name}`);
  } catch (err: any) {
    console.error(`❌ [FAIL] ${name}:`, err.message);
    process.exit(1);
  }
}

// Test 1: vite-plugin-ssr_pageContext với cấu trúc pageContext.pageProps.chapterInfo.next
runTest('SSR JSON: pageContext.pageProps.chapterInfo.next format', () => {
  const doc = new MockDocument() as unknown as Document;
  const script = new MockElement('SCRIPT');
  script.id = 'vite-plugin-ssr_pageContext';
  script.setAttribute('type', 'application/json');
  script.textContent = JSON.stringify({
    pageContext: {
      pageProps: {
        chapterInfo: {
          bookId: '1035567890',
          chapterId: '12',
          next: '13',
        },
      },
    },
  });
  (doc as any).append(script);

  const main = new MockElement('MAIN');
  main.setAttribute('class', 'content');
  for (let i = 0; i < 5; i++) {
    const p = new MockElement('P');
    p.textContent = `Paragraph ${i + 1}`;
    main.append(p);
  }
  (doc as any).append(main);

  const result = qidianAdapter.extract(doc, 'https://www.qidian.com/chapter/1035567890/12/');
  if (!result) throw new Error('Expected result');
  if (result.nextChapterUrl !== 'https://www.qidian.com/chapter/1035567890/13/') {
    throw new Error(`Unexpected nextChapterUrl: ${result.nextChapterUrl}`);
  }
});

// Test 2: chapterData.nextCid format
runTest('SSR JSON: chapterData.nextCid format', () => {
  const doc = new MockDocument() as unknown as Document;
  const script = new MockElement('SCRIPT');
  script.id = 'vite-plugin-ssr_pageContext';
  script.setAttribute('type', 'application/json');
  script.textContent = JSON.stringify({
    pageProps: {
      chapterData: {
        bookId: '1035567890',
        chapterId: '12',
        nextCid: '14',
      },
    },
  });
  (doc as any).append(script);

  const main = new MockElement('MAIN');
  main.setAttribute('class', 'content');
  for (let i = 0; i < 5; i++) {
    const p = new MockElement('P');
    p.textContent = `Paragraph ${i + 1}`;
    main.append(p);
  }
  (doc as any).append(main);

  const result = qidianAdapter.extract(doc, 'https://www.qidian.com/chapter/1035567890/12/');
  if (!result) throw new Error('Expected result');
  if (result.nextChapterUrl !== 'https://www.qidian.com/chapter/1035567890/14/') {
    throw new Error(`Unexpected nextChapterUrl: ${result.nextChapterUrl}`);
  }
});

// Test 3: Static script Regex với "next": 10555777
runTest('Static Script: regex quét "next": 10555777 trong script inline', () => {
  const doc = new MockDocument() as unknown as Document;
  const script = new MockElement('SCRIPT');
  script.textContent = `window.g_data = { pageContext: { chapterInfo: { "next": 10555777, bookId: "123456" } } };`;
  (doc as any).append(script);

  const main = new MockElement('MAIN');
  main.setAttribute('class', 'content');
  for (let i = 0; i < 5; i++) {
    const p = new MockElement('P');
    p.textContent = `Paragraph ${i + 1}`;
    main.append(p);
  }
  (doc as any).append(main);

  const result = qidianAdapter.extract(doc, 'https://read.qidian.com/chapter/123456/10555665/');
  if (!result) throw new Error('Expected result');
  if (result.nextChapterUrl !== 'https://read.qidian.com/chapter/123456/10555777/') {
    throw new Error(`Unexpected nextChapterUrl: ${result.nextChapterUrl}`);
  }
});

// Test 4: DOM [data-eid="qd_R109"] với href="javascript:;" và data-cid="10002"
runTest('DOM: [data-eid="qd_R109"] với data-cid và href="javascript:;"', () => {
  const doc = new MockDocument() as unknown as Document;
  const btn = new MockElement('A');
  btn.setAttribute('data-eid', 'qd_R109');
  btn.setAttribute('data-cid', '999888');
  btn.setAttribute('href', 'javascript:;');
  btn.textContent = '下一章';
  (doc as any).append(btn);

  const main = new MockElement('MAIN');
  main.setAttribute('class', 'content');
  for (let i = 0; i < 5; i++) {
    const p = new MockElement('P');
    p.textContent = `Paragraph ${i + 1}`;
    main.append(p);
  }
  (doc as any).append(main);

  const result = qidianAdapter.extract(doc, 'https://www.qidian.com/chapter/1035567890/12/');
  if (!result) throw new Error('Expected result');
  if (result.nextChapterUrl !== 'https://www.qidian.com/chapter/1035567890/999888/') {
    throw new Error(`Unexpected nextChapterUrl: ${result.nextChapterUrl}`);
  }
});

// Test 5: Final Chapter (-1 or 0)
runTest('Final Chapter: nextChapterId = "-1" returns null safely', () => {
  const doc = new MockDocument() as unknown as Document;
  const script = new MockElement('SCRIPT');
  script.id = 'vite-plugin-ssr_pageContext';
  script.setAttribute('type', 'application/json');
  script.textContent = JSON.stringify({
    pageProps: {
      chapterInfo: {
        bookId: '1035567890',
        chapterId: '124',
        nextChapterId: '-1',
      },
    },
  });
  (doc as any).append(script);

  const main = new MockElement('MAIN');
  main.setAttribute('class', 'content');
  for (let i = 0; i < 5; i++) {
    const p = new MockElement('P');
    p.textContent = `Paragraph ${i + 1}`;
    main.append(p);
  }
  (doc as any).append(main);

  const result = qidianAdapter.extract(doc, 'https://www.qidian.com/chapter/1035567890/124/');
  if (!result) throw new Error('Expected result');
  if (result.nextChapterUrl !== null) {
    throw new Error(`Expected null nextChapterUrl on final chapter, got: ${result.nextChapterUrl}`);
  }
});

console.log('🎉 TOÀN BỘ EXPANDED QIDIAN EXTRACTOR TESTS ĐỀU ĐẠT 100%!');
