import { useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import { AlertCircle, Check, Copy, Loader2, RotateCcw, Send, Square, Trash2 } from 'lucide-react';
import type { AnalyzePayload, ChatMessage, OutputFormat, SheetDataset } from '../types';
import { computeGroupSummaries, pickBestCategoryColumn } from '../utils/spreadsheet';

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

function buildFriendlyHttpError(status: number, serverError?: string): string {
  if (serverError && serverError.trim().length > 0) return serverError.trim();
  if (status === 404) {
    return 'The /api/analyze endpoint was not found (HTTP 404). Make sure api/analyze.ts is deployed and redeploy your project.';
  }
  if (status === 503) {
    return 'GEMINI_API_KEY is not configured on the server. Add it in Vercel Project Settings > Environment Variables (or Settings > Secrets) and redeploy.';
  }
  if (status === 403 || status === 401) {
    return 'Gemini API key was rejected. Please verify GEMINI_API_KEY in your environment settings.';
  }
  if (status === 429) {
    return 'Rate limit or quota reached for Gemini API. Please wait a moment and try again.';
  }
  if (status === 504) {
    return 'The request timed out before finishing. Try asking a shorter question or retry.';
  }
  return `Analysis request failed (HTTP ${status}). Please try again.`;
}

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

  const abortRef = useRef<AbortController | null>(null);
  const cacheRef = useRef<Map<string, string>>(new Map());
  const latestMessagesRef = useRef<ChatMessage[]>(messages);
  latestMessagesRef.current = messages;

  // Cancel any active stream when switching sheets or unmounting
  useEffect(() => {
    return () => {
      abortRef.current?.abort();
    };
  }, [fileName, dataset.name]);

  const groupSummaries = useMemo(() => computeGroupSummaries(dataset, 2, 12), [dataset]);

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

  const stopStreaming = () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsSubmitting(false);
  };

  const submitQuery = async (text: string, overrideFormat?: OutputFormat) => {
    const trimmed = text.trim();
    if (!trimmed || isSubmitting) return;

    const chosenFormat = overrideFormat ?? format;
    const cacheKey = `${fileName}::${dataset.name}::${chosenFormat}::${trimmed.toLowerCase()}`;

    const userMessage: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      content: trimmed,
      format: chosenFormat,
      createdAt: Date.now(),
    };

    const baseHistory = latestMessagesRef.current.filter((m) => !m.error && !m.streaming);
    const withUser = [...latestMessagesRef.current, userMessage];

    // Serve repeated identical questions immediately from cache (zero buffering)
    const cached = cacheRef.current.get(cacheKey);
    if (cached) {
      const assistantMessage: ChatMessage = {
        id: `a-${Date.now()}`,
        role: 'assistant',
        content: cached,
        format: chosenFormat,
        createdAt: Date.now(),
      };
      onMessagesChange([...withUser, assistantMessage]);
      setQuery('');
      return;
    }

    const assistantId = `a-${Date.now() + 1}`;
    const placeholder: ChatMessage = {
      id: assistantId,
      role: 'assistant',
      content: '',
      format: chosenFormat,
      createdAt: Date.now(),
      streaming: true,
    };

    const initialMessages = [...withUser, placeholder];
    latestMessagesRef.current = initialMessages;
    onMessagesChange(initialMessages);
    setQuery('');
    setIsSubmitting(true);

    const controller = new AbortController();
    abortRef.current = controller;

    const updateAssistant = (patch: Partial<ChatMessage>) => {
      const updated = latestMessagesRef.current.map((msg) =>
        msg.id === assistantId ? { ...msg, ...patch } : msg
      );
      latestMessagesRef.current = updated;
      onMessagesChange(updated);
    };

    const payload: AnalyzePayload = {
      query: trimmed,
      format: chosenFormat,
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
      groupSummaries,
      headers: dataset.headers,
      sampleRows: dataset.rows.slice(0, 120),
      history: baseHistory.slice(-6).map((m) => ({ role: m.role, content: m.content })),
    };

    try {
      const response = await fetch('/api/analyze', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });

      const contentType = response.headers.get('content-type') ?? '';
      const data = contentType.includes('application/json')
        ? ((await response.json().catch(() => ({}))) as { answer?: string; error?: string })
        : {};

      if (!response.ok || !data.answer) {
        updateAssistant({
          content: buildFriendlyHttpError(response.status, data.error),
          error: true,
          streaming: false,
          retryQuery: trimmed,
        });
        return;
      }

      cacheRef.current.set(cacheKey, data.answer);
      updateAssistant({ content: data.answer, streaming: false, error: false });
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') {
        const partial =
          latestMessagesRef.current.find((m) => m.id === assistantId)?.content.trim() ?? '';
        if (partial) {
          updateAssistant({ content: partial, streaming: false, error: false });
        } else {
          const cleaned = latestMessagesRef.current.filter((m) => m.id !== assistantId);
          onMessagesChange(cleaned);
        }
        return;
      }

      updateAssistant({
        content:
          'Unable to reach the analysis server. Check your internet connection and click Retry.',
        error: true,
        streaming: false,
        retryQuery: trimmed,
      });
    } finally {
      if (abortRef.current === controller) {
        abortRef.current = null;
      }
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
              Grounded in full-sheet stats ({dataset.summary.totalRows} rows) with exact category totals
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
            placeholder="Ask a question, e.g. Which department has the highest salary and bonus?"
            aria-label="Ask a question about your spreadsheet"
            disabled={isSubmitting}
            className="w-full sm:flex-1 h-11 min-h-[44px] px-4 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-950 text-sm text-slate-900 dark:text-slate-100 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 disabled:opacity-60"
          />
          {isSubmitting ? (
            <button
              type="button"
              onClick={stopStreaming}
              className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-100 dark:hover:bg-slate-700 text-slate-900 dark:text-slate-100 text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600"
            >
              <Square className="w-3.5 h-3.5 fill-current" aria-hidden="true" />
              <span>Stop</span>
            </button>
          ) : (
            <button
              type="submit"
              disabled={!query.trim()}
              className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-lg bg-blue-700 hover:bg-blue-800 dark:bg-blue-600 dark:hover:bg-blue-500 text-white text-sm font-medium transition-colors whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-600 focus-visible:ring-offset-2 dark:focus-visible:ring-offset-slate-900"
            >
              <Send className="w-4 h-4" aria-hidden="true" />
              <span>Get insight</span>
            </button>
          )}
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
            onClick={() => {
              stopStreaming();
              onMessagesChange([]);
            }}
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
                  className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 rounded-xl border border-red-200 dark:border-red-900/60 bg-red-50 dark:bg-red-950/40 px-5 py-4 text-sm text-red-800 dark:text-red-200"
                >
                  <div className="flex items-start gap-3">
                    <AlertCircle className="w-4 h-4 shrink-0 mt-0.5 text-red-600 dark:text-red-400" aria-hidden="true" />
                    <p>{message.content}</p>
                  </div>
                  {message.retryQuery && !isSubmitting && (
                    <button
                      type="button"
                      onClick={() => void submitQuery(message.retryQuery!, message.format)}
                      className="inline-flex items-center justify-center gap-1.5 h-8 px-3 rounded-lg border border-red-300 dark:border-red-800 bg-white dark:bg-red-950/60 hover:bg-red-100 dark:hover:bg-red-900/50 text-xs font-medium text-red-800 dark:text-red-200 whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
                      <span>Retry</span>
                    </button>
                  )}
                </div>
              );
            }

            return (
              <article
                key={message.id}
                className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 sm:p-6 space-y-3"
              >
                <div className="flex items-center justify-between gap-3 pb-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="inline-flex items-center gap-2 text-xs font-medium text-slate-500 dark:text-slate-400">
                    {message.streaming && (
                      <Loader2 className="w-3.5 h-3.5 animate-spin text-blue-700 dark:text-blue-400" aria-hidden="true" />
                    )}
                    <span>{message.streaming ? 'Generating insight…' : 'Insight'}</span>
                  </span>
                  {!message.streaming && message.content && (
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
                  )}
                </div>

                {message.content ? (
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
                ) : (
                  <div className="space-y-2 animate-pulse py-1" aria-hidden="true">
                    <div className="h-3.5 w-3/4 rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="h-3.5 w-full rounded bg-slate-200 dark:bg-slate-800" />
                    <div className="h-3.5 w-2/3 rounded bg-slate-200 dark:bg-slate-800" />
                  </div>
                )}
              </article>
            );
          })
        )}
      </div>
    </div>
  );
}
