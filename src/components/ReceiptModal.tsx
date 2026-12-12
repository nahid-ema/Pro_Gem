import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { RentRecord, Room, Language } from '../types';
import { getTranslation } from '../data/translations';
import { triggerPrint } from '../lib/printHelper';
import { exportThermalReceiptPDF, exportThermalReceiptImage } from '../lib/pdfHelper';

interface ReceiptModalProps {
  rentRecord: RentRecord | null;
  rooms?: Room[];
  rents?: RentRecord[];
  language: Language;
  onClose: () => void;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

const THERMAL_PAGE_STYLE_ID = 'thermal-receipt-page-style';

export const ReceiptModal: React.FC<ReceiptModalProps> = ({
  rentRecord,
  rooms = [],
  rents = [],
  language,
  onClose,
  showToast,
}) => {
  const [copied, setCopied] = useState(false);
  const [isExporting, setIsExporting] = useState(false);

  // Add print isolation hook, inject 58mm thermal @page dimensions, & Escape key dismiss
  useEffect(() => {
    if (!rentRecord) return;
    document.body.classList.add('receipt-modal-active');

    let styleEl = document.getElementById(THERMAL_PAGE_STYLE_ID) as HTMLStyleElement | null;
    if (!styleEl) {
      styleEl = document.createElement('style');
      styleEl.id = THERMAL_PAGE_STYLE_ID;
      styleEl.media = 'print';
      styleEl.textContent = `
        @page {
          size: 58mm auto;
          margin: 2mm;
        }
      `;
      document.head.appendChild(styleEl);
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.classList.remove('receipt-modal-active');
      const existingStyle = document.getElementById(THERMAL_PAGE_STYLE_ID);
      if (existingStyle && existingStyle.parentNode) {
        existingStyle.parentNode.removeChild(existingStyle);
      }
      window.removeEventListener('keydown', handleKeyDown);
    };
  }, [rentRecord, onClose]);

  if (!rentRecord) return null;

  const t = getTranslation(language);

  const formatCurrency = (val: number) => `${t.currencySymbol}${val.toLocaleString()}`;

  // Find matching room details for breakdown
  const matchedRoom = rooms.find(
    (r) => String(r.roomNo).trim().toLowerCase() === String(rentRecord.room).trim().toLowerCase()
  );

  const gasBill = matchedRoom ? (matchedRoom.gasBill || 0) : 0;
  const waterBill = matchedRoom ? (matchedRoom.waterBill || 0) : 0;
  const wasteBill = matchedRoom ? (matchedRoom.wasteBill || 0) : 0;
  const utilitySum = gasBill + waterBill + wasteBill;

  let houseRent = matchedRoom ? (matchedRoom.rentAmount || 0) : rentRecord.rent;
  if (matchedRoom && utilitySum > 0 && rentRecord.rent >= utilitySum) {
    houseRent = rentRecord.rent - utilitySum;
  }

  const hasBillBreakdown = matchedRoom && utilitySum > 0;
  const currentMonthRent = rentRecord.rent;

  // Determine previous due or advance for this tenant/room
  let previousDue = rentRecord.previousDue ?? 0;
  if (rentRecord.previousDue === undefined && rents && rents.length > 0) {
    const recordDate = rentRecord.date || '';
    const roomKey = (rentRecord.room || '').trim().toLowerCase();
    const tenantKey = (rentRecord.tenant || '').trim().toLowerCase();

    const priorRecords = rents.filter((r) => {
      if (!r || r.id === rentRecord.id) return false;
      const rRoom = (r.room || '').trim().toLowerCase();
      const rTenant = (r.tenant || '').trim().toLowerCase();
      if (rRoom !== roomKey && rTenant !== tenantKey) return false;

      if (r.date && recordDate) {
        if (r.date < recordDate) return true;
        if (r.date === recordDate) {
          return (r.createdAt || '') < (rentRecord.createdAt || '') || r.id < rentRecord.id;
        }
      }
      return false;
    });

    const priorRentSum = priorRecords.reduce((sum, r) => sum + (r.rent || 0), 0);
    const priorPaidSum = priorRecords.reduce((sum, r) => sum + (r.paid || 0), 0);
    const priorBalance = priorRentSum - priorPaidSum;
    if (priorBalance !== 0) {
      previousDue = priorBalance;
    }
  }

  const totalPayable = currentMonthRent + previousDue;
  const calculatedDue = totalPayable - rentRecord.paid;
  const effectiveDue = rentRecord.previousDue !== undefined ? rentRecord.due : calculatedDue;

  const receiptCode = `#NK-${rentRecord.id.substring(0, 8).toUpperCase()}`;

  const handlePrintReceipt = () => {
    triggerPrint(language, rentRecord.id, showToast);
  };

  const handleDownloadImage = async () => {
    const el = document.getElementById('receiptContent');
    if (!el) return;
    try {
      setIsExporting(true);
      await exportThermalReceiptImage(
        el,
        `nahid-kutir-receipt-NK-${rentRecord.id.substring(0, 8).toUpperCase()}.png`,
        58,
        48,
        2.5,
        4
      );
      showToast?.(
        language === 'bn' ? '✓ রসিদের ছবি ডাউনলোড সম্পন্ন হয়েছে!' : '✓ Receipt image downloaded successfully!'
      );
    } catch (err) {
      console.error('Download image error:', err);
      showToast?.(language === 'bn' ? 'ছবি তৈরি ব্যর্থ হয়েছে' : 'Failed to export image', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const handleDownloadPDF = async () => {
    const el = document.getElementById('receiptContent');
    if (!el) return;
    try {
      setIsExporting(true);
      await exportThermalReceiptPDF(el, {
        fileName: `nahid-kutir-receipt-NK-${rentRecord.id.substring(0, 8).toUpperCase()}.pdf`,
        paperWidthMm: 58,
        printableWidthMm: 48,
        verticalMarginMm: 2.5,
        scale: 4,
      });
      showToast?.(
        language === 'bn'
          ? '✓ ৫৮মিমি থার্মাল PDF রসিদ ডাউনলোড হয়েছে!'
          : '✓ 58mm thermal PDF receipt downloaded!'
      );
    } catch (err) {
      console.error('Download PDF error:', err);
      showToast?.(language === 'bn' ? 'PDF তৈরি ব্যর্থ হয়েছে' : 'Failed to export PDF', 'error');
    } finally {
      setIsExporting(false);
    }
  };

  const getWhatsAppShareUrl = () => {
    const cleanPhone = rentRecord.phone.replace(/[^0-9]/g, '');
    const phoneWithCode = cleanPhone.startsWith('88') ? cleanPhone : `88${cleanPhone}`;

    let breakdownText = '';
    if (hasBillBreakdown) {
      breakdownText = language === 'bn'
        ? `\n\n*বিলের বিস্তারিত বিবরণ:*\n• বাসা ভাড়া: ৳${houseRent.toLocaleString()}\n• গ্যাস বিল: ৳${gasBill.toLocaleString()}\n• পানির বিল: ৳${waterBill.toLocaleString()}\n• ময়লার বিল: ৳${wasteBill.toLocaleString()}`
        : `\n\n*Bill Breakdown:*\n• House Rent: ৳${houseRent.toLocaleString()}\n• Gas Bill: ৳${gasBill.toLocaleString()}\n• Water Bill: ৳${waterBill.toLocaleString()}\n• Waste Bill: ৳${wasteBill.toLocaleString()}`;
    }

    let prevDueText = '';
    if (previousDue > 0) {
      prevDueText = language === 'bn' ? `\n• পূর্বের বকেয়া: +৳${previousDue.toLocaleString()}` : `\n• Previous Due: +৳${previousDue.toLocaleString()}`;
    } else if (previousDue < 0) {
      prevDueText = language === 'bn' ? `\n• পূর্বের অগ্রিম সমন্বয়: -৳${Math.abs(previousDue).toLocaleString()}` : `\n• Previous Advance Adjusted: -৳${Math.abs(previousDue).toLocaleString()}`;
    }

    const dueStatusText = effectiveDue < 0
      ? (language === 'bn' ? `অগ্রিম জমা: ৳${Math.abs(effectiveDue).toLocaleString()}` : `Advance Payment: ৳${Math.abs(effectiveDue).toLocaleString()}`)
      : (effectiveDue === 0
          ? (language === 'bn' ? 'অবশিষ্ট বকেয়া: ৳০ (সম্পূর্ণ পরিশোধিত)' : 'Remaining Due: ৳0 (Paid in Full)')
          : (language === 'bn' ? `অবশিষ্ট বকেয়া: ৳${effectiveDue.toLocaleString()}` : `Remaining Due: ৳${effectiveDue.toLocaleString()}`));

    const message = language === 'bn'
      ? `*নাহিদ কুটির — ভাড়া পরিশোধের রসিদ*\n\nরসিদ নং: ${receiptCode}\nতারিখ: ${rentRecord.date}\nভাড়াটিয়া: ${rentRecord.tenant}\nরুম: ${rentRecord.room}${breakdownText}${prevDueText}\n\n------------------------------\nমোট পাওনা: ৳${totalPayable.toLocaleString()}\nজমা দেওয়া হয়েছে: ৳${rentRecord.paid.toLocaleString()}\n${dueStatusText}\n\nনাহিদ কুটিরে থাকার জন্য ধন্যবাদ!`
      : `*Nahid Kutir — Rent Payment Receipt*\n\nReceipt No: ${receiptCode}\nDate: ${rentRecord.date}\nTenant: ${rentRecord.tenant}\nRoom: ${rentRecord.room}${breakdownText}${prevDueText}\n\n------------------------------\nTotal Payable: ৳${totalPayable.toLocaleString()}\nPaid Amount: ৳${rentRecord.paid.toLocaleString()}\n${dueStatusText}\n\nThank you for staying at Nahid Kutir!`;

    return `https://wa.me/${phoneWithCode}?text=${encodeURIComponent(message)}`;
  };

  const handleCopyReceipt = () => {
    let breakdownText = '';
    if (hasBillBreakdown) {
      breakdownText = language === 'bn'
        ? ` | ভাড়া: ৳${houseRent.toLocaleString()}, গ্যাস: ৳${gasBill.toLocaleString()}, পানি: ৳${waterBill.toLocaleString()}, ময়লা: ৳${wasteBill.toLocaleString()}`
        : ` | Rent: ৳${houseRent.toLocaleString()}, Gas: ৳${gasBill.toLocaleString()}, Water: ৳${waterBill.toLocaleString()}, Waste: ৳${wasteBill.toLocaleString()}`;
    }

    const prevDueSummary = previousDue > 0
      ? (language === 'bn' ? ` | পূর্বের বকেয়া: ৳${previousDue.toLocaleString()}` : ` | Prev Due: ৳${previousDue.toLocaleString()}`)
      : (previousDue < 0 ? (language === 'bn' ? ` | অগ্রিম সমন্বয়: ৳${Math.abs(previousDue).toLocaleString()}` : ` | Advance Adj: ৳${Math.abs(previousDue).toLocaleString()}`) : '');

    const copyDueText = effectiveDue < 0
      ? (language === 'bn' ? `অগ্রিম: ৳${Math.abs(effectiveDue).toLocaleString()}` : `Advance: ৳${Math.abs(effectiveDue).toLocaleString()}`)
      : (effectiveDue === 0
          ? (language === 'bn' ? 'বকেয়া: ৳০ (পরিশোধিত)' : 'Due: ৳0 (Paid)')
          : (language === 'bn' ? `বকেয়া: ৳${effectiveDue.toLocaleString()}` : `Due: ৳${effectiveDue.toLocaleString()}`));

    const summary = language === 'bn'
      ? `নাহিদ কুটির রসিদ (${receiptCode})\nতারিখ: ${rentRecord.date}\nভাড়াটিয়া: ${rentRecord.tenant} (রুম ${rentRecord.room})${breakdownText}${prevDueSummary}\nমোট প্রদেয়: ৳${totalPayable.toLocaleString()} | জমা: ৳${rentRecord.paid.toLocaleString()} | ${copyDueText}`
      : `Nahid Kutir Receipt (${receiptCode})\nDate: ${rentRecord.date}\nTenant: ${rentRecord.tenant} (Room ${rentRecord.room})${breakdownText}${prevDueSummary}\nTotal: ৳${totalPayable.toLocaleString()} | Paid: ৳${rentRecord.paid.toLocaleString()} | ${copyDueText}`;

    navigator.clipboard.writeText(summary);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const isFullyPaid = effectiveDue <= 0;
  const isPartiallyPaid = rentRecord.paid > 0 && effectiveDue > 0;

  const statusText = isFullyPaid
    ? (language === 'bn' ? 'সম্পূর্ণ পরিশোধিত (PAID)' : 'PAID IN FULL')
    : isPartiallyPaid
      ? (language === 'bn'
          ? `আংশিক জমা (বকেয়া ৳${effectiveDue.toLocaleString()})`
          : `PARTIAL (Due ৳${effectiveDue.toLocaleString()})`)
      : (language === 'bn' ? 'অপরিশোধিত (UNPAID)' : 'UNPAID');

  const avoidBreakStyle: React.CSSProperties = {
    pageBreakInside: 'avoid',
    breakInside: 'avoid',
  };

  const dashedDividerStyle: React.CSSProperties = {
    borderTop: '1px dashed #000000',
    margin: '5px 0',
    width: '100%',
  };

  const solidDividerStyle: React.CSSProperties = {
    borderTop: '1.5px solid #000000',
    margin: '5px 0',
    width: '100%',
  };

  return createPortal(
    <div
      id="receiptModalOverlay"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-xs animate-fadeIn overflow-y-auto"
    >
      <div
        id="receiptModalCard"
        className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-md w-full p-4 sm:p-5 shadow-2xl relative overflow-hidden my-auto"
      >
        {/* Modal Controls Bar (Screen Only - Hidden in Print) */}
        <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-100 dark:border-slate-800 no-print gap-2 flex-wrap">
          <div>
            <h3 className="text-xs font-bold text-slate-800 dark:text-slate-100 uppercase tracking-wider">
              {t.receiptTitle}
            </h3>
            <p className="text-[11px] text-slate-500 dark:text-slate-400">
              {language === 'bn' ? '৫৮মিমি থার্মাল প্রিন্টার ফরম্যাট' : '58mm Thermal Printer Format'}
            </p>
          </div>

          <div className="flex items-center gap-1.5 flex-wrap">
            {/* Download Image Button */}
            <button
              onClick={handleDownloadImage}
              disabled={isExporting}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
              title={language === 'bn' ? 'ছবি ডাউনলোড করুন' : 'Download Image'}
            >
              <i className="fi fi-sr-picture text-xs text-indigo-600 dark:text-indigo-400" />
              <span className="hidden sm:inline">{t.downloadImgBtn || 'ছবি'}</span>
            </button>

            {/* Download 58mm PDF Button */}
            <button
              onClick={handleDownloadPDF}
              disabled={isExporting}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
              title={language === 'bn' ? '৫৮মিমি PDF রসিদ সংরক্ষণ করুন' : 'Save 58mm PDF Receipt'}
            >
              <i className="fi fi-sr-file-pdf text-xs text-rose-600 dark:text-rose-400" />
              <span className="hidden sm:inline">{t.downloadPdfBtn || 'PDF'}</span>
            </button>

            {/* Print Button */}
            <button
              onClick={handlePrintReceipt}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
              title={language === 'bn' ? 'রসিদ প্রিন্ট করুন' : 'Print Receipt'}
            >
              <i className="fi fi-sr-print text-xs" />
              <span className="hidden md:inline">{t.printBtn}</span>
            </button>

            {/* WhatsApp Text Message Link */}
            <a
              href={getWhatsAppShareUrl()}
              target="_blank"
              rel="noopener noreferrer"
              className="p-2 rounded-lg bg-emerald-50 dark:bg-emerald-950/50 hover:bg-emerald-100 dark:hover:bg-emerald-900/50 text-emerald-600 dark:text-emerald-400 text-xs font-semibold transition-colors cursor-pointer inline-flex items-center justify-center"
              title={language === 'bn' ? 'টেক্সট মেসেজ পাঠান' : 'Text WhatsApp'}
            >
              <i className="fi fi-sr-comment text-xs" />
            </a>

            {/* Copy Button */}
            <button
              onClick={handleCopyReceipt}
              className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer"
              title={language === 'bn' ? 'কপি করুন' : 'Copy Summary'}
            >
              {copied ? <i className="fi fi-sr-check text-xs text-emerald-500" /> : <i className="fi fi-sr-copy text-xs" />}
            </button>

            {/* Close Button */}
            <button
              onClick={onClose}
              aria-label="Close"
              className="p-2 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
            >
              <i className="fi fi-sr-cross text-xs" />
            </button>
          </div>
        </div>

        {/* Thermal Paper Preview Backdrop (Screen Only Visual Frame) */}
        <div
          id="receiptPreviewBackdrop"
          className="bg-slate-100 dark:bg-slate-800/70 rounded-xl p-3 sm:p-4 flex justify-center overflow-x-auto"
        >
          {/* Simulated 58mm Paper Roll Strip (58mm width with 5mm left/right padding -> 48mm printable width) */}
          <div
            id="receiptPaperFrame"
            className="bg-white shadow-md border border-slate-300 shrink-0"
            style={{
              width: '58mm',
              padding: '2.5mm 5mm',
              boxSizing: 'border-box',
              colorScheme: 'light',
            }}
          >
            {/* PRINTABLE 48mm SINGLE-COLUMN THERMAL RECEIPT CONTENT */}
            <div
              id="receiptContent"
              style={{
                width: '48mm',
                maxWidth: '48mm',
                boxSizing: 'border-box',
                backgroundColor: '#ffffff',
                color: '#000000',
                fontFamily: '"Noto Sans Bengali", "Google Sans", system-ui, -apple-system, sans-serif',
                fontSize: '10.5px',
                lineHeight: 1.35,
                colorScheme: 'light',
                margin: 0,
                padding: 0,
                pageBreakInside: 'avoid',
                breakInside: 'avoid',
              }}
            >
              {/* 1. Property Header & Address */}
              <div style={{ textAlign: 'center', ...avoidBreakStyle }}>
                <div
                  style={{
                    fontSize: '15px',
                    fontWeight: 800,
                    color: '#000000',
                    lineHeight: 1.2,
                    letterSpacing: '-0.01em',
                  }}
                >
                  {t.receiptHeader}
                </div>
                <div
                  style={{
                    fontSize: '9px',
                    fontWeight: 500,
                    color: '#000000',
                    marginTop: '2px',
                    lineHeight: 1.3,
                  }}
                >
                  {t.receiptAddress}
                </div>
                <div
                  style={{
                    marginTop: '5px',
                    padding: '2px 4px',
                    borderTop: '1px solid #000000',
                    borderBottom: '1px solid #000000',
                    fontSize: '9.5px',
                    fontWeight: 700,
                    color: '#000000',
                    letterSpacing: '0.02em',
                  }}
                >
                  {language === 'bn' ? 'অফিসিয়াল ভাড়া জমার রসিদ' : 'OFFICIAL RENT RECEIPT'}
                </div>
              </div>

              {/* 2. Receipt Identifiers (Single-Column Vertical Key-Value Rows) */}
              <div style={{ marginTop: '5px', fontSize: '9.5px', color: '#000000', ...avoidBreakStyle }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '4px', marginBottom: '2px', ...avoidBreakStyle }}>
                  <span style={{ fontWeight: 600 }}>{t.receiptNo}:</span>
                  <span style={{ fontWeight: 700, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                    {receiptCode}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '4px', marginBottom: '2px', ...avoidBreakStyle }}>
                  <span style={{ fontWeight: 600 }}>{t.receiptDate}:</span>
                  <span style={{ fontWeight: 700, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                    {rentRecord.date}
                  </span>
                </div>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '4px', ...avoidBreakStyle }}>
                  <span style={{ fontWeight: 600 }}>{t.roomAssigned}:</span>
                  <span style={{ fontWeight: 800, textAlign: 'right' }}>
                    {t.roomText} {rentRecord.room}
                  </span>
                </div>
              </div>

              <div style={dashedDividerStyle} />

              {/* 3. Tenant Name & Mobile Number */}
              <div style={{ fontSize: '9.5px', color: '#000000', ...avoidBreakStyle }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '4px', marginBottom: rentRecord.phone ? '2px' : 0, ...avoidBreakStyle }}>
                  <span style={{ fontWeight: 600, flexShrink: 0 }}>{language === 'bn' ? 'ভাড়াটিয়া:' : 'Tenant:'}</span>
                  <span style={{ fontWeight: 800, textAlign: 'right', wordBreak: 'break-word' }}>
                    {rentRecord.tenant}
                  </span>
                </div>
                {rentRecord.phone && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '4px', ...avoidBreakStyle }}>
                    <span style={{ fontWeight: 600, flexShrink: 0 }}>{language === 'bn' ? 'মোবাইল:' : 'Mobile:'}</span>
                    <span style={{ fontWeight: 700, textAlign: 'right', fontVariantNumeric: 'tabular-nums' }}>
                      {rentRecord.phone}
                    </span>
                  </div>
                )}
              </div>

              <div style={solidDividerStyle} />

              {/* 4. Itemized Charges Header */}
              <div
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  fontSize: '9.5px',
                  fontWeight: 800,
                  color: '#000000',
                  paddingBottom: '3px',
                  borderBottom: '1px solid #000000',
                  ...avoidBreakStyle,
                }}
              >
                <span>{language === 'bn' ? 'বিলের বিবরণ' : 'Description'}</span>
                <span>{language === 'bn' ? 'টাকা' : 'Amount'}</span>
              </div>

              {/* Itemized Charges Rows */}
              <div style={{ paddingTop: '3px', fontSize: '9.5px', color: '#000000', ...avoidBreakStyle }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '4px', padding: '1.5px 0', ...avoidBreakStyle }}>
                  <span style={{ fontWeight: 500 }}>
                    {language === 'bn' ? '১. মূল ঘর ভাড়া' : '1. House Rent'}
                  </span>
                  <span style={{ fontWeight: 700, textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                    {formatCurrency(houseRent)}
                  </span>
                </div>

                {gasBill > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '4px', padding: '1.5px 0', ...avoidBreakStyle }}>
                    <span style={{ fontWeight: 500 }}>
                      {language === 'bn' ? '২. গ্যাস বিল' : '2. Gas Bill'}
                    </span>
                    <span style={{ fontWeight: 700, textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      {formatCurrency(gasBill)}
                    </span>
                  </div>
                )}

                {waterBill > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '4px', padding: '1.5px 0', ...avoidBreakStyle }}>
                    <span style={{ fontWeight: 500 }}>
                      {language === 'bn' ? '৩. পানির বিল' : '3. Water Bill'}
                    </span>
                    <span style={{ fontWeight: 700, textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      {formatCurrency(waterBill)}
                    </span>
                  </div>
                )}

                {wasteBill > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '4px', padding: '1.5px 0', ...avoidBreakStyle }}>
                    <span style={{ fontWeight: 500 }}>
                      {language === 'bn' ? '৪. ময়লার বিল' : '4. Waste Bill'}
                    </span>
                    <span style={{ fontWeight: 700, textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      {formatCurrency(wasteBill)}
                    </span>
                  </div>
                )}

                {previousDue > 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '4px', padding: '1.5px 0', ...avoidBreakStyle }}>
                    <span style={{ fontWeight: 700 }}>
                      {language === 'bn' ? 'পূর্বের বকেয়া' : 'Previous Due'}
                    </span>
                    <span style={{ fontWeight: 800, textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      +{formatCurrency(previousDue)}
                    </span>
                  </div>
                )}

                {previousDue < 0 && (
                  <div style={{ display: 'flex', justifyContent: 'space-between', gap: '4px', padding: '1.5px 0', ...avoidBreakStyle }}>
                    <span style={{ fontWeight: 700 }}>
                      {language === 'bn' ? 'পূর্বের অগ্রিম সমন্বয়' : 'Advance Adjusted'}
                    </span>
                    <span style={{ fontWeight: 800, textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                      -{formatCurrency(Math.abs(previousDue))}
                    </span>
                  </div>
                )}
              </div>

              <div style={dashedDividerStyle} />

              {/* 5. Totals: Total Payable, Amount Paid, Due / Advance */}
              <div style={{ fontSize: '10px', color: '#000000', ...avoidBreakStyle }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '4px', padding: '1.5px 0', ...avoidBreakStyle }}>
                  <span style={{ fontWeight: 700 }}>
                    {language === 'bn' ? 'সর্বমোট পাওনা' : 'Total Payable'}
                  </span>
                  <span style={{ fontWeight: 800, textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                    {formatCurrency(totalPayable)}
                  </span>
                </div>

                <div style={{ display: 'flex', justifyContent: 'space-between', gap: '4px', padding: '1.5px 0', ...avoidBreakStyle }}>
                  <span style={{ fontWeight: 700 }}>{t.paidAmountText}</span>
                  <span style={{ fontWeight: 800, textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                    {formatCurrency(rentRecord.paid)}
                  </span>
                </div>

                <div style={solidDividerStyle} />

                <div
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    gap: '4px',
                    padding: '2px 0',
                    fontSize: '11px',
                    fontWeight: 900,
                    ...avoidBreakStyle,
                  }}
                >
                  <span>
                    {effectiveDue < 0
                      ? (language === 'bn' ? 'অগ্রিম জমা' : 'Advance')
                      : t.remainingDueText}
                  </span>
                  <span style={{ textAlign: 'right', whiteSpace: 'nowrap', fontVariantNumeric: 'tabular-nums' }}>
                    {formatCurrency(Math.abs(effectiveDue))}
                  </span>
                </div>
              </div>

              <div style={dashedDividerStyle} />

              {/* 6. Payment Status & Optional Note */}
              <div
                style={{
                  border: '1px solid #000000',
                  padding: '3px 4px',
                  textAlign: 'center',
                  fontSize: '9.5px',
                  fontWeight: 800,
                  color: '#000000',
                  marginTop: '3px',
                  ...avoidBreakStyle,
                }}
              >
                {language === 'bn' ? `অবস্থা: ${statusText}` : `STATUS: ${statusText}`}
              </div>

              {rentRecord.note && (
                <div
                  style={{
                    marginTop: '4px',
                    fontSize: '9px',
                    fontWeight: 500,
                    color: '#000000',
                    wordBreak: 'break-word',
                    ...avoidBreakStyle,
                  }}
                >
                  <strong>{language === 'bn' ? 'নোট: ' : 'Note: '}</strong>
                  {rentRecord.note}
                </div>
              )}

              {/* 7. Thank-You Note */}
              <div
                style={{
                  textAlign: 'center',
                  fontSize: '9px',
                  fontWeight: 600,
                  color: '#000000',
                  marginTop: '6px',
                  lineHeight: 1.3,
                  ...avoidBreakStyle,
                }}
              >
                {t.thankYouMsg}
              </div>

              <div style={dashedDividerStyle} />

              {/* 8. Verification & Auto-Generated Footer */}
              <div style={{ textAlign: 'center', color: '#000000', ...avoidBreakStyle }}>
                <div
                  style={{
                    display: 'inline-block',
                    border: '1px dashed #000000',
                    padding: '1px 6px',
                    fontSize: '8.5px',
                    fontWeight: 800,
                    letterSpacing: '0.04em',
                    marginBottom: '3px',
                  }}
                >
                  {language === 'bn' ? '✓ যাচাইকৃত / VERIFIED' : '✓ VERIFIED RECEIPT'}
                </div>
                <div
                  style={{
                    fontSize: '8px',
                    fontWeight: 500,
                    lineHeight: 1.3,
                    color: '#000000',
                  }}
                >
                  {language === 'bn'
                    ? 'কম্পিউটার থেকে স্বয়ংক্রিয়ভাবে প্রস্তুতকৃত রসিদ। কোনো স্বাক্ষরের প্রয়োজন নেই।'
                    : 'Computer generated payment record. Valid without physical seal.'}
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};
