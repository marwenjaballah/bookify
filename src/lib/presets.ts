import { OcrLanguage, PageSizePreset, TypographyPreset } from '@/types/book';

export const BUILT_IN_PRESETS: TypographyPreset[] = [
  {
    id: 'classic-serif',
    name: 'Classic Serif',
    description: 'Warm book typography with generous margins',
    fontFamily: 'serif',
    fontSize: 11.5,
    lineHeight: 1.6,
    marginPt: 26,
    theme: 'light',
    pageSize: 'phone',
    isBuiltIn: true,
  },
  {
    id: 'modern-sans',
    name: 'Modern Sans',
    description: 'Crisp geometric sans for fast mobile scanning',
    fontFamily: 'sans',
    fontSize: 11,
    lineHeight: 1.55,
    marginPt: 24,
    theme: 'light',
    pageSize: 'phone',
    isBuiltIn: true,
  },
  {
    id: 'sepia-book',
    name: 'Sepia Book',
    description: 'Low-glare warm paper tone for long reading',
    fontFamily: 'serif',
    fontSize: 12,
    lineHeight: 1.65,
    marginPt: 28,
    theme: 'sepia',
    pageSize: 'a6',
    isBuiltIn: true,
  },
  {
    id: 'high-contrast',
    name: 'High Contrast',
    description: 'Dark OLED-friendly pages with crisp white text',
    fontFamily: 'sans',
    fontSize: 12,
    lineHeight: 1.6,
    marginPt: 24,
    theme: 'dark',
    pageSize: 'phone',
    isBuiltIn: true,
  },
];

export const OCR_LANGUAGES: { code: OcrLanguage; label: string; nativeName: string }[] = [
  { code: 'eng', label: 'English', nativeName: 'English' },
  { code: 'fra', label: 'French', nativeName: 'Français' },
  { code: 'ara', label: 'Arabic', nativeName: 'العربية' },
];

export const PAGE_SIZE_DIMENSIONS: Record<
  PageSizePreset,
  { label: string; widthPt: number; heightPt: number; subtitle: string }
> = {
  phone: {
    label: 'Phone (4.3" × 7.5")',
    widthPt: 310,
    heightPt: 540,
    subtitle: 'Ideal for smartphones',
  },
  a6: {
    label: 'A6 Pocket',
    widthPt: 297.64,
    heightPt: 419.53,
    subtitle: '105 × 148 mm pocket book',
  },
  trade6x9: {
    label: '6" × 9" Reader',
    widthPt: 432,
    heightPt: 648,
    subtitle: 'Standard e-reader / tablet',
  },
};

export function getPresetById(id: string, customPresets: TypographyPreset[] = []): TypographyPreset {
  return (
    customPresets.find((p) => p.id === id) ||
    BUILT_IN_PRESETS.find((p) => p.id === id) ||
    BUILT_IN_PRESETS[0]
  );
}
