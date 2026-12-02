import type { ExtractedChapter } from '../../core/types';

export interface ExtractionOptions {
  skipAuthorNote?: boolean;
}

export interface SiteAdapter {
  siteKey: string;
  match(url: string): boolean;
  extract(doc: Document, url: string, options?: ExtractionOptions): Omit<ExtractedChapter, 'extractedAt'> | null;
}
