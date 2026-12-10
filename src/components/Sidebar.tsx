import React from 'react';
import { TabType, Language } from '../types';
import { getTranslation } from '../data/translations';
import { Logo } from './Logo';

interface SidebarProps {
  activeTab: TabType;
  onTabChange: (tab: TabType) => void;
  language: Language;
  unpaidCount: number;
}

interface NavItem {
  id: TabType;
  labelEn: string;
  labelBn: string;
  icon: React.ReactNode;
  badge?: number;
}

interface NavGroup {
  titleEn: string;
  titleBn: string;
  items: NavItem[];
}

export const Sidebar: React.FC<SidebarProps> = ({
  activeTab,
  onTabChange,
  language,
  unpaidCount,
}) => {
  const t = getTranslation(language);

  const navGroups: NavGroup[] = [
    {
      titleEn: 'Overview',
      titleBn: 'ড্যাশবোর্ড',
      items: [
        {
          id: 'brief',
          labelEn: 'Summary',
          labelBn: 'সারসংক্ষেপ',
          icon: <i className="fi fi-sr-chart-histogram text-base" />,
        },
        {
          id: 'analytics',
          labelEn: 'Analytics',
          labelBn: 'অ্যানালিটিক্স',
          icon: <i className="fi fi-sr-chart-line-up text-base" />,
        },
      ],
    },
    {
      titleEn: 'Property',
      titleBn: 'প্রপার্টি',
      items: [
        {
          id: 'rooms',
          labelEn: 'Rooms',
          labelBn: 'রুমসমূহ',
          icon: <i className="fi fi-sr-door-closed text-base" />,
        },
        {
          id: 'tenants',
          labelEn: 'Tenants',
          labelBn: 'ভাড়াটিয়া',
          icon: <i className="fi fi-sr-users text-base" />,
        },
      ],
    },
    {
      titleEn: 'Accounting',
      titleBn: 'হিসাব-নিকাশ',
      items: [
        {
          id: 'rent',
          labelEn: 'Rent Collection',
          labelBn: 'ভাড়া আদায়',
          icon: <i className="fi fi-sr-money-bill-wave text-base" />,
        },
        {
          id: 'unpaid',
          labelEn: 'Unpaid Dues',
          labelBn: 'বকেয়া হিসাব',
          icon: <i className="fi fi-sr-triangle-warning text-base" />,
          badge: unpaidCount > 0 ? unpaidCount : undefined,
        },
        {
          id: 'expense',
          labelEn: 'Expenses',
          labelBn: 'খরচসমূহ',
          icon: <i className="fi fi-sr-receipt text-base" />,
        },
        {
          id: 'dokan',
          labelEn: 'Shop Dues',
          labelBn: 'দোকান বাকি',
          icon: <i className="fi fi-sr-shop text-base" />,
        },
      ],
    },
  ];

  return (
    <aside className="hidden lg:flex flex-col w-64 h-full bg-white dark:bg-slate-900 border-r border-slate-200/80 dark:border-slate-800/80 z-40 no-print shrink-0">
      {/* Kalima & Brand Header */}
      <div className="px-5 pt-4 pb-4 border-b border-slate-100 dark:border-slate-800/90 space-y-3">
        <p
          dir="rtl"
          className="text-center text-xs font-bold text-slate-700 dark:text-slate-200 tracking-wide pb-2.5 border-b border-slate-100 dark:border-slate-800/80"
        >
          لَا إِلَٰهَ إِلَّا ٱللَّٰهُ مُحَمَّدٌ رَسُولُ ٱللَّٰهِ
        </p>
        <div className="flex items-center gap-3 px-0.5">
          <div className="w-10 h-10 rounded-xl bg-indigo-50/80 dark:bg-indigo-950/50 border border-indigo-100/80 dark:border-indigo-900/50 flex items-center justify-center shrink-0">
            <Logo className="w-7 h-7" />
          </div>
          <div className="min-w-0">
            <h1 className="text-base font-bold tracking-tight text-slate-900 dark:text-white truncate">
              {t.appName}
            </h1>
            <p className="text-[11px] font-medium text-slate-500 dark:text-slate-400 truncate">
              {language === 'bn' ? 'প্রপার্টি ম্যানেজমেন্ট' : 'Property Management'}
            </p>
          </div>
        </div>
      </div>

      {/* Grouped Navigation */}
      <nav
        aria-label={language === 'bn' ? 'প্রধান মেনু' : 'Primary Navigation'}
        className="flex-1 overflow-y-auto py-4 px-3 space-y-5 scrollbar-none"
      >
        {navGroups.map((group) => (
          <div key={group.titleEn} className="space-y-1">
            <div className="px-3 pb-1 text-[11px] font-semibold uppercase tracking-wider text-slate-400 dark:text-slate-500">
              {language === 'bn' ? group.titleBn : group.titleEn}
            </div>
            {group.items.map((item) => {
              const isActive = activeTab === item.id;
              const isUnpaidTab = item.id === 'unpaid' && (item.badge || 0) > 0;

              return (
                <button
                  key={item.id}
                  onClick={() => onTabChange(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className={`group relative w-full flex items-center justify-between px-3 py-2.5 rounded-xl text-sm font-semibold transition-all duration-150 cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500/50 ${
                    isActive
                      ? 'bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 ring-1 ring-inset ring-indigo-500/15 dark:ring-indigo-400/20'
                      : 'text-slate-600 dark:text-slate-400 hover:bg-slate-100/80 dark:hover:bg-slate-800/60 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <span
                      className={`w-5 flex items-center justify-center transition-colors ${
                        isActive
                          ? 'text-indigo-600 dark:text-indigo-400'
                          : 'text-slate-400 dark:text-slate-500 group-hover:text-slate-600 dark:group-hover:text-slate-300'
                      }`}
                    >
                      {item.icon}
                    </span>
                    <span className="truncate">
                      {language === 'bn' ? item.labelBn : item.labelEn}
                    </span>
                  </div>

                  {item.badge !== undefined && (
                    <span
                      className={`font-mono tabular-nums text-xs font-bold shrink-0 ${
                        isUnpaidTab
                          ? 'text-rose-600 dark:text-rose-400'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {item.badge}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}
      </nav>
    </aside>
  );
};
