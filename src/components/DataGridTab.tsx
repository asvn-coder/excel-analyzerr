import { useDeferredValue, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  ArrowUpDown,
  ChevronLeft,
  ChevronRight,
  Download,
  Search,
  X,
} from 'lucide-react';
import type { SheetDataset, SortConfig } from '../types';
import {
  filterAndSortRows,
  formatCellDisplay,
  formatNumber,
  paginateRows,
  serializeToSafeCsv,
} from '../utils/spreadsheet';

interface DataGridTabProps {
  dataset: SheetDataset;
  fileName: string;
}

const PAGE_SIZE_OPTIONS = [25, 50, 100, 200];

export function DataGridTab({ dataset, fileName }: DataGridTabProps) {
  const [searchQuery, setSearchQuery] = useState('');
  const deferredSearch = useDeferredValue(searchQuery);
  const [sortConfig, setSortConfig] = useState<SortConfig | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(50);

  const filteredRows = useMemo(
    () => filterAndSortRows(dataset, deferredSearch, sortConfig),
    [dataset, deferredSearch, sortConfig]
  );

  const paginated = useMemo(
    () => paginateRows(filteredRows, page, pageSize),
    [filteredRows, page, pageSize]
  );

  const handleSort = (columnIndex: number) => {
    setPage(1);
    setSortConfig((prev) => {
      if (!prev || prev.columnIndex !== columnIndex) {
        return { columnIndex, direction: 'asc' };
      }
      if (prev.direction === 'asc') {
        return { columnIndex, direction: 'desc' };
      }
      return null;
    });
  };

  const handleExportCsv = () => {
    const csv = serializeToSafeCsv(dataset.headers, filteredRows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const baseName = fileName.replace(/\.(xlsx|xls|csv)$/i, '');
    const safeSheet = dataset.name.replace(/[^a-zA-Z0-9_-]+/g, '_');

    const link = document.createElement('a');
    link.href = url;
    link.setAttribute('download', `${baseName}_${safeSheet}_cleaned.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  };

  const renderSortIcon = (columnIndex: number) => {
    if (!sortConfig || sortConfig.columnIndex !== columnIndex) {
      return <ArrowUpDown className="w-3.5 h-3.5 opacity-45 shrink-0" aria-hidden="true" />;
    }
    if (sortConfig.direction === 'asc') {
      return <ArrowUp className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />;
    }
    return <ArrowDown className="w-3.5 h-3.5 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />;
  };

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="relative w-full sm:max-w-md">
          <Search
            className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
            aria-hidden="true"
          />
          <input
            type="search"
            value={searchQuery}
            onChange={(event) => {
              setSearchQuery(event.target.value);
              setPage(1);
            }}
            placeholder="Search across all columns..."
            aria-label="Search table rows"
            className="w-full h-10 pl-9 pr-9 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          />
          {searchQuery && (
            <button
              type="button"
              onClick={() => {
                setSearchQuery('');
                setPage(1);
              }}
              aria-label="Clear search"
              className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded text-slate-400 hover:text-slate-700 dark:hover:text-slate-200 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" aria-hidden="true" />
            </button>
          )}
        </div>

        <div className="flex items-center gap-3">
          <div className="flex items-center gap-2">
            <label htmlFor="pageSizeSelect" className="text-xs text-slate-500 dark:text-slate-400 whitespace-nowrap">
              Rows per page
            </label>
            <select
              id="pageSizeSelect"
              value={pageSize}
              onChange={(event) => {
                setPageSize(Number(event.target.value));
                setPage(1);
              }}
              className="h-10 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 text-sm text-slate-900 dark:text-slate-100 font-mono tabular-nums focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              {PAGE_SIZE_OPTIONS.map((size) => (
                <option key={size} value={size}>
                  {size}
                </option>
              ))}
            </select>
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            disabled={filteredRows.length === 0}
            className="inline-flex items-center justify-center gap-2 h-10 px-3.5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <Download className="w-4 h-4" aria-hidden="true" />
            <span>Export CSV</span>
          </button>
        </div>
      </div>

      {/* Results count metadata */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
        <span>
          {filteredRows.length === 0
            ? 'No matching rows'
            : `Showing ${formatNumber(paginated.startIndex + 1, 0)}–${formatNumber(
                paginated.endIndex,
                0
              )} of ${formatNumber(filteredRows.length, 0)} rows`}
          {searchQuery ? ` (filtered from ${formatNumber(dataset.summary.totalRows, 0)})` : ''}
        </span>
        {sortConfig && (
          <button
            type="button"
            onClick={() => setSortConfig(null)}
            className="text-blue-700 dark:text-blue-400 hover:underline cursor-pointer"
          >
            Reset sort ({dataset.headers[sortConfig.columnIndex]} · {sortConfig.direction})
          </button>
        )}
      </div>

      {/* Table container */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="overflow-auto max-h-[540px]">
          <table className="w-full text-sm border-collapse min-w-[700px]">
            <thead className="sticky top-0 z-10 bg-slate-50 dark:bg-slate-800 border-b border-slate-200 dark:border-slate-700">
              <tr>
                <th className="py-2.5 px-3 text-right text-xs font-medium text-slate-500 dark:text-slate-400 w-12 font-mono">
                  #
                </th>
                {dataset.headers.map((header, colIdx) => {
                  const isNumeric = dataset.columns[colIdx]?.type === 'number';
                  return (
                    <th
                      key={`${colIdx}-${header}`}
                      className={`py-2 px-3.5 text-xs font-semibold text-slate-700 dark:text-slate-200 whitespace-nowrap ${
                        isNumeric ? 'text-right' : 'text-left'
                      }`}
                    >
                      <button
                        type="button"
                        onClick={() => handleSort(colIdx)}
                        aria-label={`Sort by ${header}`}
                        className={`inline-flex items-center gap-1.5 hover:text-blue-700 dark:hover:text-blue-400 transition-colors cursor-pointer whitespace-nowrap ${
                          isNumeric ? 'flex-row-reverse' : ''
                        }`}
                      >
                        <span>{header}</span>
                        {renderSortIcon(colIdx)}
                      </button>
                    </th>
                  );
                })}
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
              {paginated.items.length === 0 ? (
                <tr>
                  <td
                    colSpan={dataset.headers.length + 1}
                    className="py-14 px-4 text-center text-sm text-slate-500 dark:text-slate-400"
                  >
                    No rows match &ldquo;{searchQuery}&rdquo;. Try a different keyword or clear the search box.
                  </td>
                </tr>
              ) : (
                paginated.items.map((row, rowOffset) => {
                  const rowNum = paginated.startIndex + rowOffset + 1;
                  return (
                    <tr
                      key={rowNum}
                      className="hover:bg-slate-50/90 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="py-2 px-3 text-right text-xs font-mono tabular-nums text-slate-400 dark:text-slate-500">
                        {rowNum}
                      </td>
                      {dataset.headers.map((_, colIdx) => {
                        const colType = dataset.columns[colIdx]?.type ?? 'text';
                        const isNumeric = colType === 'number';
                        const display = formatCellDisplay(row[colIdx] ?? null, colType);
                        const isMissing = row[colIdx] === null || row[colIdx] === undefined || row[colIdx] === '';

                        return (
                          <td
                            key={colIdx}
                            className={`py-2 px-3.5 whitespace-nowrap max-w-[260px] truncate ${
                              isNumeric ? 'text-right font-mono tabular-nums' : 'text-left'
                            } ${
                              isMissing
                                ? 'text-slate-400 dark:text-slate-500'
                                : 'text-slate-800 dark:text-slate-200'
                            }`}
                            title={display === '—' ? undefined : display}
                          >
                            {display}
                          </td>
                        );
                      })}
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>

        {/* Pagination footer */}
        <div className="flex items-center justify-between gap-4 px-4 py-3 border-t border-slate-200 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-900">
          <button
            type="button"
            disabled={paginated.currentPage <= 1}
            onClick={() => setPage((prev) => Math.max(1, prev - 1))}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <ChevronLeft className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Previous</span>
          </button>

          <span className="text-xs font-mono tabular-nums text-slate-600 dark:text-slate-400">
            Page {paginated.currentPage} / {paginated.totalPages}
          </span>

          <button
            type="button"
            disabled={paginated.currentPage >= paginated.totalPages}
            onClick={() => setPage((prev) => Math.min(paginated.totalPages, prev + 1))}
            className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
          >
            <span>Next</span>
            <ChevronRight className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </div>
  );
}
