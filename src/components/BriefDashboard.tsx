import React from 'react';
import { Language, TabType } from '../types';
import { getTranslation } from '../data/translations';

interface BriefDashboardProps {
  language: Language;
  totalExpectedRent: number;
  totalCollectedIncome: number;
  totalOutstandingDue: number;
  totalExpenses: number;
  totalShopDues: number;
  totalEntriesCount: number;
  selectedYear: string;
  selectedMonth: string;
  onOpenBatchChecklist?: () => void;
  onOpenMonthlyReport?: () => void;
  onNavigateTab?: (tab: TabType) => void;
}

export const BriefDashboard: React.FC<BriefDashboardProps> = ({
  language,
  totalExpectedRent,
  totalCollectedIncome,
  totalOutstandingDue,
  totalExpenses,
  totalShopDues,
  totalEntriesCount,
  selectedYear,
  selectedMonth,
  onOpenMonthlyReport,
  onNavigateTab,
}) => {
  const t = getTranslation(language);

  const netCashFlow = totalCollectedIncome - totalExpenses;
  const isNetPositive = netCashFlow >= 0;

  const collectionPercentage =
    totalExpectedRent > 0
      ? Math.min(100, Math.round((totalCollectedIncome / totalExpectedRent) * 100))
      : 0;

  const isFullyCollected = totalExpectedRent > 0 && collectionPercentage >= 100;

  const formatCurrency = (amount: number) => {
    return `${t.currencySymbol}${amount.toLocaleString()}`;
  };

  const monthName =
    selectedMonth !== 'all' && t.months && t.months[parseInt(selectedMonth, 10) - 1]
      ? t.months[parseInt(selectedMonth, 10) - 1]
      : '';

  const periodLabel =
    selectedYear === 'all' && selectedMonth === 'all'
      ? language === 'bn'
        ? 'সকল বছর ও মাসের সামগ্রিক হিসাব'
        : 'All-Time Financial Overview'
      : `${selectedYear !== 'all' ? selectedYear : ''} ${monthName}`.trim();

  const kpiCards: {
    id: string;
    tab: TabType;
    label: string;
    value: string;
    sublabel: string;
    valueClass: string;
    icon: string;
    iconClass: string;
    hoverBorderClass: string;
  }[] = [
    {
      id: 'due',
      tab: 'unpaid',
      label: t.briefDueLbl,
      value: formatCurrency(totalOutstandingDue),
      sublabel: language === 'bn' ? 'চলতি সময়কালের অনাদায়ী ভাড়া' : 'Pending rent for period',
      valueClass: 'text-rose-600 dark:text-rose-400',
      icon: 'fi-sr-triangle-warning',
      iconClass: 'text-rose-500 dark:text-rose-400',
      hoverBorderClass: 'hover:border-rose-300/80 dark:hover:border-rose-800/80',
    },
    {
      id: 'expense',
      tab: 'expense',
      label: t.briefExpLbl,
      value: formatCurrency(totalExpenses),
      sublabel: language === 'bn' ? 'রক্ষণাবেক্ষণ ও বিল খরচ' : 'Maintenance & utilities',
      valueClass: 'text-slate-900 dark:text-white',
      icon: 'fi-sr-receipt',
      iconClass: 'text-slate-500 dark:text-slate-400',
      hoverBorderClass: 'hover:border-slate-300 dark:hover:border-slate-700',
    },
    {
      id: 'dokan',
      tab: 'dokan',
      label: t.briefDokLbl,
      value: formatCurrency(totalShopDues),
      sublabel: language === 'bn' ? 'হার্ডওয়্যার ও মালামাল বাকি' : 'Hardware & material credit',
      valueClass: 'text-amber-600 dark:text-amber-400',
      icon: 'fi-sr-shop',
      iconClass: 'text-amber-500 dark:text-amber-400',
      hoverBorderClass: 'hover:border-amber-300/80 dark:hover:border-amber-800/80',
    },
    {
      id: 'entries',
      tab: 'rent',
      label: t.briefEntriesLbl,
      value: String(totalEntriesCount),
      sublabel: language === 'bn' ? 'মোট ভাড়া, খরচ ও দোকান রেকর্ড' : 'Total logged transactions',
      valueClass: 'text-slate-900 dark:text-white',
      icon: 'fi-sr-document',
      iconClass: 'text-indigo-500 dark:text-indigo-400',
      hoverBorderClass: 'hover:border-indigo-300/80 dark:hover:border-indigo-800/80',
    },
  ];

  return (
    <div className="space-y-4 animate-fadeIn">
      {/* Row 1: Executive Overview Header + Primary Action Toolbar */}
      <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 p-5 sm:p-6 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-12 h-12 shrink-0 rounded-xl bg-indigo-50/90 dark:bg-indigo-950/60 border border-indigo-100 dark:border-indigo-900/50 flex items-center justify-center p-2">
            <img
              src="/logo.png"
              alt="Nahid Kutir"
              className="w-8 h-8 object-contain"
              referrerPolicy="no-referrer"
            />
          </div>
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <h2 className="text-lg sm:text-xl font-bold text-slate-900 dark:text-white tracking-tight">
                {language === 'bn' ? 'নাহিদ কুটির' : 'Nahid Kutir'}
              </h2>
              <span className="text-slate-300 dark:text-slate-700" aria-hidden="true">
                ·
              </span>
              <span className="text-xs sm:text-sm font-semibold text-indigo-600 dark:text-indigo-400">
                {periodLabel}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              {language === 'bn'
                ? 'প্রপার্টি ভাড়া আদায়, বকেয়া পর্যবেক্ষণ এবং নিট ক্যাশফ্লো স্টেটমেন্ট'
                : 'Property rent collection, due monitoring, and net cashflow statement'}
            </p>
          </div>
        </div>

        {/* Workspace Action Controls */}
        <div className="flex flex-wrap items-center gap-2.5 no-print">
          {onOpenMonthlyReport && (
            <button
              onClick={onOpenMonthlyReport}
              className="px-4 py-2.5 rounded-xl bg-slate-100 dark:bg-slate-800 hover:bg-slate-200/80 dark:hover:bg-slate-700 text-slate-800 dark:text-slate-100 border border-slate-200/90 dark:border-slate-700 text-xs font-semibold transition-colors flex items-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <i className="fi fi-sr-file-invoice text-xs text-indigo-600 dark:text-indigo-400" />
              <span>{language === 'bn' ? 'মাসিক অডিট স্টেটমেন্ট' : 'Monthly Audit Statement'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Row 2: Rent Collection Progress & Net Cashflow Split */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        {/* Collection Progress Bar Card (2 cols) */}
        <div className="lg:col-span-2 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 p-5 sm:p-6 shadow-xs flex flex-col justify-between gap-4">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div>
              <h3 className="text-sm sm:text-base font-bold text-slate-900 dark:text-white tracking-tight">
                {language === 'bn' ? 'ভাড়া আদায়ের অগ্রগতি' : 'Rent Collection Progress'}
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {language === 'bn' ? 'মাসিক লক্ষ্যমাত্রার বিপরীতে আদায়ের হার' : 'Collected revenue vs. monthly target'}
              </p>
            </div>
            <div className="text-right">
              <div className="text-[11px] font-medium text-slate-500 dark:text-slate-400">
                {t.briefRentLbl}
              </div>
              <div className="text-xl sm:text-2xl font-bold font-mono tabular-nums text-slate-900 dark:text-white leading-tight">
                {formatCurrency(totalExpectedRent)}
              </div>
            </div>
          </div>

          {/* Progress Bar with Clear Percentage */}
          <div className="space-y-2">
            <div className="flex items-center justify-between text-xs">
              <span className="font-medium text-slate-500 dark:text-slate-400">
                {language === 'bn' ? 'আদায়ের হার' : 'Collection Rate'}
              </span>
              <span
                className={`font-mono tabular-nums font-bold ${
                  isFullyCollected
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : 'text-indigo-600 dark:text-indigo-400'
                }`}
              >
                {collectionPercentage}%
              </span>
            </div>
            <div className="w-full h-2.5 bg-slate-100 dark:bg-slate-800 rounded-full overflow-hidden">
              <div
                className={`h-full rounded-full transition-all duration-500 ${
                  isFullyCollected
                    ? 'bg-emerald-500 dark:bg-emerald-400'
                    : 'bg-indigo-600 dark:bg-indigo-500'
                }`}
                style={{ width: `${collectionPercentage > 0 ? Math.max(3, collectionPercentage) : 0}%` }}
              />
            </div>
          </div>

          {/* Clean Split Footer */}
          <div className="grid grid-cols-2 gap-3 pt-3 border-t border-slate-100 dark:border-slate-800/80 text-xs">
            <div>
              <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                {language === 'bn' ? 'আদায়কৃত' : 'Collected'}
              </span>
              <strong className="font-mono tabular-nums text-sm sm:text-base text-emerald-600 dark:text-emerald-400 mt-0.5 block">
                {formatCurrency(totalCollectedIncome)}
              </strong>
            </div>
            <div className="text-right">
              <span className="text-slate-500 dark:text-slate-400 block text-[11px]">
                {language === 'bn' ? 'বকেয়া' : 'Pending'}
              </span>
              <strong className="font-mono tabular-nums text-sm sm:text-base text-rose-600 dark:text-rose-400 mt-0.5 block">
                {formatCurrency(totalOutstandingDue)}
              </strong>
            </div>
          </div>
        </div>

        {/* Net Cashflow Position (1 col) */}
        <div
          className={`rounded-2xl border p-5 sm:p-6 shadow-xs flex flex-col justify-between transition-colors ${
            isNetPositive
              ? 'bg-emerald-50/35 dark:bg-emerald-950/20 border-emerald-200/70 dark:border-emerald-900/50'
              : 'bg-rose-50/35 dark:bg-rose-950/20 border-rose-200/70 dark:border-rose-900/50'
          }`}
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-xs font-semibold text-slate-600 dark:text-slate-300">
              {t.briefNetLbl}
            </span>
            <span
              className={`text-xs font-bold ${
                isNetPositive
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-700 dark:text-rose-400'
              }`}
            >
              {isNetPositive
                ? language === 'bn'
                  ? 'উদ্বৃত্ত'
                  : 'Surplus'
                : language === 'bn'
                ? 'ঘাটতি'
                : 'Deficit'}
            </span>
          </div>

          <div className="my-4">
            <p
              className={`text-2xl sm:text-3xl font-bold font-mono tabular-nums tracking-tight ${
                isNetPositive
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-rose-600 dark:text-rose-400'
              }`}
            >
              {formatCurrency(netCashFlow)}
            </p>
            <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
              {language === 'bn'
                ? 'আদায়কৃত ভাড়া − মোট পরিচালনা খরচ'
                : 'Collected rent minus operating expenses'}
            </p>
          </div>

          <div className="text-xs text-slate-600 dark:text-slate-300 pt-3 border-t border-slate-200/70 dark:border-slate-800/80 flex items-center justify-between font-mono tabular-nums">
            <span className="text-emerald-700 dark:text-emerald-400 font-semibold">
              +{formatCurrency(totalCollectedIncome)}
            </span>
            <span className="text-slate-400">−</span>
            <span className="text-rose-600 dark:text-rose-400 font-semibold">
              {formatCurrency(totalExpenses)}
            </span>
          </div>
        </div>
      </div>

      {/* Row 3: 4-Column Interactive Financial Ledger Strip */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5 sm:gap-4">
        {kpiCards.map((card) => {
          const isInteractive = Boolean(onNavigateTab);
          return (
            <button
              key={card.id}
              type="button"
              disabled={!isInteractive}
              onClick={() => onNavigateTab?.(card.tab)}
              className={`group text-left rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 p-4 sm:p-5 shadow-xs transition-all duration-150 ${
                isInteractive
                  ? `cursor-pointer hover:shadow-sm ${card.hoverBorderClass} focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/40`
                  : ''
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-semibold text-slate-500 dark:text-slate-400 truncate">
                  {card.label}
                </span>
                <i className={`fi ${card.icon} text-xs ${card.iconClass} shrink-0`} />
              </div>

              <p className={`text-xl sm:text-2xl font-bold font-mono tabular-nums mt-2 ${card.valueClass}`}>
                {card.value}
              </p>

              <div className="flex items-center justify-between gap-1 mt-1.5">
                <span className="text-[11px] text-slate-400 dark:text-slate-500 truncate">
                  {card.sublabel}
                </span>
                {isInteractive && (
                  <i className="fi fi-sr-angle-right text-[10px] text-slate-300 dark:text-slate-600 group-hover:text-indigo-500 group-hover:translate-x-0.5 transition-all shrink-0 no-print" />
                )}
              </div>
            </button>
          );
        })}
      </div>
    </div>
  );
};
