import { BookBlock, RawLine, RawPageContent, TocEntry } from '@/types/book';

export type { RawLine, RawPageContent };

const PAGE_NUMBER_REGEX =
  /^(?:page\s*)?\d{1,4}(?:\s*(?:of|\/)\s*\d{1,4})?$|^[-–—•]\s*\d{1,4}\s*[-–—•]$/i;

const CHAPTER_HEADING_REGEX =
  /^(?:chapter|chapitre|part|section|book|appendix|prologue|epilogue|introduction|conclusion|preface)\b[\s:.-]*(?:[ivxlcdm\d]+)?/i;

function normalizeForRepeatCheck(line: string): string {
  return line
    .trim()
    .replace(/\d+/g, '#')
    .replace(/\s+/g, ' ')
    .toLowerCase();
}

function isLikelyPageNumber(line: string): boolean {
  return PAGE_NUMBER_REGEX.test(line.trim());
}

function isLikelyHeading(text: string, fontSize: number | undefined, medianFontSize: number): {
  isHeading: boolean;
  level: 1 | 2 | 3;
} {
  const trimmed = text.trim();
  if (!trimmed || trimmed.length > 110) {
    return { isHeading: false, level: 2 };
  }

  // Strong font-size signal from native PDF text
  if (fontSize && medianFontSize > 0) {
    const ratio = fontSize / medianFontSize;
    if (ratio >= 1.55) return { isHeading: true, level: 1 };
    if (ratio >= 1.24) return { isHeading: true, level: 2 };
  }

  // Chapter / Section keywords
  if (CHAPTER_HEADING_REGEX.test(trimmed) && trimmed.length <= 80) {
    return { isHeading: true, level: 1 };
  }

  // Numbered section headings like "1. Overview" or "2.3 Methodology"
  if (/^\d+(?:\.\d+){0,2}\s+[A-ZÀ-ÖØ-Ý\u0600-\u06FF].{2,70}$/.test(trimmed) && !trimmed.endsWith('.')) {
    const level = trimmed.includes('.') && /^\d+\.\d+/.test(trimmed) ? 3 : 2;
    return { isHeading: true, level };
  }

  // Short ALL CAPS standalone lines (with at least 3 letters)
  const letters = trimmed.replace(/[^a-zA-ZÀ-ÿ]/g, '');
  if (
    letters.length >= 3 &&
    letters.length <= 60 &&
    letters === letters.toUpperCase() &&
    trimmed.split(/\s+/).length <= 10 &&
    !trimmed.endsWith('.')
  ) {
    return { isHeading: true, level: 2 };
  }

  return { isHeading: false, level: 2 };
}

function computeMedianFontSize(pages: RawPageContent[]): number {
  const sizes: number[] = [];
  for (const page of pages) {
    for (const line of page.lines) {
      if (line.fontSize && line.fontSize > 4 && line.text.trim().length > 15) {
        sizes.push(line.fontSize);
      }
    }
  }
  if (sizes.length === 0) return 11;
  sizes.sort((a, b) => a - b);
  return sizes[Math.floor(sizes.length / 2)];
}

/**
 * Cleans repeating headers/footers, removes standalone page numbers,
 * detects headings, and merges wrapped lines into readable paragraphs.
 */
export function structurePages(
  pages: RawPageContent[],
  options: { stripHeaders?: boolean } = {}
): {
  blocks: BookBlock[];
  toc: TocEntry[];
} {
  const { stripHeaders = true } = options;
  const medianFontSize = computeMedianFontSize(pages);

  // 1. Detect repeating top/bottom header & footer lines across pages
  const topCounts = new Map<string, number>();
  const bottomCounts = new Map<string, number>();

  for (const page of pages) {
    const nonEmpty = page.lines.map((l) => l.text.trim()).filter(Boolean);
    if (nonEmpty.length === 0) continue;

    const topCandidates = nonEmpty.slice(0, 2);
    const bottomCandidates = nonEmpty.slice(-2);

    for (const t of new Set(topCandidates.map(normalizeForRepeatCheck))) {
      if (t.length > 0 && t.length <= 90) {
        topCounts.set(t, (topCounts.get(t) ?? 0) + 1);
      }
    }
    for (const b of new Set(bottomCandidates.map(normalizeForRepeatCheck))) {
      if (b.length > 0 && b.length <= 90) {
        bottomCounts.set(b, (bottomCounts.get(b) ?? 0) + 1);
      }
    }
  }

  const repeatThreshold = Math.max(3, Math.floor(pages.length * 0.3));
  const repeatingHeaders = new Set(
    Array.from(topCounts.entries())
      .filter(([, count]) => count >= repeatThreshold)
      .map(([key]) => key)
  );
  const repeatingFooters = new Set(
    Array.from(bottomCounts.entries())
      .filter(([, count]) => count >= repeatThreshold)
      .map(([key]) => key)
  );

  // 2. Process each page into cleaned lines, then merge into paragraphs & headings
  const blocks: BookBlock[] = [];
  const toc: TocEntry[] = [];
  let blockIndex = 0;

  let currentParagraph = '';
  let currentParagraphPage = 1;

  const flushParagraph = () => {
    const cleaned = currentParagraph.replace(/\s+/g, ' ').trim();
    if (cleaned.length > 0) {
      blocks.push({
        id: `blk-${++blockIndex}`,
        type: 'paragraph',
        text: cleaned,
        sourcePage: currentParagraphPage,
      });
    }
    currentParagraph = '';
  };

  for (const page of pages) {
    const lines = page.lines;
    const totalLines = lines.length;

    for (let i = 0; i < totalLines; i++) {
      const raw = lines[i];
      const text = raw.text.trim();

      if (!text) {
        flushParagraph();
        continue;
      }

      // Skip standalone page numbers & repeating headers/footers when enabled
      if (stripHeaders) {
        if (isLikelyPageNumber(text)) {
          continue;
        }
        const norm = normalizeForRepeatCheck(text);
        if (i < 2 && repeatingHeaders.has(norm)) {
          continue;
        }
        if (i >= totalLines - 2 && repeatingFooters.has(norm)) {
          continue;
        }
      }

      const headingCheck = isLikelyHeading(text, raw.fontSize, medianFontSize);
      if (headingCheck.isHeading) {
        flushParagraph();
        const id = `blk-${++blockIndex}`;
        blocks.push({
          id,
          type: 'heading',
          level: headingCheck.level,
          text,
          sourcePage: page.pageNumber,
        });
        toc.push({
          id,
          title: text,
          level: headingCheck.level,
          sourcePage: page.pageNumber,
        });
        continue;
      }

      // Append to current paragraph, handling hyphenated line wraps
      if (!currentParagraph) {
        currentParagraphPage = page.pageNumber;
        currentParagraph = text;
      } else if (currentParagraph.endsWith('-') && !currentParagraph.endsWith('--')) {
        // De-hyphenate wrapped word
        currentParagraph = currentParagraph.slice(0, -1) + text;
      } else {
        currentParagraph += ' ' + text;
      }

      // If line ends with terminal punctuation and is relatively short, treat as paragraph end
      if (/[.!?؟»”"')\]]$/.test(text) && text.length < 62) {
        flushParagraph();
      }
    }

    // End of page: flush if paragraph already ends with terminal punctuation
    if (/[.!?؟»”"')\]]$/.test(currentParagraph.trim())) {
      flushParagraph();
    }
  }

  flushParagraph();

  return { blocks, toc };
}
