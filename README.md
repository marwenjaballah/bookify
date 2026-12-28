# Bookify

**100% client-side, local-first Progressive Web App (PWA)** that transforms any PDF—digital, scanned, multi-column, or mixed—into a clean, mobile-first readable book directly in your browser.

Zero backend, zero external database, zero paid APIs. Built for free static hosting on **Vercel's Hobby plan**.

---

## Features

- **Hybrid Page Inspection & Client-Side OCR**
  - Inspects every PDF page via `pdfjs-dist` to extract native text layers when available.
  - Automatically renders scanned/image-only pages to high-DPI canvas and runs `tesseract.js` (WebAssembly) inside a reusable Web Worker with grayscale & contrast normalization.
  - Supports **English**, **French**, and **Arabic** (with **RTL** column ordering and reading direction).
- **Multi-Column & Paragraph Reflow**
  - Detects column gutters to read multi-column layouts and side-by-side cards in proper column-by-column order.
  - Fixes PDF sub-word kerning fragments, de-hyphenates wrapped lines, strips repeating headers/footers/page numbers, detects headings, and builds a Table of Contents.
- **Multi-Book Background Queue (Up to 3 Parallel) & Resume**
  - Drop or select multiple PDFs at once—processes up to **3 books concurrently** while queuing extras automatically.
  - Minimize conversions to the background and continue browsing or reading other books.
  - Checkpoints progress per page in **IndexedDB** so interrupted long OCR jobs can be resumed after a refresh or tab close.
- **In-App Mobile Reader & Original PDF Comparison**
  - Font-size-aware pagination with chapter-start breaks, `A-` / `A+` text sizing, `Light` / `Sepia` / `Dark` themes, `Sans` / `Serif` fonts, and persistent reading progress.
  - Switch between **Mobile View** and **Original PDF** at any time to verify against the source scan.
- **Instant Mobile PDF Export**
  - Generates reflowed mobile-sized PDFs (`Phone 4.3" × 7.5"`, `A6 Pocket`, `6" × 9" Reader`) with `pdf-lib`, including a title page, Table of Contents, and running page numbers—instant re-export when changing typography without re-running OCR.
- **Offline-First PWA**
  - Installable via Web App Manifest and Service Worker (`public/sw.js`) with all books, presets, and conversion checkpoints stored locally in IndexedDB.

---

## Tech Stack

- **Framework:** Next.js 15 (App Router, `output: 'export'` static build) + TypeScript + Tailwind CSS v4
- **PDF Parsing & Rendering:** `pdfjs-dist` (local offline worker copied via `postinstall`)
- **Client-Side OCR:** `tesseract.js` (WASM in dedicated Web Worker `src/workers/ocr.worker.ts`)
- **Mobile PDF Generation:** `pdf-lib`
- **Local Storage:** IndexedDB via `idb`
- **Icons:** `lucide-react`

---

## Project Structure

```text
src/
├── app/
│   ├── globals.css          # Editorial theme tokens & typography variables
│   ├── layout.tsx           # PWA metadata, viewport & Google Fonts links
│   ├── not-found.tsx        # Static 404 fallback
│   └── page.tsx             # App shell & 3-concurrent conversion queue
├── components/
│   ├── BackgroundJobBanner.tsx  # Live multi-book background progress & resume banner
│   ├── LibraryView.tsx          # Reading Shelf, category filters & local library
│   ├── PwaRegistrar.tsx         # Service worker registration & install prompt
│   ├── ReaderPreview.tsx        # Mobile reader, typography drawer & Original PDF view
│   └── TransformFlow.tsx        # 3-step File → Reflow → Export wizard
├── lib/
│   ├── db.ts                    # IndexedDB schema (books, presets, settings, jobs)
│   ├── pdf-exporter.ts          # Client-side mobile PDF generator (pdf-lib)
│   ├── presets.ts               # Typography, page size & OCR language presets
│   ├── rtl.ts                   # Arabic / RTL script detection helpers
│   ├── structurer.ts            # Header/footer stripping, heading & TOC extraction
│   └── pipeline/
│       └── conversion-engine.ts # Page inspection, multi-column reflow & OCR orchestration
├── types/
│   └── book.ts                  # Core TypeScript interfaces
└── workers/
    └── ocr.worker.ts            # Reusable Tesseract WASM worker + image preprocessing
public/
├── manifest.webmanifest
├── sw.js
└── icons/
```

---

## Getting Started

```bash
# Install dependencies (also copies pdf.worker.min.mjs to public/)
npm install

# Run local development server
npm run dev

# Typecheck and build static export (outputs to out/)
npm run typecheck
npm run build
```

---

## Deploying to Vercel (Free Hobby Plan)

Bookify uses `output: 'export'` in `next.config.ts`, producing a 100% static bundle in `out/` with zero serverless functions:

1. Push this repository to GitHub.
2. Import the repository in [Vercel](https://vercel.com/new).
3. Leave the default Next.js build settings (`npm run build`) and deploy—zero environment variables or backend services required.
