import { BookDocument } from '@/types/book';

const ARABIC_CHAR_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;
const ARABIC_GLOBAL_REGEX = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/g;

/**
 * Returns true if the text is predominantly RTL (Arabic script).
 */
export function isRtlText(text: string): boolean {
  if (!text || !ARABIC_CHAR_REGEX.test(text)) return false;
  const arabicMatches = text.match(ARABIC_GLOBAL_REGEX);
  const arabicCount = arabicMatches ? arabicMatches.length : 0;
  const nonSpaceCount = text.replace(/\s+/g, '').length;
  return nonSpaceCount > 0 && arabicCount / nonSpaceCount >= 0.25;
}

/**
 * Returns true if the book is predominantly Arabic/RTL.
 */
export function isRtlBook(book: BookDocument): boolean {
  if (book.ocrLanguages.includes('ara') && book.ocrLanguages.length === 1) {
    return true;
  }
  const sample = book.blocks
    .slice(0, 12)
    .map((b) => b.text)
    .join(' ');
  return isRtlText(sample);
}
