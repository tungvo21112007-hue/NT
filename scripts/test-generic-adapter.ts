import { genericAdapter, isAuthorNote } from '../src/content/adapters/generic';
import { extractChapter } from '../src/content/extractor';

// Simple mock document implementation for Node environment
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
    if (part === '.con_top a' && el.tagName === 'A' && el.parentNode?.className.includes('con_top')) return true;
    if (part.startsWith('[class*=') && part.endsWith(']')) {
      const sub = part.slice(9, -2);
      if (el.className.includes(sub)) return true;
    }
    if (part.startsWith('[id*=') && part.endsWith(']')) {
      const sub = part.slice(6, -2);
      if (el.id.includes(sub)) return true;
    }
    if (part.startsWith('[id^="') && part.endsWith('"]')) {
      const prefix = part.slice(6, -2);
      if (el.id.startsWith(prefix)) return true;
    }
  }
  return false;
}

class MockDocument extends MockElement {
  title: string = 'Test Novel Chapter';
  body: MockElement;
  constructor() {
    super('DOCUMENT');
    this.body = new MockElement('BODY');
    this.append(this.body);
  }
}

console.log('--- BẮT ĐẦU CHẠY BỘ KIỂM THỬ BỘ CÀO ĐA TRANG (GENERIC ADAPTER) ---');

function runTest(name: string, fn: () => void) {
  try {
    fn();
    console.log(`✅ [PASS] ${name}`);
  } catch (err: any) {
    console.error(`❌ [FAIL] ${name}:`, err.message);
    process.exit(1);
  }
}

// 1. Test Author Note Filter Helper
runTest('Author Note Detection: isAuthorNote identifies PS, author comments, and vote prompts', () => {
  if (!isAuthorNote('PS: Hôm nay tác giả hơi mệt nên viết ngắn.')) throw new Error('Failed to match PS:');
  if (!isAuthorNote('P.S. Cảm ơn các bạn đã ủng hộ.')) throw new Error('Failed to match P.S.');
  if (!isAuthorNote('作者说：明天两更！')) throw new Error('Failed to match 作者说');
  if (!isAuthorNote('求月票！')) throw new Error('Failed to match 求月票！');
  if (!isAuthorNote('（本章完）')) throw new Error('Failed to match （本章完）');
  if (!isAuthorNote('Lời tác giả: Mọi người bình chọn nhé!')) throw new Error('Failed to match Lời tác giả');
  if (isAuthorNote('Tiêu Viêm vung tay lên, ngọn lửa bùng cháy dữ dội.')) throw new Error('Falsely matched story text');
});

// 2. Test 69shuba style DOM (.txtnav, ads, author note, and next link)
runTest('69shuba style extraction (.txtnav, smart noise, author note filtering & next link)', () => {
  const doc = new MockDocument() as unknown as Document;
  const body = (doc as any).body as MockElement;

  // Title
  const h1 = new MockElement('H1');
  h1.textContent = '第125章 绝境反击';
  body.append(h1);

  // Content container
  const txtnav = new MockElement('DIV');
  txtnav.className = 'txtnav';

  // Inner ad
  const ad = new MockElement('DIV');
  ad.className = 'ads';
  ad.textContent = 'Quảng cáo game bài siêu hót';
  txtnav.append(ad);

  // Story paragraphs
  const p1 = new MockElement('P');
  p1.textContent = 'Lâm Phong đứng trên đỉnh núi, ánh mắt lạnh lẽo nhìn xuống phía dưới.';
  const p2 = new MockElement('P');
  p2.textContent = 'Hắn biết rằng trận chiến này không thể tránh khỏi.';
  const p3 = new MockElement('P');
  p3.textContent = 'Một luồng khí tức hùng hậu bộc phát từ trong cơ thể hắn.';
  txtnav.append(p1);
  txtnav.append(p2);
  txtnav.append(p3);

  // Author note at end
  const pAuthor = new MockElement('P');
  pAuthor.textContent = 'PS: Cảm ơn minh chủ đã donate 10000 khởi điểm tệ, ngày mai bạo chương!';
  txtnav.append(pAuthor);

  body.append(txtnav);

  // Next chapter link
  const nextLink = new MockElement('A');
  nextLink.setAttribute('href', '/book/123/126.html');
  nextLink.textContent = '下一章';
  body.append(nextLink);

  // Extract with skipAuthorNote: true
  const resFiltered = genericAdapter.extract(doc, 'https://www.69shuba.com/book/123/125.html', {
    skipAuthorNote: true,
  });
  if (!resFiltered) throw new Error('Failed to extract');
  if (resFiltered.paragraphs.length !== 3) {
    throw new Error(`Expected 3 paragraphs, got ${resFiltered.paragraphs.length}: ${JSON.stringify(resFiltered.paragraphs)}`);
  }
  if (resFiltered.paragraphs.some((p) => p.includes('PS:'))) {
    throw new Error('Author note was not filtered');
  }
  if (resFiltered.nextChapterUrl !== 'https://www.69shuba.com/book/123/126.html') {
    throw new Error(`Unexpected nextChapterUrl: ${resFiltered.nextChapterUrl}`);
  }

  // Extract with skipAuthorNote: false
  const resKept = genericAdapter.extract(doc, 'https://www.69shuba.com/book/123/125.html', {
    skipAuthorNote: false,
  });
  if (!resKept || resKept.paragraphs.length !== 4) {
    throw new Error(`Expected 4 paragraphs with author note kept, got ${resKept?.paragraphs.length}`);
  }
});

// 3. Test Biquge / Shuquge style DOM (#content, #next_url)
runTest('Biquge/Shuquge style extraction (#content with <br> tags, #next_url)', () => {
  const doc = new MockDocument() as unknown as Document;
  const body = (doc as any).body as MockElement;

  const content = new MockElement('DIV');
  content.id = 'content';
  content.append('Câu thứ nhất trong chương truyện kiếm hiệp kỳ ảo.');
  content.append(new MockElement('BR'));
  content.append('Câu thứ hai sau dấu ngắt dòng tiêu chuẩn.');
  content.append(new MockElement('BR'));
  content.append('Câu thứ ba kết thúc màn đọ kiếm kinh thiên động địa.');
  content.append(new MockElement('BR'));
  content.append('求月票！');
  body.append(content);

  const nextBtn = new MockElement('A');
  nextBtn.id = 'next_url';
  nextBtn.setAttribute('href', '124.html');
  nextBtn.textContent = '下一页';
  body.append(nextBtn);

  const res = genericAdapter.extract(doc, 'https://www.biquge.tv/book/1/123.html', { skipAuthorNote: true });
  if (!res) throw new Error('Failed to extract biquge');
  if (res.paragraphs.length !== 3) {
    throw new Error(`Expected 3 paragraphs, got ${res.paragraphs.length}: ${JSON.stringify(res.paragraphs)}`);
  }
  if (res.nextChapterUrl !== 'https://www.biquge.tv/book/1/124.html') {
    throw new Error(`Expected https://www.biquge.tv/book/1/124.html, got ${res.nextChapterUrl}`);
  }
});

// 4. Test Density Scoring fallback when no standard selector exists
runTest('Density Fallback: picks container with highest paragraph/br density', () => {
  const doc = new MockDocument() as unknown as Document;
  const body = (doc as any).body as MockElement;

  // Small menu container (should be ignored)
  const menu = new MockElement('DIV');
  menu.className = 'menu-box';
  for (let i = 0; i < 5; i++) {
    const a = new MockElement('A');
    a.setAttribute('href', `/link${i}`);
    a.textContent = `Menu Item ${i}`;
    menu.append(a);
  }
  body.append(menu);

  // Unnamed article container with paragraphs
  const mainArticle = new MockElement('ARTICLE');
  mainArticle.className = 'random-unnamed-wrapper';
  for (let i = 0; i < 6; i++) {
    const p = new MockElement('P');
    p.textContent = `Nội dung đoạn văn số ${i + 1} của chương truyện được trích xuất bằng thuật toán phân tích mật độ.`;
    mainArticle.append(p);
  }
  body.append(mainArticle);

  const nextLink = new MockElement('A');
  nextLink.setAttribute('href', '/next-chap');
  nextLink.textContent = 'Chương sau';
  body.append(nextLink);

  const res = genericAdapter.extract(doc, 'https://novel-blog.net/chap-1');
  if (!res) throw new Error('Failed density extraction');
  if (res.paragraphs.length !== 6) {
    throw new Error(`Expected 6 paragraphs, got ${res.paragraphs.length}`);
  }
  if (res.nextChapterUrl !== 'https://novel-blog.net/next-chap') {
    throw new Error(`Unexpected nextChapterUrl: ${res.nextChapterUrl}`);
  }
});

// 5. Test Router in extractor.ts (fallback & priority)
runTest('Router Integration: extractChapter routes open-source sites through generic adapter', () => {
  const doc = new MockDocument() as unknown as Document;
  const body = (doc as any).body as MockElement;

  const content = new MockElement('DIV');
  content.id = 'chaptercontent';
  for (let i = 0; i < 4; i++) {
    const p = new MockElement('P');
    p.textContent = `Đoạn văn số ${i + 1} của truyện trên trang nguồn mở.`;
    content.append(p);
  }
  body.append(content);

  const nextLink = new MockElement('A');
  nextLink.setAttribute('href', '/read/456');
  nextLink.textContent = 'Chương tiếp';
  body.append(nextLink);

  const chapter = extractChapter(doc, 'https://sangtacviet.vip/truyen/123/chuong-1');
  if (!chapter) throw new Error('Router failed to extract');
  if (chapter.siteKey !== 'generic') {
    throw new Error(`Expected siteKey generic, got ${chapter.siteKey}`);
  }
  if (chapter.paragraphs.length !== 4) {
    throw new Error(`Expected 4 paragraphs, got ${chapter.paragraphs.length}`);
  }
  if (chapter.nextChapterUrl !== 'https://sangtacviet.vip/read/456') {
    throw new Error(`Unexpected nextChapterUrl: ${chapter.nextChapterUrl}`);
  }
});

console.log('🎉 TẤT CẢ 5 BỘ TEST GENERIC ADAPTER ĐỀU ĐẠT 100%!');
