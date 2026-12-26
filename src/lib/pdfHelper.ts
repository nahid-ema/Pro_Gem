import domToImage from 'dom-to-image-more';
import { jsPDF } from 'jspdf';

interface PDFExportOptions {
  fileName: string;
  format?: 'a4' | 'a5';
  orientation?: 'portrait' | 'landscape';
  marginMm?: number;
  scale?: number;
}

export interface ThermalReceiptPDFOptions {
  fileName: string;
  /** Physical paper roll width in mm (default 58mm = 164.4pt) */
  paperWidthMm?: number;
  /** Printable DOM capture width in mm (default 48mm for 58mm thermal printheads) */
  printableWidthMm?: number;
  /** Minimal horizontal outer margin in mm (default 0mm — inner 1mm padding is inside the 48mm container) */
  horizontalMarginMm?: number;
  /** Minimal top & bottom outer margin in mm (default 0.5mm) */
  verticalMarginMm?: number;
  /** High-DPI capture multiplier (default 4) */
  scale?: number;
}

export interface FallbackReportData {
  title: string;
  subtitle?: string;
  kpis?: { label: string; value: string }[];
  rentRows?: { date: string; room: string; tenant: string; rent: number; paid: number; due: number }[];
  expenseRows?: { date: string; category: string; desc: string; amount: number }[];
}

/**
 * Downloads a Blob safely across both top-level and iframe environments.
 */
export function downloadBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.style.display = 'none';
  document.body.appendChild(link);
  link.click();
  setTimeout(() => {
    try {
      document.body.removeChild(link);
      URL.revokeObjectURL(url);
    } catch (_) {}
  }, 4000);
}

/**
 * Fallback PDF generator using native jsPDF drawing if DOM-to-canvas ever encounters an unexpected error.
 */
function generateNativePDF(data: FallbackReportData, fileName: string) {
  const pdf = new jsPDF({
    orientation: 'portrait',
    unit: 'mm',
    format: 'a4',
  });

  let y = 18;
  pdf.setFont('helvetica', 'bold');
  pdf.setFontSize(18);
  pdf.text(data.title, 14, y);

  y += 7;
  if (data.subtitle) {
    pdf.setFont('helvetica', 'normal');
    pdf.setFontSize(11);
    pdf.setTextColor(100, 116, 139);
    pdf.text(data.subtitle, 14, y);
    y += 10;
  }

  // Draw separator
  pdf.setDrawColor(30, 41, 59);
  pdf.setLineWidth(0.5);
  pdf.line(14, y, 196, y);
  y += 8;

  // KPIs
  if (data.kpis && data.kpis.length > 0) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(10);
    pdf.setTextColor(15, 23, 42);

    let kpiX = 14;
    data.kpis.forEach((kpi, idx) => {
      pdf.setFillColor(248, 250, 252);
      pdf.setDrawColor(226, 232, 240);
      pdf.roundedRect(kpiX, y, 28, 16, 2, 2, 'FD');
      pdf.setFontSize(8);
      pdf.setTextColor(100, 116, 139);
      pdf.text(kpi.label, kpiX + 2, y + 5);
      pdf.setFontSize(10);
      pdf.setTextColor(15, 23, 42);
      pdf.text(kpi.value, kpiX + 2, y + 12);
      kpiX += 31;
      if (idx === 5) {
        y += 18;
        kpiX = 14;
      }
    });
    y += 22;
  }

  // Rent Records
  if (data.rentRows && data.rentRows.length > 0) {
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(15, 23, 42);
    pdf.text('Rent Collection Register', 14, y);
    y += 6;

    pdf.setFontSize(8);
    pdf.setFillColor(241, 245, 249);
    pdf.rect(14, y, 182, 6, 'F');
    pdf.setTextColor(51, 65, 85);
    pdf.text('Date', 16, y + 4);
    pdf.text('Room', 40, y + 4);
    pdf.text('Tenant', 65, y + 4);
    pdf.text('Expected', 120, y + 4);
    pdf.text('Paid', 145, y + 4);
    pdf.text('Due', 170, y + 4);
    y += 7;

    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(15, 23, 42);

    data.rentRows.forEach((r) => {
      if (y > 275) {
        pdf.addPage();
        y = 15;
      }
      pdf.text(r.date, 16, y + 4);
      pdf.text(r.room, 40, y + 4);
      pdf.text(r.tenant.substring(0, 25), 65, y + 4);
      pdf.text(String(r.rent), 120, y + 4);
      pdf.text(String(r.paid), 145, y + 4);
      pdf.text(String(r.due), 170, y + 4);
      pdf.setDrawColor(241, 245, 249);
      pdf.line(14, y + 5, 196, y + 5);
      y += 6;
    });
    y += 6;
  }

  // Operating Expenses
  if (data.expenseRows && data.expenseRows.length > 0) {
    if (y > 250) {
      pdf.addPage();
      y = 15;
    }
    pdf.setFont('helvetica', 'bold');
    pdf.setFontSize(11);
    pdf.setTextColor(15, 23, 42);
    pdf.text('Operating Expenses', 14, y);
    y += 6;

    pdf.setFontSize(8);
    pdf.setFillColor(241, 245, 249);
    pdf.rect(14, y, 182, 6, 'F');
    pdf.setTextColor(51, 65, 85);
    pdf.text('Date', 16, y + 4);
    pdf.text('Category', 40, y + 4);
    pdf.text('Description', 80, y + 4);
    pdf.text('Amount', 160, y + 4);
    y += 7;

    pdf.setFont('helvetica', 'normal');
    pdf.setTextColor(15, 23, 42);

    data.expenseRows.forEach((e) => {
      if (y > 275) {
        pdf.addPage();
        y = 15;
      }
      pdf.text(e.date, 16, y + 4);
      pdf.text(e.category, 40, y + 4);
      pdf.text(e.desc.substring(0, 40), 80, y + 4);
      pdf.text(String(e.amount), 160, y + 4);
      pdf.setDrawColor(241, 245, 249);
      pdf.line(14, y + 5, 196, y + 5);
      y += 6;
    });
  }

  const blob = pdf.output('blob');
  downloadBlob(blob, fileName);
}

/**
 * Exports an HTML element to a multi-page PDF document.
 * Automatically splits long elements across pages so no content is cut off.
 */
export async function exportElementToPDF(
  element: HTMLElement,
  options: PDFExportOptions,
  fallbackData?: FallbackReportData
): Promise<void> {
  const {
    fileName,
    format = 'a4',
    orientation = 'portrait',
    marginMm = 8,
    scale = 2,
  } = options;

  try {
    // 1. Prepare element for capture
    // To ensure the element is captured at its full unconstrained height (avoiding modal scroll limits),
    // we clone it, attach it to the body with absolute positioning and max-content height.
    const clone = element.cloneNode(true) as HTMLElement;
    clone.style.position = 'absolute';
    clone.style.top = '-9999px';
    clone.style.left = '0';
    clone.style.width = `${element.scrollWidth || 1024}px`;
    clone.style.height = 'max-content';
    clone.style.maxHeight = 'none';
    clone.style.overflow = 'visible';
    clone.style.zIndex = '-9999';
    
    // Ensure nested scrollable areas in the clone are expanded
    const scrollables = clone.querySelectorAll('.overflow-y-auto, .overflow-x-auto, .overflow-hidden');
    scrollables.forEach(el => {
      if (el instanceof HTMLElement) {
        el.style.overflow = 'visible';
        el.style.maxHeight = 'none';
        el.style.height = 'max-content';
      }
    });

    document.body.appendChild(clone);

    // Wait a brief moment for the browser to calculate the layout of the clone
    await new Promise((resolve) => setTimeout(resolve, 100));

    const width = clone.scrollWidth || 1024;
    const height = clone.scrollHeight || 1400;

    console.log('PDF Export Dimensions:', {
      width,
      height,
      scrollWidth: clone.scrollWidth,
      scrollHeight: clone.scrollHeight,
    });

    const canvas = await domToImage.toCanvas(clone, {
      bgcolor: '#ffffff',
      width: width * scale,
      height: height * scale,
      style: {
        transform: `scale(${scale})`,
        transformOrigin: 'top left',
        width: `${width}px`,
        height: `${height}px`,
        maxHeight: 'none',
        overflow: 'visible',
      },
    });

    // Cleanup clone
    document.body.removeChild(clone);

    console.log('Canvas generated:', {
      canvasWidth: canvas.width,
      canvasHeight: canvas.height,
    });

    // 2. Determine PDF page dimensions in mm
    const pdf = new jsPDF({
      orientation,
      unit: 'mm',
      format,
      compress: true,
    });

    const pageWidth = pdf.internal.pageSize.getWidth();
    const pageHeight = pdf.internal.pageSize.getHeight();

    const printableWidthMm = pageWidth - marginMm * 2;
    const printableHeightMm = pageHeight - marginMm * 2;

    // Calculate pixel-to-mm ratio
    const pxPerMm = canvas.width / printableWidthMm;
    const pageHeightPx = Math.floor(printableHeightMm * pxPerMm);

    const totalPages = Math.ceil(canvas.height / pageHeightPx);

    if (totalPages <= 1) {
      // Single page
      const imgData = canvas.toDataURL('image/png');
      const imgHeightMm = (canvas.height * printableWidthMm) / canvas.width;
      pdf.addImage(imgData, 'PNG', marginMm, marginMm, printableWidthMm, imgHeightMm);
    } else {
      // Multi-page slicing so tall reports never cut off
      for (let page = 0; page < totalPages; page++) {
        const sourceY = page * pageHeightPx;
        const sourceHeight = Math.min(pageHeightPx, canvas.height - sourceY);

        const pageCanvas = document.createElement('canvas');
        pageCanvas.width = canvas.width;
        pageCanvas.height = sourceHeight;
        const pageCtx = pageCanvas.getContext('2d');

        if (pageCtx) {
          pageCtx.fillStyle = '#ffffff';
          pageCtx.fillRect(0, 0, pageCanvas.width, pageCanvas.height);
          pageCtx.drawImage(
            canvas,
            0,
            sourceY,
            canvas.width,
            sourceHeight,
            0,
            0,
            canvas.width,
            sourceHeight
          );

          const pageImgData = pageCanvas.toDataURL('image/png');
          const sliceHeightMm = (sourceHeight * printableWidthMm) / canvas.width;

          if (page > 0) {
            pdf.addPage();
          }

          pdf.addImage(
            pageImgData,
            'PNG',
            marginMm,
            marginMm,
            printableWidthMm,
            sliceHeightMm
          );
        }
      }
    }

    // 3. Download the generated PDF blob
    const pdfBlob = pdf.output('blob');
    downloadBlob(pdfBlob, fileName);
  } catch (err) {
    console.error('Canvas PDF export failed, trying native fallback:', err);
    if (fallbackData) {
      generateNativePDF(fallbackData, fileName);
    } else {
      throw err;
    }
  }
}

const THERMAL_FONT_SAMPLE =
  'নাহিদ কুটির মালিক হাবিবুর রহমান ৩৬ হাফিজ উদ্দিন ব্যাপারী রোড উত্তর আরিচপুর টঙ্গী গাজীপুর রসিদ নং তারিখ রুম ভাড়াটিয়া মোবাইল বিলের বিবরণ টাকা মূল ঘর গ্যাস পানির ময়লার পূর্বের বকেয়া অগ্রিম সমন্বয় সর্বমোট পাওনা গৃহীত জমা অবশিষ্ট অবস্থা সম্পূর্ণ পরিশোধিত আংশিক অপরিশোধিত যাচাইকৃত কোনো স্বাক্ষরের প্রয়োজন নেই ৳০১২৩৪৫৬৭৮৯0123456789 #NK-2026-0001 PAID UNPAID PARTIAL VERIFIED';

const THERMAL_FONT_STACK = '"IBM Plex Sans", "Noto Sans Bengali", sans-serif';

/**
 * Ensures both IBM Plex Sans (Latin/digits) and Noto Sans Bengali (Bangla)
 * weights 500, 600, and 700 are fully loaded before canvas capture or printing.
 */
export async function ensureThermalFontsLoaded(): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await Promise.all([
      document.fonts.load('500 12px "IBM Plex Sans"', THERMAL_FONT_SAMPLE),
      document.fonts.load('600 12.5px "IBM Plex Sans"', THERMAL_FONT_SAMPLE),
      document.fonts.load('700 14.5px "IBM Plex Sans"', THERMAL_FONT_SAMPLE),
      document.fonts.load('500 12px "Noto Sans Bengali"', THERMAL_FONT_SAMPLE),
      document.fonts.load('600 12.5px "Noto Sans Bengali"', THERMAL_FONT_SAMPLE),
      document.fonts.load('700 14.5px "Noto Sans Bengali"', THERMAL_FONT_SAMPLE),
      document.fonts.load('700 21px "Noto Sans Bengali"', THERMAL_FONT_SAMPLE),
    ]);
    if (document.fonts.ready) {
      await document.fonts.ready;
    }
  } catch (_) {
    // Proceed even if fonts loading rejects
  }
}

/**
 * Captures a 48mm thermal receipt element at high DPI in pure light mode (#000000 on #FFFFFF)
 * after waiting for bundled thermal sans webfonts (IBM Plex Sans + Noto Sans Bengali) to load.
 */
async function captureThermalReceiptCanvas(
  element: HTMLElement,
  printableWidthMm = 48,
  scale = 4
): Promise<HTMLCanvasElement> {
  await ensureThermalFontsLoaded();

  const host = document.createElement('div');
  host.style.position = 'fixed';
  host.style.top = '-99999px';
  host.style.left = '0';
  host.style.width = `${printableWidthMm}mm`;
  host.style.margin = '0';
  host.style.padding = '0';
  host.style.border = '0';
  host.style.backgroundColor = '#ffffff';
  host.style.color = '#000000';
  host.style.fontFamily = THERMAL_FONT_STACK;
  host.style.letterSpacing = 'normal';
  host.style.colorScheme = 'light';
  host.style.pointerEvents = 'none';
  host.style.zIndex = '-9999';

  const clone = element.cloneNode(true) as HTMLElement;
  clone.style.width = `${printableWidthMm}mm`;
  clone.style.maxWidth = `${printableWidthMm}mm`;
  clone.style.minWidth = `${printableWidthMm}mm`;
  clone.style.boxSizing = 'border-box';
  clone.style.height = 'auto';
  clone.style.maxHeight = 'none';
  clone.style.overflow = 'visible';
  clone.style.margin = '0';
  clone.style.padding = '0.25mm 1mm';
  clone.style.letterSpacing = 'normal';
  clone.style.backgroundColor = '#ffffff';
  clone.style.color = '#000000';
  clone.style.fontFamily = THERMAL_FONT_STACK;

  host.appendChild(clone);
  document.body.appendChild(host);

  try {
    await ensureThermalFontsLoaded();
    await new Promise<void>((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(() => resolve()))
    );

    const rect = clone.getBoundingClientRect();
    const width = Math.max(Math.ceil(rect.width), 180);
    const height = Math.max(Math.ceil(Math.max(clone.scrollHeight, rect.height)), 100);

    const canvas = await domToImage.toCanvas(clone, {
      bgcolor: '#ffffff',
      width: width * scale,
      height: height * scale,
      filterStyles: (node: Node, styleName: string) => {
        // Prevent dom-to-image-more from freezing inline text span boxes or logical sizes,
        // which causes Bangla/Latin glyph overlap inside SVG foreignObject.
        if (
          styleName === 'inline-size' ||
          styleName === 'block-size' ||
          styleName === 'min-inline-size' ||
          styleName === 'max-inline-size' ||
          styleName === 'min-block-size' ||
          styleName === 'max-block-size'
        ) {
          return false;
        }
        if (node instanceof HTMLElement && node.tagName === 'SPAN') {
          if (styleName === 'width' || styleName === 'height') {
            return false;
          }
        }
        return true;
      },
      style: {
        transform: `scale(${scale})`,
        transformOrigin: 'top left',
        width: `${width}px`,
        height: `${height}px`,
        maxHeight: 'none',
        overflow: 'visible',
        margin: '0',
        padding: '0.25mm 1mm',
        letterSpacing: 'normal',
        boxSizing: 'border-box',
        backgroundColor: '#ffffff',
        color: '#000000',
        fontFamily: THERMAL_FONT_STACK,
      },
    });

    return canvas;
  } finally {
    if (host.parentNode) {
      host.parentNode.removeChild(host);
    }
  }
}

/**
 * Exports a receipt HTML element as a STRICTLY SINGLE-PAGE 58mm thermal printer PDF.
 * - Page width: exact 58mm (164.4pt)
 * - Outer side margins: 0mm (the 48mm receipt container carries its own tight 1mm internal side padding,
 *   preventing double-margins when 58mm mini thermal printer apps map the PDF edge-to-edge onto a 48mm printhead)
 * - Top & bottom outer margins: 0.5mm (minimal anti-clipping buffer, no extra blank paper feed)
 * - Page height: dynamically calculated to tightly fit the receipt on ONE continuous page
 */
export async function exportThermalReceiptPDF(
  element: HTMLElement,
  options: ThermalReceiptPDFOptions
): Promise<void> {
  const {
    fileName,
    paperWidthMm = 58,
    printableWidthMm = 48,
    horizontalMarginMm = 0,
    verticalMarginMm = 0.5,
    scale = 4,
  } = options;

  const safeHorizontalMarginMm = Math.max(0, Math.min(horizontalMarginMm, 4));
  const safeVerticalMarginMm = Math.max(0, Math.min(verticalMarginMm, 2));
  const drawWidthMm = Number((paperWidthMm - safeHorizontalMarginMm * 2).toFixed(2));

  const canvas = await captureThermalReceiptCanvas(element, printableWidthMm, scale);

  // Calculate exact content height in mm preserving aspect ratio
  const imgHeightMm = (canvas.height * drawWidthMm) / canvas.width;
  const pageHeightMm = Number((imgHeightMm + safeVerticalMarginMm * 2).toFixed(2));
  const orientation: 'portrait' | 'landscape' = pageHeightMm >= paperWidthMm ? 'portrait' : 'landscape';

  const pdf = new jsPDF({
    orientation,
    unit: 'mm',
    format: [paperWidthMm, pageHeightMm],
    compress: true,
  });

  const imgData = canvas.toDataURL('image/png');
  pdf.addImage(
    imgData,
    'PNG',
    safeHorizontalMarginMm,
    safeVerticalMarginMm,
    drawWidthMm,
    imgHeightMm,
    undefined,
    'FAST'
  );

  const pdfBlob = pdf.output('blob');
  downloadBlob(pdfBlob, fileName);
}

/**
 * Exports a receipt HTML element as a crisp edge-to-edge thermal PNG image without excess outer margins.
 */
export async function exportThermalReceiptImage(
  element: HTMLElement,
  fileName: string,
  paperWidthMm = 48,
  printableWidthMm = 48,
  verticalMarginMm = 0.5,
  scale = 4
): Promise<void> {
  const canvas = await captureThermalReceiptCanvas(element, printableWidthMm, scale);

  const pxPerMm = canvas.width / printableWidthMm;
  const padX = Math.max(0, Math.round(((paperWidthMm - printableWidthMm) / 2) * pxPerMm));
  const padY = Math.max(0, Math.round(verticalMarginMm * pxPerMm));

  const outCanvas = document.createElement('canvas');
  outCanvas.width = canvas.width + padX * 2;
  outCanvas.height = canvas.height + padY * 2;

  const ctx = outCanvas.getContext('2d');
  if (ctx) {
    ctx.fillStyle = '#ffffff';
    ctx.fillRect(0, 0, outCanvas.width, outCanvas.height);
    ctx.drawImage(canvas, padX, padY);
  }

  await new Promise<void>((resolve, reject) => {
    outCanvas.toBlob((blob) => {
      if (!blob) {
        reject(new Error('Failed to create receipt image blob'));
        return;
      }
      downloadBlob(blob, fileName);
      resolve();
    }, 'image/png');
  });
}

