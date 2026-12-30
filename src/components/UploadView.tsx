import { useRef, useState, type DragEvent } from 'react';
import { AlertCircle, BarChart3, FileSpreadsheet, MessageSquareText, Table2, Upload } from 'lucide-react';

interface UploadViewProps {
  isLoading: boolean;
  error: string | null;
  onFileSelected: (file: File) => void;
  onLoadSample: () => void;
}

export function UploadView({
  isLoading,
  error,
  onFileSelected,
  onLoadSample,
}: UploadViewProps) {
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [isDragging, setIsDragging] = useState(false);

  const handleDragOver = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    if (!isDragging) setIsDragging(true);
  };

  const handleDragLeave = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = (event: DragEvent<HTMLDivElement>) => {
    event.preventDefault();
    setIsDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) onFileSelected(file);
  };

  return (
    <main className="mx-auto w-full max-w-[1160px] px-4 sm:px-6 lg:px-8 py-10 sm:py-16">
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-center">
        {/* Left column: clear headline + workflow steps */}
        <div className="lg:col-span-6 space-y-6">
          <div className="space-y-4">
            <h1 className="text-3xl sm:text-4xl lg:text-[42px] font-bold tracking-tight text-slate-900 dark:text-slate-50 leading-[1.12]">
              Turn raw spreadsheets into clear answers
            </h1>
            <p className="text-base sm:text-[17px] text-slate-600 dark:text-slate-400 leading-relaxed max-w-[54ch]">
              Upload any Excel or CSV workbook to automatically clean column types, inspect data quality across every row, explore interactive charts, and ask questions in plain language.
            </p>
          </div>

          <div className="pt-2 flex flex-wrap items-center gap-3">
            <button
              type="button"
              disabled={isLoading}
              onClick={() => inputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950"
            >
              <Upload className="w-4 h-4" aria-hidden="true" />
              <span>{isLoading ? 'Reading workbook…' : 'Upload Excel or CSV'}</span>
            </button>

            <button
              type="button"
              disabled={isLoading}
              onClick={onLoadSample}
              className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-800 dark:text-slate-200 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-950"
            >
              <FileSpreadsheet className="w-4 h-4" aria-hidden="true" />
              <span>Try sample dataset</span>
            </button>
          </div>

          <div className="pt-4 border-t border-slate-200 dark:border-slate-800 grid grid-cols-1 sm:grid-cols-3 gap-6">
            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-semibold text-sm">
                <Table2 className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />
                <span>Auto-cleaned grid</span>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Detects numbers, currency, booleans, and dates across multiple sheets.
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-semibold text-sm">
                <BarChart3 className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />
                <span>Instant visuals</span>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Group categories by sum, average, or count with bar, line, and area views.
              </p>
            </div>

            <div className="space-y-1.5">
              <div className="flex items-center gap-2 text-slate-900 dark:text-slate-100 font-semibold text-sm whitespace-nowrap">
                <MessageSquareText className="w-4 h-4 text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />
                <span>Smart AI insights</span>
              </div>
              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                Get clean tables, bullet summaries, or paragraphs grounded in full stats.
              </p>
            </div>
          </div>
        </div>

        {/* Right column: clean interactive dropzone */}
        <div className="lg:col-span-6">
          <div
            onDragOver={handleDragOver}
            onDragLeave={handleDragLeave}
            onDrop={handleDrop}
            className={`rounded-xl border border-dashed p-8 sm:p-10 transition-colors bg-white dark:bg-slate-900 ${
              isDragging
                ? 'border-blue-600 bg-blue-50/60 dark:border-blue-500 dark:bg-blue-950/30'
                : 'border-slate-300 dark:border-slate-700'
            }`}
          >
            <input
              ref={inputRef}
              type="file"
              accept=".xlsx,.xls,.csv"
              className="sr-only"
              aria-label="Choose Excel or CSV file"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) {
                  onFileSelected(file);
                  event.target.value = '';
                }
              }}
            />

            <div className="flex flex-col items-center text-center space-y-5">
              <div className="w-12 h-12 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 flex items-center justify-center">
                <FileSpreadsheet className="w-6 h-6 text-blue-700 dark:text-blue-400" aria-hidden="true" />
              </div>

              <div className="space-y-1.5">
                <h2 className="text-lg font-semibold text-slate-900 dark:text-slate-100">
                  Drop your workbook here
                </h2>
                <p className="text-sm text-slate-600 dark:text-slate-400">
                  Supports .xlsx, .xls, and .csv files up to 15 MB
                </p>
              </div>

              <button
                type="button"
                disabled={isLoading}
                onClick={() => inputRef.current?.click()}
                className="inline-flex items-center justify-center h-10 px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                {isLoading ? 'Processing…' : 'Browse files'}
              </button>

              <p className="text-xs text-slate-500 dark:text-slate-400">
                Files are parsed locally in your browser · Cleaned stats power AI queries
              </p>
            </div>
          </div>

          {error && (
            <div
              role="alert"
              className="mt-4 flex items-start gap-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-200"
            >
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" aria-hidden="true" />
              <span>{error}</span>
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
