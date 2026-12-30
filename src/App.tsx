import { useEffect, useRef, useState } from 'react';
import { AlertCircle, FileSpreadsheet, Moon, Sun, Upload, X } from 'lucide-react';
import type { ChatMessage, WorkbookState, WorkspaceTab } from './types';
import { createSampleWorkbook } from './data/sampleWorkbook';
import { parseWorkbookFile } from './utils/workbookParser';
import { formatFileSize } from './utils/spreadsheet';
import { UploadView } from './components/UploadView';
import { OverviewTab } from './components/OverviewTab';
import { DataGridTab } from './components/DataGridTab';
import { ChartsTab } from './components/ChartsTab';
import { AskAiTab } from './components/AskAiTab';

const NAV_TABS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'overview', label: 'Overview' },
  { id: 'data', label: 'Data Grid' },
  { id: 'charts', label: 'Charts' },
  { id: 'ai', label: 'Ask AI' },
];

export default function App() {
  const [isDark, setIsDark] = useState<boolean>(() => {
    try {
      return localStorage.getItem('sea-theme') === 'dark';
    } catch {
      return false;
    }
  });
  const [workbook, setWorkbook] = useState<WorkbookState | null>(null);
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('overview');
  const [isParsing, setIsParsing] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);
  const [chatBySheet, setChatBySheet] = useState<Record<string, ChatMessage[]>>({});

  const headerFileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
    try {
      localStorage.setItem('sea-theme', isDark ? 'dark' : 'light');
    } catch {
      // Ignore storage errors in restricted contexts
    }
  }, [isDark]);

  const handleFileSelected = async (file: File) => {
    setIsParsing(true);
    setUploadError(null);
    try {
      const parsed = await parseWorkbookFile(file);
      setWorkbook(parsed);
      setChatBySheet({});
      setActiveTab('overview');
    } catch (err) {
      setUploadError(
        err instanceof Error ? err.message : 'Unable to read this spreadsheet file.'
      );
    } finally {
      setIsParsing(false);
    }
  };

  const handleLoadSample = () => {
    setUploadError(null);
    setWorkbook(createSampleWorkbook());
    setChatBySheet({});
    setActiveTab('overview');
  };

  const handleCloseWorkbook = () => {
    setWorkbook(null);
    setChatBySheet({});
    setUploadError(null);
    setActiveTab('overview');
  };

  const activeSheet = workbook ? workbook.sheets[workbook.activeSheetIndex] ?? workbook.sheets[0] : null;
  const activeSheetKey = activeSheet ? `${workbook?.fileName}::${activeSheet.name}` : '';
  const activeMessages = activeSheetKey ? chatBySheet[activeSheetKey] ?? [] : [];

  const handleMessagesChange = (next: ChatMessage[]) => {
    if (!activeSheetKey) return;
    setChatBySheet((prev) => ({
      ...prev,
      [activeSheetKey]: next,
    }));
  };

  return (
    <div className="min-h-screen flex flex-col bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors">
      <input
        ref={headerFileInputRef}
        type="file"
        accept=".xlsx,.xls,.csv"
        className="sr-only"
        aria-label="Upload a new Excel or CSV file"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) {
            void handleFileSelected(file);
            event.target.value = '';
          }
        }}
      />

      {/* Top Navigation Bar — clean 3-zone contract */}
      <header className="sticky top-0 z-30 h-16 border-b border-slate-200 dark:border-slate-800 bg-white/95 dark:bg-slate-900/95 backdrop-blur-sm">
        <div className="mx-auto w-full max-w-[1280px] h-full px-4 sm:px-6 lg:px-8 flex items-center justify-between gap-8">
          {/* Zone 1: Single-line brand wordmark */}
          <button
            type="button"
            onClick={workbook ? handleCloseWorkbook : undefined}
            className={`font-display text-[17px] font-bold tracking-tight text-slate-900 dark:text-slate-50 whitespace-nowrap shrink-0 ${
              workbook ? 'cursor-pointer hover:opacity-80 transition-opacity' : 'cursor-default'
            }`}
          >
            Smart Excel Analyzer
          </button>

          {/* Zone 2: Single-line nav tabs when workbook is active */}
          {workbook ? (
            <nav aria-label="Workspace sections" className="hidden md:flex items-center gap-6 h-full">
              {NAV_TABS.map((tab) => {
                const isActive = activeTab === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    aria-current={isActive ? 'page' : undefined}
                    onClick={() => setActiveTab(tab.id)}
                    className={`relative h-full inline-flex items-center text-sm font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                      isActive
                        ? 'text-blue-700 dark:text-blue-400'
                        : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                    }`}
                  >
                    {tab.label}
                    {isActive && (
                      <span
                        aria-hidden="true"
                        className="absolute left-0 right-0 bottom-0 h-0.5 bg-blue-700 dark:bg-blue-400"
                      />
                    )}
                  </button>
                );
              })}
            </nav>
          ) : (
            <div className="hidden md:block" />
          )}

          {/* Zone 3: Single primary action */}
          <div className="flex items-center shrink-0">
            <button
              type="button"
              disabled={isParsing}
              onClick={() => headerFileInputRef.current?.click()}
              className="inline-flex items-center justify-center gap-2 h-9 px-4 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-xs sm:text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
            >
              <Upload className="w-3.5 h-3.5" aria-hidden="true" />
              <span>Upload file</span>
            </button>
          </div>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 flex flex-col">
        {!workbook || !activeSheet ? (
          <>
            <div className="mx-auto w-full max-w-[1160px] px-4 sm:px-6 lg:px-8 pt-6 flex justify-end">
              <button
                type="button"
                onClick={() => setIsDark((prev) => !prev)}
                aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                className="inline-flex items-center gap-2 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
              >
                {isDark ? (
                  <>
                    <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Light mode</span>
                  </>
                ) : (
                  <>
                    <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Dark mode</span>
                  </>
                )}
              </button>
            </div>
            <UploadView
              isLoading={isParsing}
              error={uploadError}
              onFileSelected={(file) => void handleFileSelected(file)}
              onLoadSample={handleLoadSample}
            />
          </>
        ) : (
          <main className="mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6">
            {/* Workspace context toolbar */}
            <div className="flex flex-col gap-4 border-b border-slate-200 dark:border-slate-800 pb-5">
              <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
                <div className="min-w-0 space-y-1">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <FileSpreadsheet
                      className="w-5 h-5 text-blue-700 dark:text-blue-400 shrink-0"
                      aria-hidden="true"
                    />
                    <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-slate-900 dark:text-slate-50 truncate">
                      {workbook.fileName}
                    </h1>
                  </div>
                  <p className="text-xs text-slate-500 dark:text-slate-400 flex flex-wrap items-center gap-x-2 gap-y-0.5">
                    <span>{formatFileSize(workbook.fileSizeBytes)}</span>
                    <span aria-hidden="true">·</span>
                    <span>
                      {workbook.sheets.length}{' '}
                      {workbook.sheets.length === 1 ? 'sheet' : 'sheets'}
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {activeSheet.summary.totalRows} rows
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums">
                      {activeSheet.summary.totalColumns} columns
                    </span>
                    {workbook.isSample && (
                      <>
                        <span aria-hidden="true">·</span>
                        <span>Sample dataset</span>
                      </>
                    )}
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  <button
                    type="button"
                    onClick={() => setIsDark((prev) => !prev)}
                    aria-label={isDark ? 'Switch to light mode' : 'Switch to dark mode'}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    {isDark ? (
                      <>
                        <Sun className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Light</span>
                      </>
                    ) : (
                      <>
                        <Moon className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Dark</span>
                      </>
                    )}
                  </button>

                  <button
                    type="button"
                    onClick={handleCloseWorkbook}
                    className="inline-flex items-center gap-1.5 h-9 px-3 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-medium text-slate-700 dark:text-slate-300 transition-colors cursor-pointer whitespace-nowrap shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
                  >
                    <X className="w-3.5 h-3.5" aria-hidden="true" />
                    <span>Close file</span>
                  </button>
                </div>
              </div>

              {/* Mobile tab bar */}
              <nav aria-label="Workspace sections mobile" className="flex md:hidden items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 overflow-x-auto">
                {NAV_TABS.map((tab) => {
                  const isActive = activeTab === tab.id;
                  return (
                    <button
                      key={tab.id}
                      type="button"
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => setActiveTab(tab.id)}
                      className={`flex-1 min-w-[78px] h-10 px-2.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
                        isActive
                          ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-sm'
                          : 'text-slate-600 dark:text-slate-400'
                      }`}
                    >
                      {tab.label}
                    </button>
                  );
                })}
              </nav>

              {/* Multi-sheet selector */}
              {workbook.sheets.length > 1 && (
                <div className="flex items-center gap-2 overflow-x-auto">
                  <span className="text-xs text-slate-500 dark:text-slate-400 shrink-0 mr-1">
                    Worksheet:
                  </span>
                  <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
                    {workbook.sheets.map((sheet, index) => {
                      const active = index === workbook.activeSheetIndex;
                      return (
                        <button
                          key={sheet.name}
                          type="button"
                          onClick={() =>
                            setWorkbook((prev) =>
                              prev ? { ...prev, activeSheetIndex: index } : prev
                            )
                          }
                          className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                            active
                              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-sm'
                              : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                          }`}
                        >
                          {sheet.name}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {uploadError && (
                <div
                  role="alert"
                  className="flex items-start gap-3 rounded-lg border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-sm text-red-800 dark:text-red-200"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" aria-hidden="true" />
                  <span>{uploadError}</span>
                </div>
              )}
            </div>

            {/* Active workspace tab */}
            {activeTab === 'overview' && (
              <OverviewTab dataset={activeSheet} onNavigate={setActiveTab} />
            )}
            {activeTab === 'data' && (
              <DataGridTab dataset={activeSheet} fileName={workbook.fileName} />
            )}
            {activeTab === 'charts' && (
              <ChartsTab dataset={activeSheet} isDark={isDark} />
            )}
            {activeTab === 'ai' && (
              <AskAiTab
                dataset={activeSheet}
                fileName={workbook.fileName}
                messages={activeMessages}
                onMessagesChange={handleMessagesChange}
              />
            )}
          </main>
        )}
      </div>

      {/* Quiet minimal footer */}
      <footer className="border-t border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900">
        <div className="mx-auto w-full max-w-[1280px] px-4 sm:px-6 lg:px-8 py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-slate-500 dark:text-slate-400">
          <span>Smart Excel Analyzer · © {new Date().getFullYear()}</span>
          <span>Supports .xlsx, .xls, and .csv workbooks</span>
        </div>
      </footer>
    </div>
  );
}
