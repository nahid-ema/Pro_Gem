import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { RentRecord, Room, Language } from '../types';
import { getTranslation } from '../data/translations';
import { triggerPrint } from '../lib/printHelper';
import { Logo } from './Logo';
import html2canvas from 'html2canvas';
import { exportElementToPDF } from '../lib/pdfHelper';

interface ReceiptModalProps {
  rentRecord: RentRecord | null;
  rooms?: Room[];
  rents?: RentRecord[];
  language: Language;
  onClose: () => void;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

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

  // Add print isolation hook & Escape key dismiss
  useEffect(() => {
    if (!rentRecord) return;
    document.body.classList.add('receipt-modal-active');
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => {
      document.body.classList.remove('receipt-modal-active');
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
  const totalBillPackage = totalPayable;

  const handlePrintReceipt = () => {
    triggerPrint(language, rentRecord.id, showToast);
  };

  const handleDownloadImage = async () => {
    const el = document.getElementById('receiptContent');
    if (!el) return;
    try {
      setIsExporting(true);
      const canvas = await html2canvas(el, {
        scale: 2.5,
        useCORS: true,
        backgroundColor: '#ffffff',
        logging: false,
      });
      const link = document.createElement('a');
      link.download = `nahid-kutir-receipt-NK-${rentRecord.id.substring(0, 8).toUpperCase()}.png`;
      link.href = canvas.toDataURL('image/png');
      link.click();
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
      await exportElementToPDF(el, {
        fileName: `nahid-kutir-receipt-NK-${rentRecord.id.substring(0, 8).toUpperCase()}.pdf`,
        format: 'a5',
        orientation: 'portrait',
        marginMm: 6,
        scale: 2.5,
      });
      showToast?.(
        language === 'bn' ? '✓ রসিদের PDF ফাইল ডাউনলোড হয়েছে!' : '✓ Receipt PDF downloaded successfully!'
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
      ? `*নাহিদ কুটির — ভাড়া পরিশোধের রসিদ*\n\nরসিদ নং: #NK-${rentRecord.id.substring(0, 8).toUpperCase()}\nতারিখ: ${rentRecord.date}\nভাড়াটিয়া: ${rentRecord.tenant}\nরুম: ${rentRecord.room}${breakdownText}${prevDueText}\n\n------------------------------\nমোট পাওনা: ৳${totalPayable.toLocaleString()}\nজমা দেওয়া হয়েছে: ৳${rentRecord.paid.toLocaleString()}\n${dueStatusText}\n\nনাহিদ কুটিরে থাকার জন্য ধন্যবাদ!`
      : `*Nahid Kutir — Rent Payment Receipt*\n\nReceipt No: #NK-${rentRecord.id.substring(0, 8).toUpperCase()}\nDate: ${rentRecord.date}\nTenant: ${rentRecord.tenant}\nRoom: ${rentRecord.room}${breakdownText}${prevDueText}\n\n------------------------------\nTotal Payable: ৳${totalPayable.toLocaleString()}\nPaid Amount: ৳${rentRecord.paid.toLocaleString()}\n${dueStatusText}\n\nThank you for staying at Nahid Kutir!`;
    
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
      ? `নাহিদ কুটির রসিদ (#NK-${rentRecord.id.substring(0, 8).toUpperCase()})\nতারিখ: ${rentRecord.date}\nভাড়াটিয়া: ${rentRecord.tenant} (রুম ${rentRecord.room})${breakdownText}${prevDueSummary}\nমোট প্রদেয়: ৳${totalPayable.toLocaleString()} | জমা: ৳${rentRecord.paid.toLocaleString()} | ${copyDueText}`
      : `Nahid Kutir Receipt (#NK-${rentRecord.id.substring(0, 8).toUpperCase()})\nDate: ${rentRecord.date}\nTenant: ${rentRecord.tenant} (Room ${rentRecord.room})${breakdownText}${prevDueSummary}\nTotal: ৳${totalPayable.toLocaleString()} | Paid: ৳${rentRecord.paid.toLocaleString()} | ${copyDueText}`;
    
    navigator.clipboard.writeText(summary);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  const isFullyPaid = effectiveDue <= 0;
  const isPartiallyPaid = rentRecord.paid > 0 && effectiveDue > 0;

  return createPortal(
    <div id="receiptModalOverlay" className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-4 bg-slate-950/65 backdrop-blur-xs animate-fadeIn overflow-y-auto">
      <div id="receiptModalCard" className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-lg w-full p-4 sm:p-6 shadow-2xl relative overflow-hidden my-auto">
        
        {/* Modal Controls Bar (Screen Only - Hidden in Print) */}
        <div className="flex items-center justify-between pb-3.5 mb-3 border-b border-slate-100 dark:border-slate-800 no-print gap-2 flex-wrap">
          <h3 className="text-xs font-bold text-slate-700 dark:text-slate-200 uppercase tracking-wider">
            {t.receiptTitle}
          </h3>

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

            {/* Download PDF Button */}
            <button
              onClick={handleDownloadPDF}
              disabled={isExporting}
              className="flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 hover:bg-slate-200 dark:hover:bg-slate-700 text-slate-700 dark:text-slate-200 text-xs font-semibold transition-colors cursor-pointer disabled:opacity-50"
              title={language === 'bn' ? 'PDF রসিদ সংরক্ষণ করুন' : 'Save PDF Receipt'}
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

        {/* PRINTABLE RECEIPT CONTENT CONTAINER */}
        <div
          className="py-4 sm:py-5 px-3.5 sm:px-5 space-y-4 text-slate-900 bg-white rounded-xl border border-slate-200 shadow-none h-auto min-h-fit"
          id="receiptContent"
          style={{ colorScheme: 'light' }}
        >
          
          {/* 1. Header & Brand Title */}
          <div className="text-center border-b pb-3 border-slate-200 relative">
            <div className="mb-1.5 flex justify-center">
              <Logo className="w-12 h-12" />
            </div>
            <h2 className="text-base sm:text-lg font-black text-slate-900">
              {t.receiptHeader}
            </h2>
            <p className="text-xs text-slate-500 font-medium">
              {t.receiptAddress}
            </p>
            <div className="mt-1.5 inline-block px-3 py-0.5 rounded-md bg-slate-100 border border-slate-200 text-[10px] font-bold text-slate-700 uppercase">
              {language === 'bn' ? 'অফিসিয়াল ভাড়া জমার রসিদ' : 'Official Rent Payment Receipt'}
            </div>
          </div>

          {/* 2. Key Receipt Identifiers & Status Stamp */}
          <div className="grid grid-cols-2 gap-3 bg-slate-50 p-3 sm:p-3.5 rounded-xl border border-slate-200/80 text-xs">
            <div>
              <span className="text-slate-400 font-bold block uppercase text-[10px]">
                {t.receiptDate}
              </span>
              <span className="font-bold font-mono tabular-nums text-sm text-slate-900">{rentRecord.date}</span>
            </div>
            
            <div className="text-right">
              <span className="text-slate-400 font-bold block uppercase text-[10px]">
                {t.receiptNo}
              </span>
              <span className="font-mono tabular-nums font-bold text-sm text-indigo-600">
                #NK-{rentRecord.id.substring(0, 8).toUpperCase()}
              </span>
            </div>
          </div>

          {/* 3. Tenant & Room Details Grid */}
          <div className="grid grid-cols-2 gap-3 text-xs bg-slate-50/70 p-3 rounded-xl border border-slate-200/70">
            <div>
              <span className="text-slate-400 text-[11px] block font-semibold">{t.receivedFrom}</span>
              <span className="font-black text-sm text-slate-900 block mt-0.5">{rentRecord.tenant}</span>
              {rentRecord.phone && (
                <span className="text-[11px] font-mono tabular-nums text-slate-500 block">{rentRecord.phone}</span>
              )}
            </div>

            <div className="text-right">
              <span className="text-slate-400 text-[11px] block font-semibold">{t.roomAssigned}</span>
              <span className="font-black text-sm text-indigo-600 block mt-0.5">{t.roomText} {rentRecord.room}</span>
            </div>
          </div>

          {/* 4. Itemized Payment Breakdown Table */}
          <div className="rounded-xl border border-slate-200 overflow-hidden shadow-none bg-white">
            <div className="bg-slate-100 px-3 py-2 border-b border-slate-200 flex items-center justify-between text-[11px] font-bold text-slate-700">
              <span className="flex items-center gap-1.5">
                <i className="fi fi-sr-document text-xs text-indigo-600" />
                {language === 'bn' ? 'বিলের বিস্তারিত বিবরণ' : 'Itemized Bill Breakdown'}
              </span>
              <span>{language === 'bn' ? 'টাকা (TK)' : 'Amount (TK)'}</span>
            </div>

            <table className="w-full text-xs text-left border-collapse bg-white">
              <tbody className="divide-y divide-slate-100">
                {/* 1. House Rent Line */}
                <tr>
                  <td className="p-2.5 font-medium text-slate-700">
                    {language === 'bn' ? '১. মূল ঘর ভাড়া (House Rent)' : '1. House Rent'}
                  </td>
                  <td className="p-2.5 text-right font-bold text-slate-900 font-mono">
                    {formatCurrency(houseRent)}
                  </td>
                </tr>

                {/* 2. Gas Bill Line */}
                {gasBill > 0 && (
                  <tr>
                    <td className="p-2.5 font-medium text-slate-700">
                      {language === 'bn' ? '২. গ্যাস বিল (Gas Bill)' : '2. Gas Bill'}
                    </td>
                    <td className="p-2.5 text-right font-bold text-slate-900 font-mono">
                      {formatCurrency(gasBill)}
                    </td>
                  </tr>
                )}

                {/* 3. Water Bill Line */}
                {waterBill > 0 && (
                  <tr>
                    <td className="p-2.5 font-medium text-slate-700">
                      {language === 'bn' ? '৩. পানির বিল (Water Bill)' : '3. Water Bill'}
                    </td>
                    <td className="p-2.5 text-right font-bold text-slate-900 font-mono">
                      {formatCurrency(waterBill)}
                    </td>
                  </tr>
                )}

                {/* 4. Waste Bill Line */}
                {wasteBill > 0 && (
                  <tr>
                    <td className="p-2.5 font-medium text-slate-700">
                      {language === 'bn' ? '৪. ময়লার বিল (Waste Bill)' : '4. Waste Bill'}
                    </td>
                    <td className="p-2.5 text-right font-bold text-slate-900 font-mono">
                      {formatCurrency(wasteBill)}
                    </td>
                  </tr>
                )}

                {/* Previous Due or Advance Row */}
                {previousDue > 0 && (
                  <tr className="bg-amber-50/80 text-amber-950 border-t border-amber-200">
                    <td className="p-2.5 font-bold flex items-center gap-1.5 text-amber-900">
                      <i className="fi fi-sr-time-past text-sm text-amber-600 shrink-0" />
                      <span>{language === 'bn' ? 'পূর্বের বকেয়া (Previous Due)' : 'Previous Due'}</span>
                    </td>
                    <td className="p-2.5 text-right font-black text-rose-600 text-sm font-mono">
                      +{formatCurrency(previousDue)}
                    </td>
                  </tr>
                )}
                {previousDue < 0 && (
                  <tr className="bg-emerald-50/80 text-emerald-950 border-t border-emerald-200">
                    <td className="p-2.5 font-bold flex items-center gap-1.5 text-emerald-900">
                      <i className="fi fi-sr-badge-percent text-sm text-emerald-600 shrink-0" />
                      <span>{language === 'bn' ? 'পূর্বের অগ্রিম সমন্বয় (Advance Adjusted)' : 'Previous Advance Adjusted'}</span>
                    </td>
                    <td className="p-2.5 text-right font-black text-emerald-600 text-sm font-mono">
                      -{formatCurrency(Math.abs(previousDue))}
                    </td>
                  </tr>
                )}

                {/* Total Bill Package Line */}
                <tr className="bg-slate-100/90 font-bold border-t border-slate-200">
                  <td className="p-2.5 text-slate-900 font-bold">
                    {language === 'bn' ? 'সর্বমোট পাওনা (Total Payable Rent)' : 'Total Payable Rent'}
                  </td>
                  <td className="p-2.5 text-right font-black text-slate-900 text-sm font-mono tabular-nums">
                    {formatCurrency(totalPayable)}
                  </td>
                </tr>

                {/* Paid Amount Line */}
                <tr className="bg-emerald-50 text-emerald-900 border-t border-emerald-100">
                  <td className="p-2.5 font-bold flex items-center gap-1.5 text-emerald-800">
                    <i className="fi fi-sr-check-circle text-sm text-emerald-600 shrink-0" />
                    <span>{t.paidAmountText}</span>
                  </td>
                  <td className="p-2.5 text-right font-black text-sm text-emerald-600 font-mono tabular-nums">
                    {formatCurrency(rentRecord.paid)}
                  </td>
                </tr>

                {/* Remaining Due Line */}
                <tr className={effectiveDue > 0 ? "bg-rose-50 text-rose-900 border-t border-rose-100" : (effectiveDue < 0 ? "bg-emerald-50 text-emerald-900 border-t border-emerald-100" : "bg-white")}>
                  <td className="p-2.5 font-bold text-slate-700">
                    {effectiveDue < 0 ? (language === 'bn' ? 'অগ্রিম জমা (Advance Payment)' : 'Advance Payment') : t.remainingDueText}
                  </td>
                  <td className={`p-2.5 text-right font-black text-sm font-mono tabular-nums ${effectiveDue > 0 ? 'text-rose-600' : (effectiveDue < 0 ? 'text-emerald-600' : 'text-slate-500')}`}>
                    {formatCurrency(Math.abs(effectiveDue))}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          {/* 5. Payment Remarks / Status Stamp Box */}
          <div className="flex items-center justify-between text-xs bg-slate-50 p-3 rounded-xl border border-slate-200/80">
            <div>
              <div className="text-[10px] font-bold uppercase text-slate-400">
                {language === 'bn' ? 'পরিশোধের অবস্থা' : 'Payment Status'}
              </div>
              <div className="mt-0.5 font-extrabold flex items-center gap-1.5">
                {isFullyPaid && (
                  <span className="text-emerald-600 flex items-center gap-1">
                    <i className="fi fi-sr-check-circle text-sm" />
                    {language === 'bn' ? 'সম্পূর্ণ পরিশোধিত (PAID)' : 'PAID IN FULL'}
                  </span>
                )}
                {isPartiallyPaid && (
                  <span className="text-amber-600">
                    {language === 'bn' ? `আংশিক জমা (বকেয়া ৳${effectiveDue.toLocaleString()})` : `PARTIAL PAYMENT (Due ৳${effectiveDue.toLocaleString()})`}
                  </span>
                )}
                {!isFullyPaid && !isPartiallyPaid && (
                  <span className="text-rose-600">
                    {language === 'bn' ? 'পরিশোধ করা হয়নি (UNPAID)' : 'UNPAID'}
                  </span>
                )}
              </div>
            </div>

            {rentRecord.note && (
              <div className="text-right max-w-[180px]">
                <div className="text-[10px] font-bold uppercase text-slate-400">
                  {language === 'bn' ? 'নোট / মন্তব্য' : 'Note'}
                </div>
                <div className="text-slate-600 font-medium italic truncate">
                  "{rentRecord.note}"
                </div>
              </div>
            )}
          </div>

          {/* 6. Thank You Footer Message */}
          <p className="text-center text-xs text-slate-500 font-semibold italic pt-0.5">
            "{t.thankYouMsg}"
          </p>

          {/* 7. Official Signatures Section */}
          <div className="pt-4 sm:pt-6 flex justify-between items-end text-[11px] font-bold text-slate-600">
            <div className="text-center border-t-2 border-slate-300 pt-1.5 w-32">
              <i className="fi fi-sr-shield-check text-base mx-auto text-slate-400 mb-0.5 no-print" />
              {t.signatureLandlord}
            </div>
            
            {/* System Stamp Motif */}
            <div className="text-center opacity-80 pointer-events-none">
              <div className="w-11 h-11 rounded-sm border-2 border-dashed border-[#4F46E5] flex items-center justify-center mx-auto text-[8px] font-black text-[#4F46E5] uppercase rotate-[-12deg] p-1">
                {language === 'bn' ? 'যাচাইকৃত' : 'VERIFIED'}
              </div>
            </div>

            <div className="text-center border-t-2 border-slate-300 pt-1.5 w-32">
              {t.signatureTenant}
            </div>
          </div>

          {/* Computer Generated Notice */}
          <div className="text-[9px] text-center text-slate-400 font-mono pt-1.5 border-t border-slate-200">
            {language === 'bn' ? 'কম্পিউটার থেকে স্বয়ংক্রিয়ভাবে প্রস্তুতকৃত রসিদ। কোনো স্বাক্ষরের প্রয়োজন নেই।' : 'Computer generated payment record. Valid without physical seal.'}
          </div>
        </div>
      </div>
    </div>,
    document.body
  );
};



