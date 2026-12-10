import React, { useState, useMemo, useEffect } from 'react';
import { createPortal } from 'react-dom';
import { Room, Tenant, RentRecord, Language } from '../types';
import { getTranslation } from '../data/translations';

interface BatchRentChecklistModalProps {
  isOpen: boolean;
  onClose: () => void;
  rooms: Room[];
  tenants: Tenant[];
  rents: RentRecord[];
  language: Language;
  selectedYear: string;
  selectedMonth: string;
  onBatchCollectAll: (records: Omit<RentRecord, 'id'>[]) => void;
  onSingleCollect: (record: Omit<RentRecord, 'id'>) => void;
  onSelectReceipt: (record: RentRecord) => void;
  showToast?: (msg: string, type?: 'success' | 'error' | 'info') => void;
}

export const BatchRentChecklistModal: React.FC<BatchRentChecklistModalProps> = ({
  isOpen,
  onClose,
  rooms,
  tenants,
  rents,
  language,
  selectedYear,
  selectedMonth,
  onBatchCollectAll,
  onSingleCollect,
  onSelectReceipt,
  showToast,
}) => {
  const [showConfirmModal, setShowConfirmModal] = useState(false);
  const [isProcessing, setIsProcessing] = useState(false);
  const [searchFilter, setSearchFilter] = useState('');

  const t = getTranslation(language);

  // Month and Year to evaluate
  const now = new Date();
  const currentEvalYear = selectedYear !== 'all' ? selectedYear : String(now.getFullYear());
  const currentEvalMonth =
    selectedMonth !== 'all' ? selectedMonth.padStart(2, '0') : String(now.getMonth() + 1).padStart(2, '0');
  const monthName = t.months ? t.months[parseInt(currentEvalMonth, 10) - 1] : `Month ${currentEvalMonth}`;

  const computeDefaultDate = () => {
    const today = new Date();
    today.setMinutes(today.getMinutes() - today.getTimezoneOffset());
    const todayIso = today.toISOString().split('T')[0];
    const [curY, curM] = todayIso.split('-');
    if (curY === currentEvalYear && curM === currentEvalMonth) {
      return todayIso;
    }
    return `${currentEvalYear}-${currentEvalMonth}-01`;
  };

  const [collectionDate, setCollectionDate] = useState<string>(computeDefaultDate);

  // Keep collectionDate aligned when modal opens or selected period changes
  useEffect(() => {
    if (isOpen) {
      setCollectionDate(computeDefaultDate());
    }
  }, [isOpen, currentEvalYear, currentEvalMonth]);

  // Close modal on Escape
  useEffect(() => {
    if (!isOpen) return;
    const handleKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        if (showConfirmModal) setShowConfirmModal(false);
        else onClose();
      }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [isOpen, showConfirmModal, onClose]);

  // Build checklist rows
  const checklistRows = useMemo(() => {
    const targetPeriodStart = `${currentEvalYear}-${currentEvalMonth}-01`;

    return tenants.map((tenant) => {
      const tenantRoomKey = String(tenant.room).trim().toLowerCase();
      const tenantNameKey = String(tenant.name).trim().toLowerCase();

      const room = rooms.find(
        (r) => String(r.roomNo).trim().toLowerCase() === tenantRoomKey
      );

      const baseRent = room ? room.rentAmount || 0 : 0;
      const gasBill = room ? room.gasBill || 0 : 0;
      const waterBill = room ? room.waterBill || 0 : 0;
      const wasteBill = room ? room.wasteBill || 0 : 0;
      const monthlyTotal = baseRent + gasBill + waterBill + wasteBill;

      // Find if this tenant/room already has a rent record for this year & month
      const currentPeriodRecord = rents.find((r) => {
        if (!r || !r.date) return false;
        const matchesRoom = String(r.room).trim().toLowerCase() === tenantRoomKey;
        const matchesTenant = String(r.tenant).trim().toLowerCase() === tenantNameKey;
        if (!matchesRoom && !matchesTenant) return false;

        const [rYear, rMonth] = r.date.split('-');
        return rYear === currentEvalYear && parseInt(rMonth || '0', 10) === parseInt(currentEvalMonth, 10);
      });

      const isVacant = Boolean(currentPeriodRecord?.isVacant);

      // Prior balance before selected month
      let priorRentSum = 0;
      let priorPaidSum = 0;
      rents.forEach((r) => {
        if (!r || r.isVacant || !r.date) return;
        if (r.date < targetPeriodStart) {
          if (
            String(r.room).trim().toLowerCase() === tenantRoomKey &&
            String(r.tenant).trim().toLowerCase() === tenantNameKey
          ) {
            priorRentSum += r.rent || 0;
            priorPaidSum += r.paid || 0;
          }
        }
      });
      const previousDue = currentPeriodRecord?.previousDue ?? (priorRentSum - priorPaidSum);

      const basePackage = currentPeriodRecord ? currentPeriodRecord.rent : monthlyTotal;
      const totalPayable = isVacant ? 0 : Math.max(0, basePackage + previousDue);
      const paidAmount = isVacant ? 0 : currentPeriodRecord ? currentPeriodRecord.paid : 0;
      const dueAmount = isVacant
        ? 0
        : currentPeriodRecord
        ? currentPeriodRecord.due
        : totalPayable;
      const isPaid = !isVacant && (currentPeriodRecord ? currentPeriodRecord.due <= 0 : totalPayable <= 0);

      return {
        tenant,
        room,
        isVacant,
        isPaid,
        basePackage,
        previousDue,
        payableAmount: totalPayable,
        paidAmount,
        dueAmount,
        record: currentPeriodRecord || null,
      };
    });
  }, [tenants, rooms, rents, currentEvalYear, currentEvalMonth]);

  // Filtered rows for search
  const filteredRows = useMemo(() => {
    if (!searchFilter.trim()) return checklistRows;
    const q = searchFilter.toLowerCase();
    return checklistRows.filter(
      (row) =>
        row.tenant.name.toLowerCase().includes(q) ||
        row.tenant.room.toLowerCase().includes(q) ||
        row.tenant.phone.toLowerCase().includes(q)
    );
  }, [checklistRows, searchFilter]);

  // Summary figures (exclude vacant units from collection targets)
  const activeRows = checklistRows.filter((r) => !r.isVacant);
  const totalTenants = activeRows.length;
  const paidCount = activeRows.filter((r) => r.isPaid).length;
  const unpaidCount = totalTenants - paidCount;
  const totalExpectedSum = activeRows.reduce((acc, curr) => acc + curr.payableAmount, 0);
  const totalCollectedSum = activeRows.reduce((acc, curr) => acc + curr.paidAmount, 0);
  const totalOutstandingDue = activeRows.reduce((acc, curr) => acc + (curr.dueAmount > 0 ? curr.dueAmount : 0), 0);
  const percentCollected = totalExpectedSum > 0 ? Math.min(100, Math.round((totalCollectedSum / totalExpectedSum) * 100)) : 0;

  if (!isOpen) return null;

  const handleCollectSingle = (row: typeof checklistRows[0]) => {
    const newRecord: Omit<RentRecord, 'id'> = {
      date: collectionDate,
      tenant: row.tenant.name,
      phone: row.tenant.phone,
      room: row.tenant.room,
      rent: row.basePackage,
      paid: row.payableAmount,
      due: 0,
      previousDue: row.previousDue,
      isVacant: false,
      note: language === 'bn' ? `${monthName} ${currentEvalYear} ভাড়া (১-ক্লিকে আদায়)` : `${monthName} ${currentEvalYear} Rent (1-Click)`,
    };

    onSingleCollect(newRecord);
    showToast?.(
      language === 'bn'
        ? `✓ ${row.tenant.name} (${t.roomText} ${row.tenant.room}) এর ভাড়া আদায় সম্পন্ন!`
        : `✓ Rent recorded for ${row.tenant.name} (Room ${row.tenant.room})!`,
      'success'
    );
  };

  const handleExecuteBatchAll = () => {
    const unpaidRows = activeRows.filter((r) => !r.isPaid && r.payableAmount > 0);
    if (unpaidRows.length === 0) {
      showToast?.(language === 'bn' ? 'সকল ভাড়াটিয়ার ভাড়া ইতিমধ্যে পরিশোধিত রয়েছে!' : 'All tenants are already paid!', 'info');
      setShowConfirmModal(false);
      return;
    }

    setIsProcessing(true);
    const newRecords: Omit<RentRecord, 'id'>[] = unpaidRows.map((row) => ({
      date: collectionDate,
      tenant: row.tenant.name,
      phone: row.tenant.phone,
      room: row.tenant.room,
      rent: row.basePackage,
      paid: row.payableAmount,
      due: 0,
      previousDue: row.previousDue,
      isVacant: false,
      note: language === 'bn' ? `${monthName} ${currentEvalYear} মাসিক ভাড়া কালেকশন` : `${monthName} ${currentEvalYear} Monthly Batch Rent`,
    }));

    onBatchCollectAll(newRecords);
    setIsProcessing(false);
    setShowConfirmModal(false);
  };

  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-slate-950/60 backdrop-blur-xs animate-fadeIn overflow-y-auto">
      <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl max-w-4xl w-full p-4 sm:p-6 shadow-2xl relative my-auto flex flex-col max-h-[92vh] overflow-hidden">
        
        {/* Header */}
        <div className="flex items-start justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800 shrink-0">
          <div>
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white tracking-tight">
                {t.batchChecklistTitle || 'মাসিক ভাড়া আদায়ের চেকশিট'}
              </h2>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">·</span>
              <span className="text-xs font-mono font-semibold text-indigo-600 dark:text-indigo-400">
                {monthName} {currentEvalYear}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {t.batchChecklistSubtitle || 'চলতি মাসের সকল ভাড়াটিয়ার ভাড়া এক ক্লিকে আদায় ও পর্যবেক্ষণ'}
            </p>
          </div>

          <button
            onClick={onClose}
            aria-label="Close"
            className="p-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer shrink-0"
          >
            <i className="fi fi-sr-cross text-xs" />
          </button>
        </div>

        {/* Progress & Summary Bar */}
        <div className="py-3.5 px-4 bg-slate-50 dark:bg-slate-800/50 rounded-xl border border-slate-200/80 dark:border-slate-800 mt-4 shrink-0 space-y-2.5">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-slate-600 dark:text-slate-300">
                {language === 'bn' ? 'সংগ্রহের অগ্রগতি:' : 'Collection Progress:'}
              </span>
              <span className="font-mono tabular-nums font-bold text-indigo-600 dark:text-indigo-400">
                {paidCount} / {totalTenants} {language === 'bn' ? 'রুম সম্পন্ন' : 'units paid'} ({percentCollected}%)
              </span>
            </div>

            <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
              <span className="text-emerald-600 dark:text-emerald-400 font-bold">
                {language === 'bn' ? 'আদায়:' : 'Collected:'} {t.currencySymbol}{totalCollectedSum.toLocaleString()}
              </span>
              <span className="text-slate-300 dark:text-slate-700">·</span>
              <span className="text-rose-600 dark:text-rose-400 font-bold">
                {language === 'bn' ? 'বকেয়া:' : 'Due:'} {t.currencySymbol}{totalOutstandingDue.toLocaleString()}
              </span>
            </div>
          </div>

          {/* Progress Bar */}
          <div className="w-full bg-slate-200 dark:bg-slate-700/80 h-2 rounded-full overflow-hidden">
            <div
              className={`h-full rounded-full transition-all duration-300 ${
                percentCollected >= 100
                  ? 'bg-emerald-500 dark:bg-emerald-400'
                  : 'bg-indigo-600 dark:bg-indigo-500'
              }`}
              style={{ width: `${percentCollected}%` }}
            />
          </div>
        </div>

        {/* Action Controls & Batch Button */}
        <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-3 py-3.5 shrink-0">
          <div className="flex items-center gap-2.5 flex-wrap">
            {/* Search Input */}
            <div className="relative w-full sm:w-56">
              <i className="fi fi-sr-search absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 text-xs pointer-events-none" />
              <input
                type="text"
                value={searchFilter}
                onChange={(e) => setSearchFilter(e.target.value)}
                placeholder={language === 'bn' ? 'ভাড়াটিয়া বা রুম খুঁজুন...' : 'Search tenant or room...'}
                className="w-full pl-8 pr-3 py-2 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white placeholder-slate-400 focus:bg-white dark:focus:bg-slate-900 focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>

            {/* Date Picker */}
            <div className="flex items-center gap-1.5 text-xs">
              <span className="text-slate-500 dark:text-slate-400 text-[11px] font-medium">
                {language === 'bn' ? 'জমার তারিখ:' : 'Date:'}
              </span>
              <input
                type="date"
                value={collectionDate}
                onChange={(e) => setCollectionDate(e.target.value)}
                className="px-2.5 py-1.5 text-xs bg-slate-50 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 rounded-xl text-slate-900 dark:text-white font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500/20"
              />
            </div>
          </div>

          {/* Master 1-Click Collect All Button */}
          {unpaidCount > 0 && (
            <button
              onClick={() => setShowConfirmModal(true)}
              className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs transition-colors flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
            >
              <i className="fi fi-sr-bolt text-xs text-amber-200" />
              <span>{t.batchCollectAllBtn || 'সকল বকেয়া ১-ক্লিকে আদায় করুন'} ({unpaidCount})</span>
            </button>
          )}
        </div>

        {/* Tenants Checklist Table */}
        <div className="flex-1 overflow-y-auto border border-slate-200/80 dark:border-slate-800 rounded-xl">
          <table className="w-full text-left text-xs border-collapse">
            <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 font-semibold sticky top-0 border-b border-slate-200 dark:border-slate-800 z-10">
              <tr>
                <th className="p-3">{t.thRoomNo}</th>
                <th className="p-3">{t.thName}</th>
                <th className="p-3">{language === 'bn' ? 'প্যাকেজ বিল' : 'Package'}</th>
                <th className="p-3 text-right">{language === 'bn' ? 'পাওনা / বকেয়া' : 'Payable'}</th>
                <th className="p-3 text-center">{language === 'bn' ? 'স্ট্যাটাস' : 'Status'}</th>
                <th className="p-3 text-right">{t.thAction}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60">
              {filteredRows.length === 0 ? (
                <tr>
                  <td colSpan={6} className="p-8 text-center text-slate-400 text-xs">
                    {language === 'bn' ? 'কোনো তথ্য পাওয়া যায়নি' : 'No tenants found'}
                  </td>
                </tr>
              ) : (
                filteredRows.map((row) => (
                  <tr
                    key={row.tenant.id}
                    className={`hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors ${
                      row.isPaid ? 'bg-emerald-50/20 dark:bg-emerald-950/10' : ''
                    }`}
                  >
                    {/* Room */}
                    <td className="p-3 font-bold font-mono tabular-nums text-slate-900 dark:text-white whitespace-nowrap">
                      {t.roomText} {row.tenant.room}
                    </td>

                    {/* Tenant Info */}
                    <td className="p-3">
                      <div className="font-semibold text-slate-800 dark:text-slate-200">
                        {row.tenant.name}
                      </div>
                      {row.tenant.phone && (
                        <div className="text-[11px] font-mono tabular-nums text-slate-400">
                          {row.tenant.phone}
                        </div>
                      )}
                    </td>

                    {/* Package */}
                    <td className="p-3 text-slate-600 dark:text-slate-400 font-mono tabular-nums">
                      {t.currencySymbol}{row.payableAmount.toLocaleString()}
                    </td>

                    {/* Payable / Due */}
                    <td className="p-3 text-right font-bold font-mono tabular-nums">
                      {row.isVacant ? (
                        <span className="text-amber-600 dark:text-amber-400">-</span>
                      ) : row.isPaid ? (
                        <span className="text-emerald-600 dark:text-emerald-400">
                          {t.currencySymbol}{row.paidAmount.toLocaleString()}
                        </span>
                      ) : (
                        <span className="text-rose-600 dark:text-rose-400">
                          {t.currencySymbol}{row.dueAmount.toLocaleString()}
                        </span>
                      )}
                    </td>

                    {/* Clean Unboxed Status */}
                    <td className="p-3 text-center text-xs font-semibold whitespace-nowrap">
                      {row.isVacant ? (
                        <span className="text-amber-600 dark:text-amber-400">
                          {t.matrixVacant || 'খালি'}
                        </span>
                      ) : row.isPaid ? (
                        <span className="inline-flex items-center gap-1 text-emerald-600 dark:text-emerald-400">
                          <i className="fi fi-sr-check text-[10px]" />
                          {t.batchAlreadyPaid || 'পরিশোধিত'}
                        </span>
                      ) : (
                        <span className="text-rose-600 dark:text-rose-400">
                          {t.dueStatus || 'বকেয়া'}
                        </span>
                      )}
                    </td>

                    {/* Action */}
                    <td className="p-3 text-right whitespace-nowrap">
                      {row.isVacant ? (
                        <span className="text-[11px] font-medium text-slate-400">
                          {language === 'bn' ? 'খালি ফ্লাট' : 'Vacant'}
                        </span>
                      ) : row.isPaid && row.record ? (
                        <button
                          onClick={() => onSelectReceipt(row.record!)}
                          className="px-2.5 py-1.5 rounded-lg bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-200 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                        >
                          <i className="fi fi-sr-receipt text-xs mr-1 text-emerald-600 dark:text-emerald-400" />
                          {t.receiptBtn}
                        </button>
                      ) : (
                        <button
                          onClick={() => handleCollectSingle(row)}
                          className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold transition-colors shadow-xs inline-flex items-center gap-1 cursor-pointer"
                        >
                          <i className="fi fi-sr-check text-[10px]" />
                          <span>{t.batchMarkPaid || 'পরিশোধ গ্রহণ'}</span>
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>

        {/* Confirmation Modal Overlay */}
        {showConfirmModal && (
          <div className="absolute inset-0 bg-slate-950/60 backdrop-blur-xs flex items-center justify-center p-4 z-20 rounded-2xl animate-fadeIn">
            <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-6 rounded-2xl max-w-md w-full shadow-2xl text-center space-y-4">
              <div className="w-12 h-12 rounded-xl bg-emerald-50 dark:bg-emerald-950/50 border border-emerald-100 dark:border-emerald-900/50 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto text-lg">
                <i className="fi fi-sr-bolt" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  {language === 'bn' ? 'সকল বকেয়া ১-ক্লিকে আদায় নিশ্চিতকরণ' : 'Confirm Batch Collect'}
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-1.5 leading-relaxed">
                  {t.batchCollectConfirm || 'আপনি কি সকল বকেয়া ভাড়াটিয়ার সম্পূর্ণ ভাড়া এই মাসের জন্য পরিশোধিত হিসেবে রেকর্ড করতে চান?'}
                </p>
                <div className="mt-3 text-xs font-bold font-mono tabular-nums text-emerald-700 dark:text-emerald-400 bg-emerald-50/80 dark:bg-emerald-950/30 border border-emerald-200/70 dark:border-emerald-900/50 py-2 px-3 rounded-xl">
                  {unpaidCount} {language === 'bn' ? 'টি রুমের মোট' : 'units totaling'} {t.currencySymbol}{totalOutstandingDue.toLocaleString()}
                </div>
              </div>
              <div className="flex items-center justify-center gap-2.5 pt-1">
                <button
                  onClick={() => setShowConfirmModal(false)}
                  className="px-4 py-2 rounded-xl bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 text-xs font-semibold hover:bg-slate-200 dark:hover:bg-slate-700 transition-colors cursor-pointer"
                >
                  {t.cancelBtn}
                </button>
                <button
                  onClick={handleExecuteBatchAll}
                  disabled={isProcessing}
                  className="px-5 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isProcessing ? '...' : (language === 'bn' ? 'হ্যাঁ, সম্পূর্ণ আদায় করুন' : 'Confirm & Collect All')}
                </button>
              </div>
            </div>
          </div>
        )}

      </div>
    </div>,
    document.body
  );
};
