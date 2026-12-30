import { useMemo, useState, type FormEvent } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AlertCircle, Check, Copy, Loader2, Send, Trash2 } from 'lucide-react';
import type { AnalyzePayload, ChatMessage, OutputFormat, SheetDataset } from '../types';
import { pickBestCategoryColumn } from '../utils/spreadsheet';

interface AskAiTabProps {
  dataset: SheetDataset;
  fileName: string;
  messages: ChatMessage[];
  onMessagesChange: (next: ChatMessage[]) => void;
}

const FORMAT_OPTIONS: Array<{ value: OutputFormat; label: string }> = [
  { value: 'auto', label: 'Auto' },
  { value: 'bullets', label: 'Bullets' },
  { value: 'table', label: 'Table' },
  { value: 'paragraph', label: 'Paragraph' },
  { value: 'numbered', label: 'Numbered' },
];

export function AskAiTab({
  dataset,
  fileName,
  messages,
  onMessagesChange,
}: AskAiTabProps) {
  const [query, setQuery] = useState('');
  const [format, setFormat] = useState<OutputFormat>('auto');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const starterPrompts = useMemo(() => {
    const firstNumeric = dataset.columns.find((c) => c.type === 'number')?.name;
    const bestCategory = pickBestCategoryColumn(dataset)?.name;

    const prompts = ['Summarize the key patterns in this sheet'];
    if (firstNumeric) {
      prompts.push(`Show the top 5 rows with the highest ${firstNumeric} in a table`);
    }
    if (bestCategory && firstNumeric) {
      prompts.push(`Compare average ${firstNumeric} by ${bestCategory}`);
    } else if (bestCategory) {
      prompts.push(`Break down the distribution of ${bestCategory}`);
    }
    prompts.push('Identify any missing values, duplicates, or outliers');
    return prompts.slice(0, 4);
  }, [dataset]);

  const submitQuery = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || isSubmitting) return;

    const userMessage: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      format,
      createdAt: Date.now(),
    };

    const nextHistory = [...messages, userMessage];
    onMessagesChange(nextHistory);
    setQuery('');
    setIsSubmitting(true);

    const payload: AnalyzePayload = {
      query: trimmed,
      format,
      fileName,
      sheetName: dataset.name,
      summary: dataset.summary,
      columns: dataset.columns.slice(0, 60).map((col) => ({
        name: col.name,
        type: col.type,
        missingCount: col.missingCount,
        uniqueCount: col.uniqueCount,
        min: col.min,
        max: col.max,
        sum: col.sum,
        avg: col.avg,
        topValues: col.topValues,
      })),
      headers: dataset.headers,
      sampleRows: dataset.rows.slice(0, 120),
      history: messages
        .filter((m) => !m.error)
        .slice(-6)
        .map((m) => ({ role: m.role, content: m.content })),
    };

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });

      const data = (await response.json().catch(() => ({}))) as {
        answer?: string;
        error?: string;
      };

      if (!response.ok || !data.answer) {
        const errorMessage: ChatMessage = {
          id: `e-${Date.now()}`,
          role: 'assistant',
          content: data.error || 'Could not generate an insight for this question. Please try again.',
          createdAt: Date.now(),
          error: true,
        };
        onMessagesChange([...nextHistory, errorMessage]);
        return;
      }

      const assistantMessage: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: data.answer,
        format,
        createdAt: Date.now(),
      };
      onMessagesChange([...nextHistory, assistantMessage]);
    } catch {
      const networkError: ChatMessage = {
        id: `e-${Date.now()}`,
        role: 'assistant',
        content: 'Unable to reach the analysis server. Please check your connection and try again.',
        createdAt: Date.now(),
        error: true,
      };
      onMessagesChange([...nextHistory, networkError]);
    } finally {
      setIsSubmitting(false);
    }
  };

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitQuery(query);
  };

  const handleCopy = async (message: ChatMessage) => {
    try {
      await navigator.clipboard.writeText(message.content);
      setCopiedId(message.id);
      setTimeout(() => {
        setCopiedId((current) => (current === message.id ? null : current));
      }, 1800);
    } catch {
      // Clipboard API may be unavailable in restricted contexts
    }
  };

  return (
    <div className="space-y-5">
      {/* Query composer */}
      <section className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-4">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900 dark:text-slate-100">
              Ask about {dataset.name}
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Grounded in full-sheet stats ({dataset.summary.totalRows} rows) plus cleaned sample rows
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800">
            {FORMAT_OPTIONS.map((opt) => {
              const active = format === opt.value;
              return (
                <button
                  key={opt.value}
                  type="button"
                  onClick={() => setFormat(opt.value)}
                  className={`px-2.5 sm:px-3 py-1.5 rounded-md text-xs font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    active
                      ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-slate-50 shadow-sm'
                      : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100'
                  }`}
                >
                  {opt.label}
                </button>
              );
            })}
          </div>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col sm:flex-row gap-2.5">
          <input
            type="text"
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Ask a question, e.g. Top 5 highest salary in a table..."
            aria-label="Ask a question about your spreadsheet"
            disabled={isSubmitting}
            className="w-full sm:flex-1 h-11 min-h-[44px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-60"
          />
          <button
            type="submit"
            disabled={isSubmitting || !query.trim()}
            className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
          >
            {isSubmitting ? (
              <>
                <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                <span>Analyzing…</span>
              </>
            ) : (
              <>
                <Send className="w-4 h-4" aria-hidden="true" />
                <span>Get insight</span>
              </>
            )}
          </button>
        </form>

        {/* Starter questions */}
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <span className="text-xs text-slate-500 dark:text-slate-400 mr-1">Try:</span>
          {starterPrompts.map((prompt) => (
            <button
              key={prompt}
              type="button"
              disabled={isSubmitting}
              onClick={() => void submitQuery(prompt)}
              className="text-left text-xs text-slate-700 dark:text-slate-300 hover:text-blue-700 dark:hover:text-blue-400 bg-slate-100 dark:bg-slate-800 hover:bg-blue-50 dark:hover:bg-blue-950/40 px-2.5 py-1.5 rounded-md transition-colors cursor-pointer disabled:opacity-50"
            >
              {prompt}
            </button>
          ))}
        </div>
      </section>

      {/* Conversation thread */}
      {messages.length > 0 && (
        <div className="flex items-center justify-between px-1">
          <p className="text-xs text-slate-500 dark:text-slate-400">
            {messages.filter((m) => m.role === 'user').length}{' '}
            {messages.filter((m) => m.role === 'user').length === 1 ? 'question' : 'questions'} in this session
          </p>
          <button
            type="button"
            onClick={() => onMessagesChange([])}
            className="inline-flex items-center gap-1.5 text-xs text-slate-600 dark:text-slate-400 hover:text-red-600 dark:hover:text-red-400 transition-colors cursor-pointer"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Clear conversation</span>
          </button>
        </div>
      )}

      <div className="space-y-4">
        {messages.length === 0 ? (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center">
            <p className="text-sm font-medium text-slate-800 dark:text-slate-200">
              No insights requested yet
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Ask any question above or pick one of the suggested prompts to analyze {dataset.name}.
            </p>
          </div>
        ) : (
          messages.map((message) => {
            if (message.role === 'user') {
              return (
                <div
                  key={message.id}
                  className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-100/70 dark:bg-slate-800/60 px-5 py-3.5"
                >
                  <p className="text-xs font-medium text-slate-500 dark:text-slate-400 mb-1">
                    You {message.format && message.format !== 'auto' ? `· ${message.format}` : ''}
                  </p>
                  <p className="text-sm text-slate-900 dark:text-slate-100">{message.content}</p>
                </div>
              );
            }

            if (message.error) {
              return (
                <div
                  key={message.id}
                  role="alert"
                  className="flex items-start gap-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-5 py-4 text-sm text-red-800 dark:text-red-200"
                >
                  <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" aria-hidden="true" />
                  <p>{message.content}</p>
                </div>
              );
            }

            return (
              <article
                key={message.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-3"
              >
                <div className="flex items-center justify-between gap-3 pb-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-xs font-medium text-slate-500 dark:text-slate-400">
                    Insight
                  </span>
                  <button
                    type="button"
                    onClick={() => void handleCopy(message)}
                    aria-label="Copy insight text"
                    className="inline-flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400 hover:text-slate-900 dark:hover:text-slate-100 transition-colors cursor-pointer"
                  >
                    {copiedId === message.id ? (
                      <>
                        <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" aria-hidden="true" />
                        <span>Copied</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3.5 h-3.5" aria-hidden="true" />
                        <span>Copy</span>
                      </>
                    )}
                  </button>
                </div>

                <div className="insight-prose text-sm text-slate-800 dark:text-slate-200">
                  <ReactMarkdown
                    remarkPlugins={[remarkGfm]}
                    components={{
                      table: ({ children }) => (
                        <div className="table-scroll">
                          <table>{children}</table>
                        </div>
                      ),
                    }}
                  >
                    {message.content}
                  </ReactMarkdown>
                </div>
              </article>
            );
          })
        )}

        {isSubmitting && (
          <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex items-center gap-3 text-sm text-slate-600 dark:text-slate-400">
            <Loader2 className="w-4 h-4 animate-spin text-blue-700 dark:text-blue-400 shrink-0" aria-hidden="true" />
            <span>Analyzing {dataset.name} with AI…</span>
          </div>
        )}
      </div>
    </div>
  );
}
