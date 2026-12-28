import { PDFDocument, PDFFont, PDFPage, rgb, StandardFonts } from 'pdf-lib';
import { BookDocument, ThemeMode, TypographyPreset } from '@/types/book';
import { PAGE_SIZE_DIMENSIONS } from '@/lib/presets';

interface ThemeColors {
  bg: ReturnType<typeof rgb>;
  text: ReturnType<typeof rgb>;
  muted: ReturnType<typeof rgb>;
  accent: ReturnType<typeof rgb>;
  divider: ReturnType<typeof rgb>;
}

function getThemeColors(theme: ThemeMode): ThemeColors {
  switch (theme) {
    case 'sepia':
      return {
        bg: rgb(0.984, 0.961, 0.914), // #FBF5E9
        text: rgb(0.243, 0.184, 0.11), // #3E2F1C
        muted: rgb(0.48, 0.39, 0.28),
        accent: rgb(0.573, 0.251, 0.055), // #92400E
        divider: rgb(0.86, 0.8, 0.7),
      };
    case 'dark':
      return {
        bg: rgb(0.059, 0.09, 0.165), // #0F172A
        text: rgb(0.886, 0.91, 0.941), // #E2E8F0
        muted: rgb(0.58, 0.64, 0.72),
        accent: rgb(0.506, 0.549, 0.973), // #818CF8
        divider: rgb(0.2, 0.25, 0.35),
      };
    case 'light':
    default:
      return {
        bg: rgb(1, 1, 1),
        text: rgb(0.118, 0.161, 0.231), // #1E293B
        muted: rgb(0.45, 0.5, 0.58),
        accent: rgb(0.31, 0.275, 0.898), // #4F46E5
        divider: rgb(0.88, 0.9, 0.94),
      };
  }
}

/**
 * Normalizes text so pdf-lib's StandardFonts (WinAnsi) never throw on smart quotes or exotic chars.
 */
function toWinAnsiSafe(input: string): string {
  const normalized = input
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/\u2014/g, '--')
    .replace(/[\u2013\u2212]/g, '-')
    .replace(/\u2026/g, '...')
    .replace(/\u00A0/g, ' ')
    .replace(/[\u2022\u25CF]/g, '*')
    .replace(/[\r\n\t]+/g, ' ');

  // Keep printable ASCII (0x20-0x7E) and Latin-1 Supplement (0xA0-0xFF)
  let out = '';
  for (let i = 0; i < normalized.length; i++) {
    const code = normalized.charCodeAt(i);
    if ((code >= 0x20 && code <= 0x7e) || (code >= 0xa0 && code <= 0xff)) {
      out += normalized[i];
    } else {
      out += ' ';
    }
  }
  return out.replace(/\s+/g, ' ').trim();
}

function wrapText(text: string, font: PDFFont, fontSize: number, maxWidth: number): string[] {
  const safe = toWinAnsiSafe(text);
  if (!safe) return [];

  const words = safe.split(' ');
  const lines: string[] = [];
  let currentLine = '';

  for (const word of words) {
    const candidate = currentLine ? `${currentLine} ${word}` : word;
    const width = font.widthOfTextAtSize(candidate, fontSize);
    if (width <= maxWidth) {
      currentLine = candidate;
    } else {
      if (currentLine) {
        lines.push(currentLine);
        currentLine = word;
      } else {
        // Word wider than line: split hard
        let chunk = '';
        for (const ch of word) {
          if (font.widthOfTextAtSize(chunk + ch, fontSize) <= maxWidth) {
            chunk += ch;
          } else {
            if (chunk) lines.push(chunk);
            chunk = ch;
          }
        }
        currentLine = chunk;
      }
    }
  }

  if (currentLine) lines.push(currentLine);
  return lines;
}

function paintPageBackground(page: PDFPage, width: number, height: number, colors: ThemeColors): void {
  page.drawRectangle({
    x: 0,
    y: 0,
    width,
    height,
    color: colors.bg,
  });
}

export async function exportBookToMobilePdf(
  book: BookDocument,
  preset: TypographyPreset
): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  pdfDoc.setTitle(toWinAnsiSafe(book.title));
  pdfDoc.setCreator('Bookify PWA');
  pdfDoc.setProducer('Bookify Client-Side Mobile PDF Engine');

  const dims = PAGE_SIZE_DIMENSIONS[preset.pageSize] || PAGE_SIZE_DIMENSIONS.phone;
  const { widthPt: pageWidth, heightPt: pageHeight } = dims;
  const margin = Math.max(16, Math.min(preset.marginPt, pageWidth * 0.22));
  const contentWidth = pageWidth - margin * 2;
  const headerArea = 22;
  const footerArea = 24;
  const topY = pageHeight - margin - headerArea;
  const bottomY = margin + footerArea;

  const colors = getThemeColors(preset.theme);

  const regularFont = await pdfDoc.embedFont(
    preset.fontFamily === 'sans'
      ? StandardFonts.Helvetica
      : preset.fontFamily === 'mono'
        ? StandardFonts.Courier
        : StandardFonts.TimesRoman
  );
  const boldFont = await pdfDoc.embedFont(
    preset.fontFamily === 'sans'
      ? StandardFonts.HelveticaBold
      : preset.fontFamily === 'mono'
        ? StandardFonts.CourierBold
        : StandardFonts.TimesRomanBold
  );

  // 1. Create Title Page at index 0
  const titlePage = pdfDoc.addPage([pageWidth, pageHeight]);
  paintPageBackground(titlePage, pageWidth, pageHeight, colors);

  const titleFontSize = Math.min(24, Math.max(16, preset.fontSize * 1.75));
  const titleLines = wrapText(book.title, boldFont, titleFontSize, contentWidth);
  let titleY = pageHeight * 0.62;

  for (const line of titleLines) {
    titlePage.drawText(line, {
      x: margin,
      y: titleY,
      size: titleFontSize,
      font: boldFont,
      color: colors.text,
    });
    titleY -= titleFontSize * 1.3;
  }

  titlePage.drawLine({
    start: { x: margin, y: titleY - 6 },
    end: { x: margin + Math.min(80, contentWidth * 0.35), y: titleY - 6 },
    thickness: 2,
    color: colors.accent,
  });

  titlePage.drawText(
    toWinAnsiSafe(`Mobile Edition • ${book.totalPages} source pages • ${preset.name}`),
    {
      x: margin,
      y: titleY - 26,
      size: 9,
      font: regularFont,
      color: colors.muted,
    }
  );

  titlePage.drawText('Generated locally by Bookify', {
    x: margin,
    y: margin + 8,
    size: 8,
    font: regularFont,
    color: colors.muted,
  });

  // 2. Layout body pages and record heading destinations for TOC
  interface TocTarget {
    title: string;
    level: 1 | 2 | 3;
    bodyPageIndex: number; // 0-based index among body pages
  }
  const tocTargets: TocTarget[] = [];
  const bodyPages: PDFPage[] = [];

  const createBodyPage = (): { page: PDFPage; cursorY: number } => {
    const page = pdfDoc.addPage([pageWidth, pageHeight]);
    paintPageBackground(page, pageWidth, pageHeight, colors);
    bodyPages.push(page);
    return { page, cursorY: topY };
  };

  let { page: currentPage, cursorY } = createBodyPage();
  const bodyFontSize = preset.fontSize;
  const bodyLineStep = bodyFontSize * preset.lineHeight;
  const paragraphGap = bodyFontSize * 0.65;

  for (const block of book.blocks) {
    if (block.type === 'heading') {
      const level = block.level ?? 2;
      const headingSize =
        level === 1 ? bodyFontSize * 1.4 : level === 2 ? bodyFontSize * 1.2 : bodyFontSize * 1.08;
      const headingStep = headingSize * 1.32;
      const lines = wrapText(block.text, boldFont, headingSize, contentWidth);
      if (lines.length === 0) continue;

      const neededHeight = lines.length * headingStep + bodyFontSize * 1.2;
      if (cursorY - neededHeight < bottomY) {
        ({ page: currentPage, cursorY } = createBodyPage());
      } else if (cursorY < topY - 4) {
        cursorY -= bodyFontSize * 0.8;
      }

      tocTargets.push({
        title: toWinAnsiSafe(block.text),
        level,
        bodyPageIndex: bodyPages.length - 1,
      });

      for (const line of lines) {
        if (cursorY - headingStep < bottomY) {
          ({ page: currentPage, cursorY } = createBodyPage());
        }
        currentPage.drawText(line, {
          x: margin,
          y: cursorY,
          size: headingSize,
          font: boldFont,
          color: level === 1 ? colors.accent : colors.text,
        });
        cursorY -= headingStep;
      }

      cursorY -= bodyFontSize * 0.35;
      continue;
    }

    // Paragraph block
    const lines = wrapText(block.text, regularFont, bodyFontSize, contentWidth);
    if (lines.length === 0) continue;

    for (const line of lines) {
      if (cursorY - bodyLineStep < bottomY) {
        ({ page: currentPage, cursorY } = createBodyPage());
      }
      currentPage.drawText(line, {
        x: margin,
        y: cursorY,
        size: bodyFontSize,
        font: regularFont,
        color: colors.text,
      });
      cursorY -= bodyLineStep;
    }
    cursorY -= paragraphGap;
  }

  // 3. Insert Table of Contents pages right after Title Page (index 1)
  const tocPages: PDFPage[] = [];
  if (tocTargets.length > 0) {
    const tocLineHeight = 14;
    const entriesPerTocPage = Math.max(8, Math.floor((topY - bottomY - 26) / tocLineHeight));
    const totalTocPages = Math.ceil(tocTargets.length / entriesPerTocPage);

    for (let t = 0; t < totalTocPages; t++) {
      const tocPage = pdfDoc.insertPage(1 + t, [pageWidth, pageHeight]);
      paintPageBackground(tocPage, pageWidth, pageHeight, colors);
      tocPages.push(tocPage);

      let y = topY;
      if (t === 0) {
        tocPage.drawText('Table of Contents', {
          x: margin,
          y,
          size: Math.min(16, bodyFontSize * 1.35),
          font: boldFont,
          color: colors.accent,
        });
        y -= 24;
      }

      const slice = tocTargets.slice(t * entriesPerTocPage, (t + 1) * entriesPerTocPage);
      for (const entry of slice) {
        const finalPageNum = 1 + totalTocPages + entry.bodyPageIndex + 1;
        const pageLabel = String(finalPageNum);
        const pageLabelWidth = regularFont.widthOfTextAtSize(pageLabel, 9);
        const indent = entry.level === 1 ? 0 : entry.level === 2 ? 10 : 18;
        const maxTitleWidth = contentWidth - indent - pageLabelWidth - 12;

        let displayTitle = entry.title;
        while (
          displayTitle.length > 4 &&
          regularFont.widthOfTextAtSize(displayTitle, 9.5) > maxTitleWidth
        ) {
          displayTitle = displayTitle.slice(0, -4) + '...';
        }

        tocPage.drawText(displayTitle, {
          x: margin + indent,
          y,
          size: 9.5,
          font: entry.level === 1 ? boldFont : regularFont,
          color: colors.text,
        });

        tocPage.drawText(pageLabel, {
          x: pageWidth - margin - pageLabelWidth,
          y,
          size: 9,
          font: regularFont,
          color: colors.muted,
        });

        y -= tocLineHeight;
      }
    }
  }

  // 4. Stamp subtle running header & page numbers on all body pages
  const shortTitle = toWinAnsiSafe(book.title).slice(0, 42);
  const totalBookPages = pdfDoc.getPageCount();
  const bodyStartPageNum = 1 + tocPages.length + 1;

  bodyPages.forEach((page, idx) => {
    const pageNum = bodyStartPageNum + idx;
    page.drawText(shortTitle, {
      x: margin,
      y: pageHeight - margin - 6,
      size: 7.5,
      font: regularFont,
      color: colors.muted,
    });

    const footerText = `${pageNum} / ${totalBookPages}`;
    const footerWidth = regularFont.widthOfTextAtSize(footerText, 8);
    page.drawText(footerText, {
      x: (pageWidth - footerWidth) / 2,
      y: margin + 6,
      size: 8,
      font: regularFont,
      color: colors.muted,
    });
  });

  return pdfDoc.save();
}
