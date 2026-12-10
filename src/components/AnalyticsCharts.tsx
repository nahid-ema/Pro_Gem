import React, { useState } from 'react';
import { RentRecord, Expense, ShopDue, Language } from '../types';
import { getTranslation } from '../data/translations';
import { formatCategory } from './ExpenseSection';
import { 
  BarChart, 
  Bar, 
  CartesianGrid,
  XAxis, 
  YAxis, 
  Tooltip, 
  ResponsiveContainer, 
  PieChart, 
  Pie, 
  Cell, 
  Legend 
} from 'recharts';
import { formatShortDate } from '../lib/dateUtils';

interface AnalyticsChartsProps {
  rents: RentRecord[];
  expenses: Expense[];
  dokanDues: ShopDue[];
  language: Language;
  selectedYear?: string;
  selectedMonth?: string;
}

export const AnalyticsCharts: React.FC<AnalyticsChartsProps> = ({
  rents = [],
  expenses = [],
  dokanDues = [],
  language,
  selectedYear = 'all',
  selectedMonth = 'all',
}) => {
  const [expenseSortBy, setExpenseSortBy] = useState<'amount' | 'date'>('amount');
  const t = getTranslation(language);

  const safeRents = Array.isArray(rents) ? rents : [];
  const safeExpenses = Array.isArray(expenses) ? expenses : [];
  const safeDokanDues = Array.isArray(dokanDues) ? dokanDues : [];

  // Determine active year for monthly comparison bar chart
  const activeYear = selectedYear !== 'all' ? selectedYear : String(new Date().getFullYear());

  // Filter records based on selectedYear and selectedMonth for overall distribution pie charts
  const filteredRents = safeRents.filter((r) => {
    if (!r || !r.date) return false;
    const [y, m] = r.date.split('-');
    const matchY = selectedYear === 'all' || y === selectedYear;
    const matchM = selectedMonth === 'all' || m === selectedMonth;
    return matchY && matchM;
  });

  const filteredExpenses = safeExpenses.filter((ex) => {
    if (!ex || !ex.date) return false;
    const [y, m] = ex.date.split('-');
    const matchY = selectedYear === 'all' || y === selectedYear;
    const matchM = selectedMonth === 'all' || m === selectedMonth;
    return matchY && matchM;
  });

  const filteredDokanDues = safeDokanDues.filter((dk) => {
    if (!dk || !dk.date) return false;
    const [y, m] = dk.date.split('-');
    const matchY = selectedYear === 'all' || y === selectedYear;
    const matchM = selectedMonth === 'all' || m === selectedMonth;
    return matchY && matchM;
  });

  // Group by Month (Jan-Dec) for activeYear
  const monthlyData = (t.months || []).map((monthName, idx) => {
    const monthKey = String(idx + 1).padStart(2, '0');

    // Filter rent records
    const monthRents = safeRents.filter((r) => {
      if (!r || !r.date) return false;
      const [y, m] = r.date.split('-');
      return y === activeYear && m === monthKey;
    });

    const income = monthRents.reduce((acc, r) => acc + (r.paid || 0), 0);
    const expected = monthRents.reduce((acc, r) => acc + (r.rent || 0), 0);

    // Filter expenses
    const monthExp = safeExpenses.filter((ex) => {
      if (!ex || !ex.date) return false;
      const [y, m] = ex.date.split('-');
      return y === activeYear && m === monthKey;
    }).reduce((acc, ex) => acc + (ex.amount || 0), 0);

    // Filter shop dues
    const monthDok = safeDokanDues.filter((dk) => {
      if (!dk || !dk.date) return false;
      const [y, m] = dk.date.split('-');
      return y === activeYear && m === monthKey;
    }).reduce((acc, dk) => acc + (dk.amount || 0), 0);

    return {
      month: monthName.substring(0, 3),
      [language === 'bn' ? 'আদায় (Income)' : 'Income']: income,
      [language === 'bn' ? 'খরচ (Expenses)' : 'Expenses']: monthExp,
      [language === 'bn' ? 'দোকান বাকি (Shop Dues)' : 'Shop Dues']: monthDok,
      expected,
    };
  });

  // Calculate Distribution Pie Chart (respecting active filter)
  const totalIncome = filteredRents.reduce((acc, r) => acc + (r.paid || 0), 0);
  const totalExpenses = filteredExpenses.reduce((acc, ex) => acc + (ex.amount || 0), 0);
  const totalShopDues = filteredDokanDues.reduce((acc, dk) => acc + (dk.amount || 0), 0);
  const totalDue = filteredRents.reduce((acc, r) => acc + (r.due || 0), 0);

  const pieData = [
    { name: language === 'bn' ? 'আদায়কৃত টাকা' : 'Collected Income', value: totalIncome, color: '#10b981' },
    { name: language === 'bn' ? 'অনাদায়ী বকেয়া' : 'Outstanding Due', value: totalDue, color: '#ef4444' },
    { name: language === 'bn' ? 'পরিচালনা খরচ' : 'Expenses', value: totalExpenses, color: '#3b82f6' },
    { name: language === 'bn' ? 'দোকান বাকি' : 'Shop Credit Dues', value: totalShopDues, color: '#f59e0b' },
  ].filter(item => item.value > 0);

  // Calculate Expense Categories Breakdown (respecting active filter)
  const categoryMap = new Map<string, number>();
  filteredExpenses.forEach((ex) => {
    const cat = formatCategory(ex.category, language);
    const prev = categoryMap.get(cat) || 0;
    categoryMap.set(cat, prev + (ex.amount || 0));
  });

  const categoryColors = ['#4F46E5', '#F43F5E', '#10B981', '#F59E0B', '#6366F1', '#EC4899', '#06B6D4', '#8B5CF6', '#14B8A6'];

  const expenseCategoryData = Array.from(categoryMap.entries())
    .map(([name, value], idx) => ({
      name,
      value,
      color: categoryColors[idx % categoryColors.length],
    }))
    .filter((item) => item.value > 0)
    .sort((a, b) => b.value - a.value);

  const formatCurrency = (val: number) => `${t.currencySymbol}${val.toLocaleString()}`;

  // Format label for active period display
  const periodLabel = `${selectedYear !== 'all' ? selectedYear : (language === 'bn' ? 'সকল বছর' : 'All Years')} ${selectedMonth !== 'all' ? (t.months ? t.months[parseInt(selectedMonth, 10) - 1] : selectedMonth) : ''}`.trim();

  const netBalance = totalIncome - totalExpenses;

  return (
    <div className="rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800/80 p-5 sm:p-6 mb-6 shadow-xs space-y-6 animate-fadeIn">
      {/* Title */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-4 border-b border-slate-100 dark:border-slate-800">
        <div className="flex items-center gap-3.5">
          <div className="w-10 h-10 rounded-xl bg-indigo-50 dark:bg-indigo-950/60 text-indigo-600 dark:text-indigo-400 flex items-center justify-center shrink-0 border border-indigo-100 dark:border-indigo-900/50">
            <i className="fi fi-sr-chart-line-up text-base" />
          </div>
          <div>
            <h3 className="text-base md:text-lg font-bold text-slate-900 dark:text-white tracking-tight">
              {t.analyticsTitle}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {t.analyticsSubtitle} · {periodLabel}
            </p>
          </div>
        </div>
      </div>

      {/* Period Summary Strip */}
      <div className="grid grid-cols-1 sm:grid-cols-3 divide-y sm:divide-y-0 sm:divide-x divide-slate-200/80 dark:divide-slate-800 border border-slate-200/80 dark:border-slate-800 rounded-xl bg-slate-50/70 dark:bg-slate-800/30">
        <div className="p-3.5 sm:px-4">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
            {language === 'bn' ? 'মোট আদায়' : 'Collected Income'}
          </span>
          <span className="text-base sm:text-lg font-bold font-mono tabular-nums text-emerald-600 dark:text-emerald-400 mt-0.5 block">
            {formatCurrency(totalIncome)}
          </span>
        </div>
        <div className="p-3.5 sm:px-4">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
            {language === 'bn' ? 'মোট খরচ' : 'Operating Expenses'}
          </span>
          <span className="text-base sm:text-lg font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400 mt-0.5 block">
            {formatCurrency(totalExpenses)}
          </span>
        </div>
        <div className="p-3.5 sm:px-4">
          <span className="text-[11px] font-medium text-slate-500 dark:text-slate-400 block">
            {language === 'bn' ? 'নিট ব্যালেন্স' : 'Net Cashflow'}
          </span>
          <span
            className={`text-base sm:text-lg font-bold font-mono tabular-nums mt-0.5 block ${
              netBalance >= 0
                ? 'text-indigo-600 dark:text-indigo-400'
                : 'text-rose-600 dark:text-rose-400'
            }`}
          >
            {formatCurrency(netBalance)}
          </span>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Monthly Income vs Expense Bar Chart */}
        <div className="border-t sm:border-t-0 pt-4 sm:pt-0">
          <div className="flex items-center gap-2 mb-4">
            <i className="fi fi-sr-arrow-trend-up text-sm text-indigo-600 dark:text-indigo-400" />
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              {t.chartIncomeVsExpense} ({activeYear})
            </h4>
          </div>

          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={monthlyData} margin={{ top: 10, right: 10, left: -20, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#94a3b8" opacity={0.18} vertical={false} />
                <XAxis dataKey="month" tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <YAxis tick={{ fontSize: 10, fill: '#64748b' }} axisLine={false} tickLine={false} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0f172a',
                    borderColor: '#334155',
                    borderRadius: '12px',
                    color: '#fff',
                    fontSize: '11px',
                    fontWeight: 'bold',
                  }}
                  formatter={(value: any) => [formatCurrency(Number(value) || 0), '']}
                />
                <Bar dataKey={language === 'bn' ? 'আদায় (Income)' : 'Income'} fill="#10b981" radius={[6, 6, 0, 0]} />
                <Bar dataKey={language === 'bn' ? 'খরচ (Expenses)' : 'Expenses'} fill="#f43f5e" radius={[6, 6, 0, 0]} />
                <Bar dataKey={language === 'bn' ? 'দোকান বাকি (Shop Dues)' : 'Shop Dues'} fill="#f59e0b" radius={[6, 6, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Financial Breakdown Pie Chart */}
        <div className="border-t lg:border-t-0 lg:border-l border-slate-100 dark:border-slate-800 pt-4 lg:pt-0 lg:pl-6 flex flex-col justify-between">
          <div className="flex items-center gap-2 mb-4">
            <i className="fi fi-sr-chart-pie text-base text-indigo-600 dark:text-indigo-400" />
            <h4 className="text-sm font-bold text-slate-900 dark:text-white">
              {language === 'bn' ? 'অর্থসংস্থানের সার্বিক বন্টন' : 'Overall Financial Breakdown'}
            </h4>
          </div>

          <div className="h-64 w-full">
            {pieData.length === 0 ? (
              <div className="h-full flex flex-col items-center justify-center text-slate-400 dark:text-slate-500 text-xs border border-dashed border-slate-200 dark:border-slate-800 rounded-xl">
                <i className="fi fi-sr-chart-pie text-2xl mb-1.5 opacity-60" />
                <span>{language === 'bn' ? 'এই সময়কালে কোনো আর্থিক তথ্য নেই' : 'No financial data for this period'}</span>
              </div>
            ) : (
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={pieData}
                    cx="50%"
                    cy="50%"
                    innerRadius={55}
                    outerRadius={85}
                    paddingAngle={6}
                    dataKey="value"
                  >
                    {pieData.map((entry, index) => (
                      <Cell key={`cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '12px',
                      color: '#fff',
                      fontSize: '11px',
                      fontWeight: 'bold',
                    }}
                    formatter={(value: any) => [formatCurrency(Number(value) || 0), '']}
                  />
                  <Legend wrapperStyle={{ fontSize: '11px', fontWeight: 600 }} />
                </PieChart>
              </ResponsiveContainer>
            )}
          </div>
        </div>
      </div>

      {/* Expense Type / Category Breakdown Chart */}
      {expenseCategoryData.length > 0 && (
        <div className="pt-6 border-t border-slate-100 dark:border-slate-800 space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <i className="fi fi-sr-chart-pie text-base text-indigo-600 dark:text-indigo-400" />
              <h4 className="text-sm font-bold text-slate-900 dark:text-white">
                {t.chartExpenseCategories} ({language === 'bn' ? 'খাতভিত্তিক খরচ' : 'Expense Category Breakdown'})
              </h4>
            </div>
            <span className="text-xs font-bold font-mono tabular-nums text-rose-600 dark:text-rose-400">
              {formatCurrency(totalExpenses)}
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4 items-center">
            <div className="h-56 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={expenseCategoryData}
                    cx="50%"
                    cy="50%"
                    innerRadius={45}
                    outerRadius={75}
                    paddingAngle={4}
                    dataKey="value"
                  >
                    {expenseCategoryData.map((entry, index) => (
                      <Cell key={`cat-cell-${index}`} fill={entry.color} />
                    ))}
                  </Pie>
                  <Tooltip
                    contentStyle={{
                      backgroundColor: '#0f172a',
                      borderColor: '#334155',
                      borderRadius: '16px',
                      color: '#fff',
                      fontSize: '11px',
                      fontWeight: 'bold',
                    }}
                    formatter={(value: any) => [formatCurrency(Number(value) || 0), '']}
                  />
                </PieChart>
              </ResponsiveContainer>
            </div>

            <div className="divide-y divide-slate-100 dark:divide-slate-800 max-h-56 overflow-y-auto pr-2 scrollbar-none">
              {expenseCategoryData.map((catItem) => {
                const pct = totalExpenses > 0 ? ((catItem.value / totalExpenses) * 100).toFixed(1) : '0';
                return (
                  <div key={catItem.name} className="flex items-center justify-between text-xs py-2.5 px-1">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <span className="w-2.5 h-2.5 rounded-full shrink-0" style={{ backgroundColor: catItem.color }} />
                      <span className="font-bold text-slate-800 dark:text-slate-200 truncate">{catItem.name}</span>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      <span className="font-black text-slate-900 dark:text-white tabular-nums">{formatCurrency(catItem.value)}</span>
                      <span className="text-[11px] text-slate-400 tabular-nums">({pct}%)</span>
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

          {/* Detailed Expenses Ledger */}
          <div className="mt-6 pt-5 border-t border-slate-200 dark:border-slate-800">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-4">
              <h4 className="text-sm font-extrabold text-slate-900 dark:text-white flex items-center gap-2">
                <i className="fi fi-sr-clipboard-list text-slate-400" />
                {language === 'bn' ? 'বিস্তারিত খরচের তালিকা' : 'Detailed Expense List'}
              </h4>
              <div className="flex items-center gap-1 p-1 bg-slate-100 dark:bg-slate-800 rounded-lg">
                <button
                  onClick={() => setExpenseSortBy('amount')}
                  className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                    expenseSortBy === 'amount'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                  }`}
                >
                  {language === 'bn' ? 'সর্বোচ্চ খরচ' : 'Highest Amount'}
                </button>
                <button
                  onClick={() => setExpenseSortBy('date')}
                  className={`px-3 py-1.5 text-xs font-bold rounded-md transition-colors cursor-pointer ${
                    expenseSortBy === 'date'
                      ? 'bg-white dark:bg-slate-700 text-slate-900 dark:text-white shadow-xs'
                      : 'text-slate-500 hover:text-slate-700 dark:hover:text-slate-300'
                  }`}
                >
                  {language === 'bn' ? 'সাম্প্রতিক' : 'Recent First'}
                </button>
              </div>
            </div>
            
            <div className="divide-y divide-slate-100 dark:divide-slate-800">
              {filteredExpenses
                .slice()
                .sort((a, b) => {
                  if (expenseSortBy === 'amount') {
                    return (b.amount || 0) - (a.amount || 0);
                  }
                  return new Date(b.date || '').getTime() - new Date(a.date || '').getTime();
                })
                .slice(0, 10)
                .map((ex, idx) => (
                  <div key={ex.id || idx} className="flex items-center justify-between py-3 px-1 hover:bg-slate-50/70 dark:hover:bg-slate-800/40 transition-colors">
                    <div className="flex items-start gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-lg bg-slate-100 dark:bg-slate-800 flex items-center justify-center shrink-0 mt-0.5">
                        {(() => {
                          const catKey = formatCategory(ex.category, 'en').toLowerCase();
                          if (catKey.includes('electrical') || catKey.includes('electric')) {
                            return <i className="fi fi-sr-bolt text-amber-500 text-xs" />;
                          }
                          if (catKey.includes('plumbing') || catKey.includes('water')) {
                            return <i className="fi fi-sr-raindrops text-indigo-500 text-xs" />;
                          }
                          if (catKey.includes('utilities')) {
                            return <i className="fi fi-sr-flame text-orange-500 text-xs" />;
                          }
                          if (catKey.includes('painting') || catKey.includes('renovation')) {
                            return <i className="fi fi-sr-paint-roller text-purple-500 text-xs" />;
                          }
                          if (catKey.includes('groceries') || catKey.includes('household')) {
                            return <i className="fi fi-sr-shopping-cart text-emerald-500 text-xs" />;
                          }
                          if (catKey.includes('maintenance') || catKey.includes('repair')) {
                            return <i className="fi fi-sr-tools text-slate-600 dark:text-slate-300 text-xs" />;
                          }
                          if (catKey.includes('service')) {
                            return <i className="fi fi-sr-shield-check text-teal-500 text-xs" />;
                          }
                          return <i className="fi fi-sr-receipt text-slate-400 text-xs" />;
                        })()}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <p className="text-sm font-bold text-slate-900 dark:text-white">
                            {formatCategory(ex.category, language)}
                          </p>
                          <span className="text-[11px] font-semibold text-slate-400 dark:text-slate-500 tabular-nums">
                            • {formatShortDate(ex.date, language)}
                          </span>
                        </div>
                        <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5 truncate">
                          {ex.desc || (language === 'bn' ? 'কোনো বিবরণ নেই' : 'No details provided')}
                        </p>
                      </div>
                    </div>
                    <div className="text-right shrink-0 pl-3">
                      <p className="text-sm font-black text-rose-600 dark:text-rose-400 tabular-nums">
                        -{formatCurrency(ex.amount || 0)}
                      </p>
                    </div>
                  </div>
              ))}
              
              {filteredExpenses.length === 0 && (
                <div className="text-center py-6 text-slate-500 text-sm">
                  {language === 'bn' ? 'কোনো খরচের রেকর্ড পাওয়া যায়নি' : 'No expense records found'}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
