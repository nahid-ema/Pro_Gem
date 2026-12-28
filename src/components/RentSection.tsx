import React, { useState, useEffect } from 'react';
import { RentRecord, Tenant, Room, Language } from '../types';
import { getTranslation } from '../data/translations';
import { matchesQuery } from '../lib/search';
import { formatShortDate } from '../lib/dateUtils';
import { computePreviousDueForMonth, getRoomMonthlyPackage, toYearMonth } from '../lib/dueCalculator';
import { ConfirmDialogOptions } from './ConfirmModal';

interface RentSectionProps {
  rents: RentRecord[];
  tenants: Tenant[];
  rooms: Room[];
  language: Language;
  searchQuery: string;
  selectedYear: string;
  selectedMonth: string;
  initialTenantId?: string | null;
  initialDueAmount?: number | null;
  initialRentRecordId?: string | null;
  onClearQuickPay?: () => void;
  onAddRent: (rent: Omit<RentRecord, 'id'>) => void;
  onUpdateRent: (id: string, rent: Omit<RentRecord, 'id'>) => void;
  onDeleteRent: (id: string) => void;
  onSelectReceipt: (rent: RentRecord) => void;
  onRequestConfirm?: (options: ConfirmDialogOptions) => void;
}

export const RentSection: React.FC<RentSectionProps> = ({
  rents,
  tenants,
  rooms,
  language,
  searchQuery,
  selectedYear,
  selectedMonth,
  initialTenantId,
  initialDueAmount,
  initialRentRecordId,
  onClearQuickPay,
  onAddRent,
  onUpdateRent,
  onDeleteRent,
  onSelectReceipt,
  onRequestConfirm,
}) => {
  const t = getTranslation(language);

  const todayStr = () => {
    const d = new Date();
    d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
    return d.toISOString().slice(0, 10);
  };

  const getDefaultPeriodDate = () => {
    const today = todayStr();
    const [curY, curM] = today.split('-');
    const targetY = selectedYear !== 'all' ? selectedYear : curY;
    const targetM = selectedMonth !== 'all' ? selectedMonth.padStart(2, '0') : curM;
    if (targetY === curY && targetM === curM) {
      return today;
    }
    return `${targetY}-${targetM}-01`;
  };

  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [statusFilter, setStatusFilter] = useState<'all' | 'paid' | 'due'>('all');

  const [date, setDate] = useState(todayStr());
  const [selectedTenantId, setSelectedTenantId] = useState('');
  const [historicalTenantName, setHistoricalTenantName] = useState('');
  const [dispRoom, setDispRoom] = useState('');
  const [dispPhone, setDispPhone] = useState('');
  const [rent, setRent] = useState('');
  const [paid, setPaid] = useState('');
  const [note, setNote] = useState('');

  const safeRents = Array.isArray(rents) ? rents : [];
  const safeTenants = Array.isArray(tenants) ? tenants : [];
  const safeRooms = Array.isArray(rooms) ? rooms : [];

  const getPreviousDues = (
    targetTenantId = selectedTenantId,
    targetDate = date,
    excludeRecordId: string | null = editingId
  ) => {
    let roomNo = '';
    let tenantName = '';

    if (targetTenantId) {
      const tn = safeTenants.find((t) => t && t.id === targetTenantId);
      if (!tn) return 0;
      roomNo = (tn.room || '').trim();
      tenantName = (tn.name || '').trim();
    } else if (historicalTenantName && dispRoom) {
      roomNo = dispRoom.trim();
      tenantName = historicalTenantName.trim();
    } else {
      return 0;
    }

    const roomKey = roomNo.toLowerCase();
    const tenantKey = tenantName.toLowerCase();
    const matchedRoom = safeRooms.find(
      (r) => r && (r.roomNo || '').trim().toLowerCase() === roomKey
    );

    const eligibleRents = excludeRecordId
      ? safeRents.filter((r) => r && r.id !== excludeRecordId)
      : safeRents;

    const targetYM = toYearMonth(targetDate);
    if (!targetYM) {
      const priorRecords = eligibleRents.filter((r) => {
        if (!r || r.isVacant) return false;
        const rRoom = (r.room || '').trim().toLowerCase();
        const rTenant = (r.tenant || '').trim().toLowerCase();
        return rRoom === roomKey && rTenant === tenantKey;
      });
      return priorRecords.reduce((sum, r) => sum + ((r.rent || 0) - (r.paid || 0)), 0);
    }

    const hasPriorMonthRecord = eligibleRents.some((r) => {
      if (!r || r.isVacant) return false;
      const rRoom = (r.room || '').trim().toLowerCase();
      const rTenant = (r.tenant || '').trim().toLowerCase();
      if (rRoom !== roomKey || rTenant !== tenantKey) return false;
      const ym = toYearMonth(r.date);
      return ym !== null && ym < targetYM;
    });

    // If the record being edited is the tenant's earliest record, preserve its manual opening balance
    let basePrevDue = computePreviousDueForMonth(
      eligibleRents,
      matchedRoom,
      roomNo,
      tenantName,
      targetYM
    );
    if (!hasPriorMonthRecord && excludeRecordId) {
      const currentRec = safeRents.find((r) => r && r.id === excludeRecordId);
      if (currentRec && currentRec.previousDue !== undefined) {
        basePrevDue = currentRec.previousDue;
      }
    }

    // Account for earlier/same-day records within the SAME month (e.g., split payments)
    const sameMonthEarlier = eligibleRents.filter((r) => {
      if (!r || r.isVacant || !r.date) return false;
      const rRoom = (r.room || '').trim().toLowerCase();
      const rTenant = (r.tenant || '').trim().toLowerCase();
      if (rRoom !== roomKey || rTenant !== tenantKey) return false;
      if (toYearMonth(r.date) !== targetYM) return false;
      return r.date <= targetDate;
    });
    const sameMonthDelta = sameMonthEarlier.reduce(
      (sum, r) => sum + ((r.rent || 0) - (r.paid || 0)),
      0
    );

    return basePrevDue + sameMonthDelta;
  };

  const prevDues = getPreviousDues();
  const currentRent = Number(rent) || 0;
  const currentPaid = Number(paid) || 0;
  const totalPayable = currentRent + prevDues;
  const remainingDue = totalPayable - currentPaid;

  const handleTenantSelect = (tenantId: string, customDate?: string) => {
    setSelectedTenantId(tenantId);
    setHistoricalTenantName('');
    if (!tenantId) {
      setDispRoom('');
      setDispPhone('');
      setRent('');
      setPaid('');
      return;
    }

    const activeDate = customDate || date;
    const tn = safeTenants.find((t) => t && t.id === tenantId);
    if (tn) {
      setDispRoom(tn.room);
      setDispPhone(tn.phone);

      const rm = safeRooms.find(
        (r) => r && (r.roomNo || '').trim().toLowerCase() === (tn.room || '').trim().toLowerCase()
      );
      if (rm) {
        const previousDues = getPreviousDues(tenantId, activeDate, null);
        const currentPkg = (rm.rentAmount || 0) + (rm.gasBill || 0) + (rm.waterBill || 0) + (rm.wasteBill || 0);
        const suggestedPaid = Math.max(0, currentPkg + previousDues);

        setNote('');
        setRent(String(currentPkg));
        setPaid(String(suggestedPaid));
      } else {
        setRent('');
        setPaid('');
      }
    }
  };

  useEffect(() => {
    if (initialTenantId) {
      setIsFormOpen(true);

      if (initialRentRecordId) {
        const rt = safeRents.find((r) => r && r.id === initialRentRecordId);
        if (rt) {
          setEditingId(rt.id);
          setSelectedTenantId(initialTenantId);
          setHistoricalTenantName('');
          setDate(rt.date);
          setDispRoom(rt.room || '');
          setDispPhone(rt.phone || '');
          const matchedRoom = safeRooms.find(
            (r) => r && (r.roomNo || '').trim().toLowerCase() === (rt.room || '').trim().toLowerCase()
          );
          const effectiveRent = (rt.rent || 0) > 0 ? rt.rent : getRoomMonthlyPackage(matchedRoom);
          const prevDueForRec = getPreviousDues(initialTenantId, rt.date, rt.id);
          const fullPayable = Math.max(0, effectiveRent + prevDueForRec);
          setRent(String(effectiveRent));
          setPaid(String(fullPayable));
          setNote(rt.note || '');
          onClearQuickPay?.();
          return;
        }
      }

      const targetDate = getDefaultPeriodDate();
      setEditingId(null);
      setDate(targetDate);
      handleTenantSelect(initialTenantId, targetDate);
      if (initialDueAmount !== null && initialDueAmount !== undefined && initialDueAmount > 0) {
        setPaid(String(initialDueAmount));
      }
      onClearQuickPay?.();
    }
  }, [initialTenantId, initialRentRecordId, initialDueAmount]);

  useEffect(() => {
    if (!selectedTenantId || !date || !isFormOpen) return;

    const tn = safeTenants.find((t) => t && t.id === selectedTenantId);
    if (!tn) return;

    const [y, m] = date.split('-');
    const targetRoom = (tn.room || '').trim().toLowerCase();
    const existingRecord = safeRents.find((r) => {
      if (!r || !r.date) return false;
      const [ey, em] = r.date.split('-');
      return ey === y && em === m && (r.room || '').trim().toLowerCase() === targetRoom;
    });

    if (existingRecord) {
      if (existingRecord.id !== editingId) {
        const rm = safeRooms.find(
          (r) => r && (r.roomNo || '').trim().toLowerCase() === targetRoom
        );
        const effectiveRent =
          !existingRecord.isVacant && (existingRecord.rent || 0) <= 0
            ? getRoomMonthlyPackage(rm)
            : existingRecord.rent || 0;
        setEditingId(existingRecord.id);
        setRent(String(effectiveRent));
        setPaid(String(existingRecord.paid || 0));
        setNote(existingRecord.note || '');
      }
    } else if (editingId) {
      setEditingId(null);
      const rm = safeRooms.find(
        (r) => r && (r.roomNo || '').trim().toLowerCase() === targetRoom
      );
      if (rm) {
        const previousDues = getPreviousDues(selectedTenantId, date, null);
        const currentPkg = getRoomMonthlyPackage(rm);
        const suggestedPaid = Math.max(0, currentPkg + previousDues);
        setRent(String(currentPkg));
        setPaid(String(suggestedPaid));
        setNote('');
      }
    }
  }, [date, selectedTenantId, isFormOpen]);

  const resetForm = () => {
    setEditingId(null);
    setDate(getDefaultPeriodDate());
    setSelectedTenantId('');
    setHistoricalTenantName('');
    setDispRoom('');
    setDispPhone('');
    setRent('');
    setPaid('');
    setNote('');
    setIsFormOpen(false);
  };

  const handleEditClick = (rt: RentRecord) => {
    setEditingId(rt.id);
    setDate(rt.date);
    const matchedTenant = tenants.find(
      (tn) =>
        (tn.name || '').trim().toLowerCase() === (rt.tenant || '').trim().toLowerCase() &&
        (tn.room || '').trim().toLowerCase() === (rt.room || '').trim().toLowerCase()
    );
    setSelectedTenantId(matchedTenant ? matchedTenant.id : '');
    setHistoricalTenantName(matchedTenant ? '' : rt.tenant || '');
    setDispRoom(rt.room || '');
    setDispPhone(rt.phone || '');
    setRent(String(rt.rent || 0));
    setPaid(String(rt.paid || 0));
    setNote(rt.note || '');
    setIsFormOpen(true);
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!date || rent === '') return;

    const matchedTenant = tenants.find((tn) => tn.id === selectedTenantId);
    const fallBackRent = rents.find((r) => r.id === editingId);

    const tenantName = matchedTenant
      ? matchedTenant.name
      : historicalTenantName || (fallBackRent ? fallBackRent.tenant : '');
    if (!tenantName) return;

    const rentVal = Number(rent) || 0;
    const paidVal = Number(paid) || 0;
    const prevDuesVal = prevDues;
    const totalPayableVal = rentVal + prevDuesVal;
    const remainingDueVal = totalPayableVal - paidVal;

    const payload = {
      ...(fallBackRent?.receiptNo ? { receiptNo: fallBackRent.receiptNo } : {}),
      date,
      tenant: tenantName,
      phone: dispPhone.trim(),
      room: dispRoom.trim(),
      rent: rentVal,
      paid: paidVal,
      due: remainingDueVal,
      previousDue: prevDuesVal,
      isVacant: false,
      note: note.trim(),
    };

    if (editingId) {
      onUpdateRent(editingId, payload);
    } else {
      onAddRent(payload);
    }

    resetForm();
  };

  const filteredRents = safeRents
    .filter((rt) => {
      if (!rt || !rt.date) return false;
      const parts = rt.date.split('-');
      const matchY = selectedYear === 'all' || parts[0] === selectedYear;
      const matchM = selectedMonth === 'all' || parts[1] === selectedMonth;

      if (!matchY || !matchM) return false;

      if (statusFilter === 'paid' && rt.due > 0) return false;
      if (statusFilter === 'due' && rt.due <= 0) return false;

      return matchesQuery(searchQuery, [
        rt.receiptNo,
        rt.tenant,
        rt.room,
        rt.phone,
        rt.note,
        rt.date,
        rt.rent,
        rt.paid,
        rt.due,
      ]);
    })
    .sort((a, b) => {
      const dateCmp = (a.date || '').localeCompare(b.date || '');
      if (dateCmp !== 0) return dateCmp;
      return (a.room || '').localeCompare(b.room || '', undefined, { numeric: true });
    });

  // Calculate totals
  const totalRentAmount = filteredRents.reduce((acc, r) => acc + (r.rent || 0), 0);
  const totalPaidAmount = filteredRents.reduce((acc, r) => acc + (r.paid || 0), 0);
  const totalDueAmount = filteredRents.reduce((acc, r) => acc + (r.due || 0), 0);

  const getWhatsAppLink = (rt: RentRecord) => {
    let phone = (rt.phone || '').trim().replace(/[^0-9]/g, '');
    if (phone.startsWith('0')) phone = '88' + phone;
    const msg = t.waMessageTemplate(rt.tenant, rt.room, rt.due);
    return `https://wa.me/${phone}?text=${encodeURIComponent(msg)}`;
  };

  const formatCurrency = (val: number) => `${t.currencySymbol}${val.toLocaleString()}`;

  const paymentMethodPresets =
    language === 'bn'
      ? ['ক্যাশ (নগদ)', 'বিকাশ', 'নগদ অ্যাপ', 'ব্যাংক ট্রান্সফার']
      : ['Cash', 'bKash', 'Nagad', 'Bank Transfer'];

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 p-5 sm:p-6 mb-6 shadow-xs">
      {/* Header */}
      <div className="flex items-center justify-between pb-4 mb-4 border-b border-slate-100 dark:border-slate-800">
        <div>
          <h3 className="text-base md:text-lg font-bold text-slate-900 dark:text-white tracking-tight">
            {t.rentTitle}
          </h3>
          <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{t.rentSubtitle}</p>
        </div>

        <button
          onClick={() => setIsFormOpen(!isFormOpen)}
          className="no-print flex items-center gap-2 px-4 py-2 rounded-xl bg-indigo-600 text-white hover:bg-indigo-700 font-semibold text-xs transition-colors cursor-pointer whitespace-nowrap"
        >
          <i className={`fi fi-sr-add transition-transform duration-200 ${isFormOpen ? 'rotate-45' : ''}`} />
          <span>{editingId ? t.rentUpdateBtn : t.rentToggleLabel}</span>
        </button>
      </div>

      {/* Segmented Filter Control */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-xl w-fit mb-5 no-print">
        <button
          onClick={() => setStatusFilter('all')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors shrink-0 cursor-pointer whitespace-nowrap ${
            statusFilter === 'all'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          {language === 'bn' ? 'সকল লেনদেন' : 'All Transactions'}
        </button>
        <button
          onClick={() => setStatusFilter('paid')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors shrink-0 cursor-pointer whitespace-nowrap ${
            statusFilter === 'paid'
              ? 'bg-white dark:bg-slate-900 text-emerald-600 dark:text-emerald-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          {language === 'bn' ? 'পরিশোধিত' : 'Fully Paid'}
        </button>
        <button
          onClick={() => setStatusFilter('due')}
          className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors shrink-0 cursor-pointer whitespace-nowrap ${
            statusFilter === 'due'
              ? 'bg-white dark:bg-slate-900 text-rose-600 dark:text-rose-400 shadow-xs'
              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
          }`}
        >
          {language === 'bn' ? 'বকেয়া আছে' : 'Has Due'}
        </button>
      </div>

      {/* Expandable Form */}
      {isFormOpen && (
        <form
          onSubmit={handleSubmit}
          className="bg-slate-50 dark:bg-slate-800/40 border border-slate-200 dark:border-slate-800 rounded-xl p-5 mb-6 space-y-4 no-print animate-fadeIn"
        >
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.thRentDate} *
              </label>
              <input
                type="date"
                required
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs md:text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.rentSelectOpt} *
              </label>
              <select
                required={!historicalTenantName}
                value={selectedTenantId}
                onChange={(e) => handleTenantSelect(e.target.value)}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs md:text-sm font-semibold text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              >
                {historicalTenantName && !selectedTenantId ? (
                  <option value="">
                    {historicalTenantName} ({t.roomText}: {dispRoom})
                  </option>
                ) : (
                  <option value="">{t.rentSelectOpt}</option>
                )}
                {safeTenants.map((tn) => (
                  <option key={tn.id} value={tn.id}>
                    {tn.name} ({t.roomText}: {tn.room})
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.dispRoomPlaceholder}
              </label>
              <input
                type="text"
                readOnly
                value={dispRoom}
                placeholder={t.dispRoomPlaceholder}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs md:text-sm font-bold text-slate-700 dark:text-slate-300"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {t.dispPhonePlaceholder}
              </label>
              <input
                type="text"
                readOnly
                value={dispPhone}
                placeholder={t.dispPhonePlaceholder}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs md:text-sm font-mono tabular-nums text-slate-700 dark:text-slate-300"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {language === 'bn' ? 'চলতি মাসের ভাড়া *' : 'Current Rent *'}
              </label>
              <input
                type="number"
                required
                min="0"
                value={rent}
                onChange={(e) => setRent(e.target.value)}
                placeholder={t.rentPlaceholder}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs md:text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {prevDues < 0
                  ? language === 'bn'
                    ? 'পূর্বের অগ্রিম'
                    : 'Previous Advance'
                  : language === 'bn'
                  ? 'পূর্বের বকেয়া'
                  : 'Previous Due'}
              </label>
              <input
                type="text"
                readOnly
                value={formatCurrency(Math.abs(prevDues))}
                className={`w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs md:text-sm font-bold font-mono tabular-nums ${
                  prevDues < 0
                    ? 'text-emerald-600'
                    : prevDues > 0
                    ? 'text-rose-600'
                    : 'text-slate-500'
                }`}
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {language === 'bn' ? 'সর্বমোট প্রদেয়' : 'Total Payable'}
              </label>
              <input
                type="text"
                readOnly
                value={formatCurrency(Math.max(0, totalPayable))}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs md:text-sm font-bold font-mono tabular-nums text-slate-900 dark:text-white"
              />
            </div>

            <div>
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t.thPaidAmount} *
                </label>
                {totalPayable > 0 && currentPaid !== totalPayable && (
                  <button
                    type="button"
                    onClick={() => setPaid(String(Math.max(0, totalPayable)))}
                    className="text-[11px] font-bold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    {language === 'bn' ? 'পূর্ণ জমা' : 'Pay Full'}
                  </button>
                )}
              </div>
              <input
                type="number"
                required
                min="0"
                value={paid}
                onChange={(e) => setPaid(e.target.value)}
                placeholder={t.paidPlaceholder}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs md:text-sm font-bold font-mono tabular-nums text-emerald-600 focus:outline-none focus:ring-2 focus:ring-emerald-500"
              />
            </div>

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                {remainingDue < 0
                  ? language === 'bn'
                    ? 'বর্তমান অগ্রিম'
                    : 'Current Advance'
                  : language === 'bn'
                  ? 'বর্তমান বকেয়া'
                  : 'Current Due'}
              </label>
              <input
                type="text"
                readOnly
                value={formatCurrency(Math.abs(remainingDue))}
                className={`w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-100 dark:bg-slate-800 text-xs md:text-sm font-bold font-mono tabular-nums ${
                  remainingDue < 0
                    ? 'text-emerald-600'
                    : remainingDue > 0
                    ? 'text-rose-600'
                    : 'text-slate-500'
                }`}
              />
            </div>

            <div className="sm:col-span-2 lg:col-span-3">
              <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  {t.rentNote || 'নোট / বিবরণ'}
                </label>
                {/* Payment Method Quick Presets */}
                <div className="flex items-center gap-1 flex-wrap">
                  {paymentMethodPresets.map((preset) => (
                    <button
                      key={preset}
                      type="button"
                      onClick={() => setNote(preset)}
                      className="px-2 py-0.5 rounded bg-slate-200/80 dark:bg-slate-700 hover:bg-indigo-100 dark:hover:bg-indigo-900/50 text-[11px] font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer"
                    >
                      +{preset}
                    </button>
                  ))}
                </div>
              </div>
              <input
                type="text"
                value={note}
                onChange={(e) => setNote(e.target.value)}
                placeholder={t.rentNotePh || 'যেমন: বিকাশে প্রাপ্ত'}
                className="w-full px-3.5 py-2 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs md:text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-indigo-500/40"
              />
            </div>
          </div>

          <div className="flex items-center justify-end gap-2 pt-3 border-t border-slate-200/60 dark:border-slate-700/60">
            <button
              type="button"
              onClick={resetForm}
              className="px-4 py-2 rounded-lg bg-slate-200 dark:bg-slate-700 hover:bg-slate-300 text-slate-700 dark:text-slate-200 font-semibold text-xs transition-colors cursor-pointer"
            >
              {t.cancelBtn}
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-lg bg-indigo-600 text-white hover:bg-indigo-700 font-semibold text-xs transition-colors cursor-pointer"
            >
              {editingId ? t.rentUpdateBtn : t.rentSubmitBtn}
            </button>
          </div>
        </form>
      )}

      {/* Table Container */}
      <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <table className="w-full text-left text-xs md:text-sm border-collapse">
          <thead className="bg-slate-50 dark:bg-slate-800/80 text-slate-500 dark:text-slate-400 text-xs font-semibold border-b border-slate-200 dark:border-slate-800">
            <tr>
              <th className="py-3 px-4">{t.thRentDate}</th>
              <th className="py-3 px-4">{t.thRentName}</th>
              <th className="py-3 px-4 text-right">{t.thRentAmount}</th>
              <th className="py-3 px-4 text-right">{t.thPaidAmount}</th>
              <th className="py-3 px-4 text-right">{t.thDueStatus}</th>
              <th className="py-3 px-4 no-print text-right">{t.thRentAction}</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 dark:divide-slate-800/60 text-slate-800 dark:text-slate-200">
            {filteredRents.length === 0 ? (
              <tr>
                <td colSpan={6} className="p-8 text-center text-slate-400 font-semibold">
                  {t.noData}
                </td>
              </tr>
            ) : (
              filteredRents.map((rt) => {
                const isPaid = rt.due <= 0;
                return (
                  <tr
                    key={rt.id}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-3 px-4 font-mono tabular-nums text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
                      <div>{formatShortDate(rt.date, language)}</div>
                      {rt.receiptNo && (
                        <div className="text-[10px] font-semibold text-indigo-600 dark:text-indigo-400 mt-0.5">
                          #{rt.receiptNo}
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4">
                      <div className="font-bold text-slate-900 dark:text-white">{rt.tenant}</div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {t.roomText} {rt.room}
                        {rt.previousDue
                          ? language === 'bn'
                            ? ` · পূর্বের বকেয়া: ${formatCurrency(rt.previousDue)}`
                            : ` · Prev Due: ${formatCurrency(rt.previousDue)}`
                          : ''}
                        {rt.note ? ` · ${rt.note}` : ''}
                      </div>
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums font-semibold text-slate-600 dark:text-slate-300 text-right">
                      {formatCurrency(rt.rent)}
                    </td>
                    <td className="py-3 px-4 font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400 text-right">
                      {formatCurrency(rt.paid)}
                    </td>
                    <td className="py-3 px-4 text-right">
                      {isPaid ? (
                        <span className="font-semibold text-emerald-600 dark:text-emerald-400 text-xs">
                          {rt.due < 0
                            ? language === 'bn'
                              ? `অগ্রিম ${formatCurrency(Math.abs(rt.due))}`
                              : `Advance ${formatCurrency(Math.abs(rt.due))}`
                            : language === 'bn'
                            ? 'পরিশোধিত'
                            : 'Paid'}
                        </span>
                      ) : (
                        <div className="flex items-center justify-end gap-2">
                          <span className="font-bold text-rose-600 dark:text-rose-400 text-xs">
                            {t.dueStatus}{' '}
                            <span className="font-mono tabular-nums">{formatCurrency(rt.due)}</span>
                          </span>
                          <a
                            href={getWhatsAppLink(rt)}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="no-print p-1.5 rounded-lg text-emerald-600 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 transition-colors"
                            title="Send WhatsApp Reminder"
                          >
                            <i className="fi fi-sr-comment text-xs" />
                          </a>
                        </div>
                      )}
                    </td>
                    <td className="py-3 px-4 no-print text-right">
                      <div className="flex items-center justify-end gap-1">
                        <button
                          onClick={() => onSelectReceipt(rt)}
                          className="p-2 rounded-lg text-slate-400 hover:text-emerald-600 dark:text-slate-500 dark:hover:text-emerald-400 hover:bg-emerald-50 dark:hover:bg-emerald-900/30 transition-colors cursor-pointer"
                          title={t.receiptBtn}
                        >
                          <i className="fi fi-sr-receipt text-xs" />
                        </button>
                        <button
                          onClick={() => handleEditClick(rt)}
                          className="p-2 rounded-lg text-slate-400 hover:text-indigo-600 dark:text-slate-500 dark:hover:text-indigo-400 hover:bg-indigo-50 dark:hover:bg-indigo-900/30 transition-colors cursor-pointer"
                          title={t.edit}
                        >
                          <i className="fi fi-sr-edit text-xs" />
                        </button>
                        <button
                          onClick={() => {
                            if (onRequestConfirm) {
                              onRequestConfirm({
                                title: language === 'bn' ? 'ভাড়ার এন্ট্রি মুছুন' : 'Delete Rent Record',
                                message: `${t.deleteConfirm} (${rt.tenant} · ${t.roomText} ${rt.room})`,
                                variant: 'danger',
                                onConfirm: () => onDeleteRent(rt.id),
                              });
                            } else {
                              onDeleteRent(rt.id);
                            }
                          }}
                          className="p-2 rounded-lg text-slate-400 hover:text-rose-600 dark:text-slate-500 dark:hover:text-rose-400 hover:bg-rose-50 dark:hover:bg-rose-900/30 transition-colors cursor-pointer"
                          title={t.delete}
                        >
                          <i className="fi fi-sr-trash text-xs" />
                        </button>
                      </div>
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>

          {filteredRents.length > 0 && (
            <tfoot>
              <tr className="bg-slate-50 dark:bg-slate-800/80 font-bold text-slate-900 dark:text-white border-t border-slate-200 dark:border-slate-800">
                <td className="py-3 px-4">
                  {t.totalRow} ({filteredRents.length})
                </td>
                <td className="py-3 px-4">-</td>
                <td className="py-3 px-4 font-mono tabular-nums font-bold text-slate-600 dark:text-slate-300 text-right">
                  {formatCurrency(totalRentAmount)}
                </td>
                <td className="py-3 px-4 font-mono tabular-nums font-bold text-emerald-600 dark:text-emerald-400 text-right">
                  {formatCurrency(totalPaidAmount)}
                </td>
                <td
                  className={`py-3 px-4 font-mono tabular-nums font-bold text-right ${
                    totalDueAmount < 0
                      ? 'text-emerald-600 dark:text-emerald-400'
                      : 'text-rose-600 dark:text-rose-400'
                  }`}
                >
                  <div className="flex justify-end">
                    {totalDueAmount !== 0
                      ? totalDueAmount < 0
                        ? `${language === 'bn' ? '(অগ্রিম)' : '(Advance)'} ${formatCurrency(Math.abs(totalDueAmount))}`
                        : formatCurrency(totalDueAmount)
                      : '-'}
                  </div>
                </td>
                <td className="py-3 px-4 no-print"></td>
              </tr>
            </tfoot>
          )}
        </table>
      </div>
    </div>
  );
};
