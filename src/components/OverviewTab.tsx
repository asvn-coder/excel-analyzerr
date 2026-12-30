import { ArrowRight, BarChart3, MessageSquareText, Table2 } from 'lucide-react';
import type { SheetDataset, WorkspaceTab } from '../types';
import { formatCompactNumber, formatNumber, roundTo } from '../utils/spreadsheet';

interface OverviewTabProps {
  dataset: SheetDataset;
  onNavigate: (tab: WorkspaceTab) => void;
}

const TYPE_LABEL: Record<string, string> = {
  number: 'Number',
  boolean: 'Boolean',
  date: 'Date',
  text: 'Text',
};

export function OverviewTab({ dataset, onNavigate }: OverviewTabProps) {
  const { summary, columns } = dataset;

  const typeCounts = [
    { label: 'num', count: columns.filter((c) => c.type === 'number').length },
    { label: 'text', count: columns.filter((c) => c.type === 'text').length },
    { label: 'date', count: columns.filter((c) => c.type === 'date').length },
    { label: 'bool', count: columns.filter((c) => c.type === 'boolean').length },
  ]
    .filter((entry) => entry.count > 0)
    .map((entry) => `${entry.count} ${entry.label}`)
    .join(' · ');

  const metricItems = [
    {
      label: 'Total rows',
      value: formatNumber(summary.totalRows, 0),
      detail: 'Parsed across active sheet',
    },
    {
      label: 'Total columns',
      value: formatNumber(summary.totalColumns, 0),
      detail: typeCounts || 'No columns',
    },
    {
      label: 'Completeness',
      value: `${summary.completenessRate}%`,
      detail:
        summary.missingCells === 0
          ? 'No missing values'
          : `${formatNumber(summary.missingCells, 0)} missing cells`,
    },
    {
      label: 'Duplicate rows',
      value: formatNumber(summary.duplicateRows, 0),
      detail: summary.duplicateRows === 0 ? 'All rows unique' : 'Exact matches detected',
    },
  ];

  const numericColumns = columns.filter((col) => col.type === 'number' && col.avg !== undefined);

  return (
    <div className="space-y-8">
      {/* KPI metric strip separated by hairline borders */}
      <section aria-label="Dataset summary" className="grid grid-cols-2 lg:grid-cols-4 border border-slate-200 dark:border-slate-800 rounded-xl bg-white dark:bg-slate-900 overflow-hidden">
        {metricItems.map((item, idx) => (
          <div
            key={item.label}
            className={`p-5 sm:p-6 ${
              idx % 2 === 1 ? 'border-l border-slate-200 dark:border-slate-800' : ''
            } ${
              idx >= 2 ? 'border-t lg:border-t-0 border-slate-200 dark:border-slate-800' : ''
            } ${idx === 2 ? 'lg:border-l border-slate-200 dark:border-slate-800' : ''}`}
          >
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400">{item.label}</p>
            <p className="mt-2 text-2xl sm:text-[28px] font-semibold font-mono tabular-nums tracking-tight text-slate-900 dark:text-slate-50">
              {item.value}
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">{item.detail}</p>
          </div>
        ))}
      </section>

      {/* Numeric column highlights when present */}
      {numericColumns.length > 0 && (
        <section aria-label="Numeric highlights" className="space-y-3">
          <div className="flex items-baseline justify-between gap-4">
            <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
              Numeric highlights
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              Computed across all {formatNumber(summary.totalRows, 0)} rows
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {numericColumns.slice(0, 6).map((col) => (
              <div
                key={col.name}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-4"
              >
                <div className="flex items-baseline justify-between gap-3">
                  <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100 truncate">
                    {col.name}
                  </h3>
                  <span className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap shrink-0">
                    Sum {formatCompactNumber(col.sum ?? 0)}
                  </span>
                </div>

                <div className="grid grid-cols-3 gap-3 pt-1 border-t border-slate-100 dark:border-slate-800/80">
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Min</p>
                    <p className="mt-0.5 text-sm font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {formatCompactNumber(col.min ?? 0)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Average</p>
                    <p className="mt-0.5 text-sm font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {formatCompactNumber(col.avg ?? 0)}
                    </p>
                  </div>
                  <div>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400">Max</p>
                    <p className="mt-0.5 text-sm font-mono tabular-nums font-medium text-slate-900 dark:text-slate-100">
                      {formatCompactNumber(col.max ?? 0)}
                    </p>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </section>
      )}

      {/* Column profile table */}
      <section aria-label="Column profiles" className="space-y-3">
        <div className="flex items-baseline justify-between gap-4">
          <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
            Column profile
          </h2>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Detected types · unique values · fill rate
          </p>
        </div>

        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-x-auto">
          <table className="w-full text-sm border-collapse min-w-[680px]">
            <thead>
              <tr className="border-b border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-800/50 text-left text-xs font-medium text-slate-600 dark:text-slate-400">
                <th className="py-3 px-4">Column</th>
                <th className="py-3 px-4">Type</th>
                <th className="py-3 px-4 text-right">Unique</th>
                <th className="py-3 px-4 text-right">Missing</th>
                <th className="py-3 px-4 text-right">Fill rate</th>
                <th className="py-3 px-4">Range or top values</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {columns.map((col) => {
                const fillRate =
                  summary.totalRows === 0
                    ? 100
                    : roundTo((col.nonEmptyCount / summary.totalRows) * 100, 1);
                const summaryDetail =
                  col.type === 'number' && col.min !== undefined && col.max !== undefined
                    ? `${formatNumber(col.min, 2)} – ${formatNumber(col.max, 2)}`
                    : col.topValues
                        .slice(0, 3)
                        .map((v) => `${v.label} (${v.count})`)
                        .join(' · ') || '—';

                return (
                  <tr
                    key={`${col.index}-${col.name}`}
                    className="hover:bg-slate-50/80 dark:hover:bg-slate-800/40 transition-colors"
                  >
                    <td className="py-2.5 px-4 font-medium text-slate-900 dark:text-slate-100 whitespace-nowrap">
                      {col.name}
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400 whitespace-nowrap">
                      {TYPE_LABEL[col.type] ?? col.type}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {formatNumber(col.uniqueCount, 0)}
                    </td>
                    <td
                      className={`py-2.5 px-4 text-right font-mono tabular-nums ${
                        col.missingCount > 0
                          ? 'text-amber-700 dark:text-amber-400 font-medium'
                          : 'text-slate-500 dark:text-slate-400'
                      }`}
                    >
                      {formatNumber(col.missingCount, 0)}
                    </td>
                    <td className="py-2.5 px-4 text-right font-mono tabular-nums text-slate-700 dark:text-slate-300">
                      {fillRate}%
                    </td>
                    <td className="py-2.5 px-4 text-slate-600 dark:text-slate-400 max-w-[340px] truncate">
                      {summaryDetail}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* Quiet quick-jump action row */}
      <section aria-label="Next steps" className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <button
          type="button"
          onClick={() => onNavigate('data')}
          className="group text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700 p-5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <div className="flex items-center justify-between">
            <Table2 className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
            <ArrowRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
          </div>
          <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
            Inspect data grid
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Search, sort columns, paginate, and export cleaned rows to CSV.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('charts')}
          className="group text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700 p-5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <div className="flex items-center justify-between">
            <BarChart3 className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
            <ArrowRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
          </div>
          <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
            Explore charts
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Compare categories and trends using sum, average, or count.
          </p>
        </button>

        <button
          type="button"
          onClick={() => onNavigate('ai')}
          className="group text-left rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:border-slate-300 dark:hover:border-slate-700 p-5 transition-colors cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
        >
          <div className="flex items-center justify-between">
            <MessageSquareText className="w-4 h-4 text-blue-700 dark:text-blue-400" aria-hidden="true" />
            <ArrowRight className="w-4 h-4 text-slate-400 group-hover:translate-x-0.5 transition-transform" aria-hidden="true" />
          </div>
          <p className="mt-3 text-sm font-semibold text-slate-900 dark:text-slate-100">
            Ask AI about this sheet
          </p>
          <p className="mt-1 text-xs text-slate-600 dark:text-slate-400">
            Ask questions in English, Hindi, or Hinglish and choose the output format.
          </p>
        </button>
      </section>
    </div>
  );
}
